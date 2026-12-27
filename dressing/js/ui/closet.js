// L'animation du matin, à la première ouverture de la journée : ton dressing vu de côté, rangé par
// catégorie. Une main invisible passe sur les cintres, les pièces du jour sortent, se tournent vers toi
// et se posent exactement à leur place dans « Ta tenue du jour ».
// Dessin en WebGL 2, sans bibliothèque : chaque photo détourée est gonflée en volume (plus on est loin du
// bord, plus le tissu est épais). Sans WebGL 2, ou si l'iPhone réduit les animations, rien ne se joue.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { getState } from '../core/store.js';
import { artSource, cleanURL, loadImage, metricsFor, measureSource, shapeOf } from './outfit-art.js';
import { sizeUnits } from '../core/compose.js';
import { dayKey, greeting, formatLongDate } from '../core/util.js';
import { isDark } from '../core/themes.js';
import { introDue, sortCloset, layoutCloset, TIMES, endOf, swing, wave, smooth, outCubic, outQuint, inOut, clamp } from '../core/closet.js';

const LS_KEY = 'dressing-intro';
const lastPlayed = () => { try { return localStorage.getItem(LS_KEY); } catch (_) { return null; } };
const markPlayed = () => { try { localStorage.setItem(LS_KEY, dayKey()); } catch (_) { /* stockage plein */ } };
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function shouldPlay(st = getState()) {
  if (!globalThis.WebGL2RenderingContext) return false;
  return introDue({ last: lastPlayed(), today: dayKey(), items: st.items, off: st.settings.intro === false, reduced: reduced() });
}

/* ---------------- WebGL ---------------- */

const CAM = `
uniform vec2 u_res; uniform vec4 u_cam;
vec4 project(vec3 w){
  vec3 p = w - vec3(u_res * .5, 0.);
  float cy = cos(u_cam.x), sy = sin(u_cam.x), cx = cos(u_cam.y), sx = sin(u_cam.y);
  p = vec3(p.x*cy + p.z*sy, p.y, -p.x*sy + p.z*cy);
  p = vec3(p.x, p.y*cx - p.z*sx, p.y*sx + p.z*cx);
  float D = u_cam.z, wc = D - p.z + u_cam.w;
  return vec4(p.x*2./u_res.x*D, -p.y*2./u_res.y*D, clamp(-p.z/2400., -1., 1.)*wc, wc);
}`;

const CLOTH_V = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_p; // u, v, épaisseur, bord (-1 gauche, 1 droite)
layout(location=1) in vec2 a_g; // arrondi (-1 côté gauche, 1 côté droit), pente en hauteur
uniform vec2 u_hang, u_size; uniform vec3 u_org; uniform float u_ang, u_thick, u_side, u_flat; uniform vec2 u_sway;
${CAM}
out vec2 v_uv; out vec3 v_n; out float v_in; out float v_r;
void main(){
  vec2 q = vec2(a_p.x + a_p.w * .012 * u_flat, a_p.y);
  vec2 d = (q - u_hang) * u_size;
  float h = a_p.z * u_thick * u_side;
  vec3 t = vec3(cos(u_ang), 0., sin(u_ang)), n = vec3(-sin(u_ang), 0., cos(u_ang));
  vec3 w = u_org + t*d.x + vec3(0., d.y, 0.) + n*h;
  float L = d.y / max(u_size.y, 1.);
  w.x += (u_sway.x + u_sway.y*L) * d.y;
  vec3 l = normalize(vec3(a_g.x, -a_g.y*u_thick/u_size.y, sqrt(max(0., 1. - a_g.x*a_g.x)) + .04));
  v_n = normalize(t*l.x + vec3(0., l.y, 0.) + n*l.z*u_side);
  v_uv = vec2(q.x - a_p.w * .014 * (1. - u_flat), q.y); v_in = d.x / u_size.x; v_r = a_g.x;
  gl_Position = project(w);
}`;

const CLOTH_F = `#version 300 es
precision highp float;
in vec2 v_uv; in vec3 v_n; in float v_in; in float v_r;
uniform sampler2D u_tex; uniform float u_flat, u_alpha, u_dark, u_side, u_ang;
out vec4 o;
void main(){
  vec4 c = texture(u_tex, v_uv);
  float solid = 1. - u_flat;
  if (c.a < mix(.04, .25, solid)) discard;
  // sur la tranche, la photo est très étirée : on y lit une version douce, prise un peu plus à l'intérieur
  float r = abs(v_r);
  vec4 b = texture(u_tex, vec2(v_uv.x - v_r*.045, v_uv.y), 3.6*smoothstep(.2, .8, r));
  vec3 stuff = mix(c.rgb / max(c.a, .25), b.rgb / max(b.a, .25), smoothstep(.45, .85, b.a));
  c = mix(c, vec4(stuff, 1.) * smoothstep(.25, .65, c.a), solid);
  vec3 n = normalize(v_n);
  float dif = max(dot(n, normalize(vec3(-.5, -.55, .68))), 0.);
  float fill = max(dot(n, normalize(vec3(.75, -.1, .55))), 0.);
  float deep = smoothstep(-.55, .5, v_in);            // le bord côté mur est dans l'ombre des autres cintres
  float shade = (.52 + .42*dif + .34*fill) * mix(.60, 1.05, mix(1., deep, sin(u_ang)));
  if (u_side < 0.) shade *= .94;
  vec3 lit = c.rgb * mix(shade, 1., u_flat);
  float rim = pow(1. - abs(n.z), 2.5) * (1. - u_flat);
  lit += c.a * rim * mix(.03, .11, u_dark);
  o = vec4(lit, c.a) * u_alpha;
}`;

const QUAD_V = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_p;
uniform vec3 u_a, u_b, u_c; // coin haut gauche, vers la droite, vers le bas
${CAM}
out vec2 v_uv;
void main(){ v_uv = a_p; gl_Position = project(u_a + u_b*a_p.x + u_c*a_p.y); }`;
const QUAD_F = `#version 300 es
precision highp float;
in vec2 v_uv; uniform vec4 u_top, u_mid, u_bot; uniform float u_alpha, u_soft; uniform sampler2D u_tex; uniform float u_useTex;
out vec4 o;
void main(){
  vec4 c = v_uv.y < .5 ? mix(u_top, u_mid, v_uv.y*2.) : mix(u_mid, u_bot, v_uv.y*2. - 1.);
  float e = u_soft > 0. ? smoothstep(0., u_soft, v_uv.x)*smoothstep(0., u_soft, 1. - v_uv.x) : 1.;
  if (u_soft > .4) { vec2 q = v_uv*2. - 1.; e = pow(max(0., 1. - dot(q, q)), 1.6); }
  o = vec4(c.rgb*c.a, c.a) * e * u_alpha;
  if (u_useTex > .5) o = texture(u_tex, v_uv) * u_alpha;
}`;

// ombre portée : le contour de la pièce, très flouté (lu dans une version réduite de l'image), plus large qu'elle
const SHADOW_F = `#version 300 es
precision highp float;
in vec2 v_uv; uniform sampler2D u_tex; uniform float u_alpha;
out vec4 o;
void main(){
  vec2 uv = v_uv*1.4 - .2;
  float a = 0., n = 0.;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    vec2 q = uv + vec2(float(i), float(j))*.032;
    float k = 1. / (1. + float(i*i + j*j));
    float inb = step(0., q.x)*step(q.x, 1.)*step(0., q.y)*step(q.y, 1.);
    a += k * inb * textureLod(u_tex, q, 5.).a; n += k;
  }
  o = vec4(0., 0., 0., a/n*u_alpha);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

const NX = 48, NY = 72;

/**
 * Le volume d'un vêtement accroché, tiré du contour de sa photo : sur chaque ligne, le tissu fait un tube
 * aplati (une manche, le buste, une jambe). L'ourlet reste ouvert, seuls les côtés sont arrondis.
 * Renvoie les sommets du maillage (u, v, épaisseur, bord, arrondi, pente en hauteur), calés sur le contour.
 */
function inflate(alpha, W, H, box, radius) {
  let h = new Float32Array(W * H), r = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; ) {
      if (alpha[y * W + x] < 110) { x++; continue; }
      let e = x;
      while (e < W && alpha[y * W + e] >= 110) e++;
      const half = (e - x) / 2, rad = Math.min(radius, half);
      for (let i = x; i < e; i++) {
        const q = Math.min(1, (Math.min(i - x, e - 1 - i) + 0.5) / rad);
        h[y * W + i] = Math.sqrt(1 - (1 - q) * (1 - q)) * Math.sqrt(rad / radius);
        r[y * W + i] = (1 - q) * (i - x < half ? -1 : 1);
      }
      x = e;
    }
  }
  // épaules et ceinture : le volume part de zéro en haut du vêtement
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H && alpha[y * W + x] < 110) y++;
    for (let run = 1; y < H && run < radius * 0.6; y++, run++) {
      const q = run / (radius * 0.6);
      h[y * W + x] *= Math.sqrt(1 - (1 - q) * (1 - q));
    }
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H && alpha[y * W + x] >= 110;
  // le tissu est souple : on lisse le long du vêtement
  const relax = (f, times) => {
    for (let k = 0; k < times; k++) {
      const o = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!inside(x, y)) continue;
        let a = f[y * W + x] * 2, n = 2;
        for (const v of [-1, 1]) if (inside(x, y + v)) { a += f[(y + v) * W + x]; n++; }
        o[y * W + x] = a / n;
      }
      f = o;
    }
    return f;
  };
  h = relax(h, 9); r = relax(r, 9);
  const s = (f, u, v) => {
    const x = clamp(u * W - 0.5, 0, W - 1.001), y = clamp(v * H - 0.5, 0, H - 1.001);
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return (f[j * W + i] * (1 - a) + f[j * W + i + 1] * a) * (1 - b) + (f[(j + 1) * W + i] * (1 - a) + f[(j + 1) * W + i + 1] * a) * b;
  };
  // bords gauche et droit de chaque ligne, au sous-pixel près
  const [, y0, , y1] = box;
  const edge = (v) => {
    const y = clamp(Math.round(v * H - 0.5), 0, H - 1);
    let l = 0, r = W - 1;
    const a = (x) => alpha[y * W + x];
    while (l < W && a(l) < 128) l++;
    if (l === W) return null;
    while (a(r) < 128) r--;
    const L = l > 0 ? l - (a(l) - 128) / Math.max(1, a(l) - a(l - 1)) : 0, R = r < W - 1 ? r + (a(r) - 128) / Math.max(1, a(r) - a(r + 1)) : W - 1;
    return [(L + 0.5) / W, (R + 0.5) / W];
  };
  // les lignes du maillage encadrent au plus près les marches du contour (bas d'une manche, départ du col)
  const vs = Array.from({ length: NY + 1 }, (_, j) => y0 + ((y1 - y0) * j) / NY);
  const fixed = new Set([0, NY]);
  for (let y = Math.ceil(y0 * H) + 1, prev = null; y < y1 * H - 1; y++) {
    const q = edge((y + 0.5) / H);
    if (prev && q && Math.max(Math.abs(q[0] - prev[0]), Math.abs(q[1] - prev[1])) > 0.022) {
      const j = Math.round((((y / H) - y0) / (y1 - y0)) * NY - 0.5);
      if (!fixed.has(j) && !fixed.has(j + 1) && j > 0 && j + 1 < NY) { vs[j] = (y - 0.45) / H; vs[j + 1] = (y + 0.45) / H; fixed.add(j).add(j + 1); }
    }
    prev = q || prev;
  }
  const rows = vs.map((v, j) => edge(v + (j === 0 ? 0.35 / H : j === NY ? -0.35 / H : 0)));
  for (let j = 0; j <= NY; j++) rows[j] = rows[j] || rows[j - 1] || rows.find(Boolean) || [0, 1];
  // un contour souple : on gomme les petites marches, pas les vraies (bas d'une manche)
  let soft = rows;
  for (let n = 0; n < 3; n++) soft = soft.map((q, j) => [0, 1].map((k) => { const a = soft[Math.max(0, j - 1)][k], b = soft[Math.min(NY, j + 1)][k], m = (a + 2 * q[k] + b) / 4; return Math.abs(a - q[k]) < 0.05 && Math.abs(b - q[k]) < 0.05 ? m : q[k]; }));
  const out = new Float32Array((NX + 1) * (NY + 1) * 6);
  const f = 1.5 / H;
  let o = 0;
  for (let j = 0; j <= NY; j++) {
    const v = vs[j], [L, R] = soft[j];
    for (let i = 0; i <= NX; i++) {
      const q = i / NX, u = L + (R - L) * (q * 0.4 + (0.5 - 0.5 * Math.cos(Math.PI * q)) * 0.6);
      const side = i === 0 ? -1 : i === NX ? 1 : 0;
      out[o++] = u; out[o++] = v; out[o++] = side || j === 0 ? 0 : s(h, u, clamp(v, y0 + f, y1 - f)); out[o++] = side;
      out[o++] = side || s(r, u, clamp(v, y0 + f, y1 - f));
      out[o++] = side || j === 0 || j === NY ? 0 : clamp((s(h, u, v + f) - s(h, u, v - f)) / (2 * f), -4, 4) * 0.5;
    }
  }
  return out;
}

const hex = (h, a = 1) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, a];

/** Le cintre : crochet et épaules (ou pinces pour un pantalon), dessinés une fois. */
function hangerTexture(clips, dark) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = dark ? '#c9c9ce' : '#9a9aa0'; g.lineWidth = 8;
  g.beginPath(); g.moveTo(109, 40); g.arc(128, 36, 19, Math.PI * 0.95, Math.PI * 2.35); g.quadraticCurveTo(128, 66, 128, 84); g.stroke();
  g.lineWidth = 11;
  g.beginPath();
  if (clips) { g.moveTo(40, 92); g.lineTo(216, 92); g.stroke(); g.lineWidth = 16; for (const x of [52, 204]) { g.beginPath(); g.moveTo(x, 94); g.lineTo(x, 132); g.stroke(); } }
  else { g.moveTo(24, 140); g.quadraticCurveTo(116, 96, 128, 84); g.quadraticCurveTo(140, 96, 232, 140); g.stroke(); }
  return c;
}

/** Prépare la scène dans un canvas. draw(state) dessine une image ; rien n'est gardé d'une image à l'autre. */
function createScene(canvas, dark) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const cloth = program(gl, CLOTH_V, CLOTH_F);
  const shadow = program(gl, QUAD_V, SHADOW_F);
  const quad = program(gl, QUAD_V, QUAD_F);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  const texture = (src) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };
  const idx = new Uint16Array(NX * NY * 6);
  let q = 0;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6; }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  const unit = gl.createVertexArray();
  gl.bindVertexArray(unit);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const hangers = [texture(hangerTexture(false, dark)), texture(hangerTexture(true, dark))];

  /** Envoie une photo détourée à la carte graphique : image, volume, point d'accroche. */
  function garment(img, m, tall) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.min(1, tall / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(iw * s)); c.height = Math.max(2, Math.round(ih * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const W = 144, H = Math.max(8, Math.round((W * ih) / iw));
    const t = document.createElement('canvas');
    t.width = W; t.height = H;
    const g = t.getContext('2d', { willReadFrequently: true });
    g.drawImage(c, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const a = new Uint8Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
    const mesh = inflate(a, W, H, m.box, Math.max(4, W * (m.box[2] - m.box[0]) * 0.17));
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bindVertexArray(null);
    return { tex: texture(c), vao, count: idx.length };
  }

  let W = 1, H = 1, cam = [0, 0, 1500, 0];
  const use = (pr) => { gl.useProgram(pr.p); gl.uniform2f(pr.u.u_res, W, H); gl.uniform4f(pr.u.u_cam, ...cam); };
  function rect(a, b, c, { top, mid, bot, soft = 0, alpha = 1, tex = null }) {
    use(quad);
    gl.uniform3f(quad.u.u_a, ...a); gl.uniform3f(quad.u.u_b, ...b); gl.uniform3f(quad.u.u_c, ...c);
    if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(quad.u.u_useTex, 1); }
    else { gl.uniform1f(quad.u.u_useTex, 0); gl.uniform4f(quad.u.u_top, ...top); gl.uniform4f(quad.u.u_mid, ...(mid || top)); gl.uniform4f(quad.u.u_bot, ...(bot || mid || top)); }
    gl.uniform1f(quad.u.u_soft, soft); gl.uniform1f(quad.u.u_alpha, alpha);
    gl.bindVertexArray(unit);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function piece(g, p) {
    use(cloth);
    const u = cloth.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.tex);
    gl.uniform2f(u.u_hang, ...p.hang); gl.uniform2f(u.u_size, ...p.size); gl.uniform3f(u.u_org, ...p.org);
    gl.uniform1f(u.u_ang, p.ang); gl.uniform1f(u.u_thick, p.thick); gl.uniform2f(u.u_sway, ...p.sway);
    gl.uniform1f(u.u_alpha, p.alpha); gl.uniform1f(u.u_flat, p.flat);
    gl.uniform1f(u.u_dark, dark ? 1 : 0);
    gl.bindVertexArray(g.vao);
    for (const side of [-1, 1]) { gl.uniform1f(u.u_side, side); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0); }
  }

  return {
    gl, garment, rect, hangers,
    begin(w, h, view) {
      W = w; H = h; cam = view;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
    },
    /** Une pièce : son volume se cache lui-même (profondeur), et passe devant tout ce qui est déjà dessiné. */
    cloth(g, p, i, n) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthRange(1 - (i + 1) / (n + 1), 1 - i / (n + 1) - 1e-5);
      piece(g, p);
      gl.disable(gl.DEPTH_TEST);
    },
    /** Ombre douce d'une pièce en vol, posée derrière elle. */
    shade(g, { hang, size, org, ang }, alpha) {
      if (alpha < 0.004) return;
      use(shadow);
      const c = Math.cos(ang), z = Math.sin(ang), x = (-0.2 - hang[0]) * size[0], y = (-0.2 - hang[1]) * size[1];
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.tex);
      gl.uniform3f(shadow.u.u_a, org[0] + x * c, org[1] + y, org[2] + x * z);
      gl.uniform3f(shadow.u.u_b, 1.4 * size[0] * c, 0, 1.4 * size[0] * z);
      gl.uniform3f(shadow.u.u_c, 0, 1.4 * size[1], 0);
      gl.uniform1f(shadow.u.u_alpha, alpha);
      gl.bindVertexArray(unit);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    /** Efface d'un bloc tout ce qui est déjà dessiné (0 : rien, 1 : tout), sans laisser voir les pièces au travers. */
    veil(a) {
      if (a <= 0) return;
      const keep = cam;
      cam = [0, 0, 1500, 0];
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      rect([-W, -H, 0], [W * 3, 0, 0], [0, H * 3, 0], { top: [0, 0, 0, 1], alpha: a });
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      cam = keep;
    },
    /** La suite se dessine devant tout ce qui précède. */
    front: () => gl.clear(gl.DEPTH_BUFFER_BIT),
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/* ---------------- Mise en scène ---------------- */

const LOOK = {
  light: { rail: ['#f4f4f6', '#b9b9c0', '#8e8e96'], shelf: ['#ffffff', '#e4e4e8'], edge: '#cfcfd5', glow: [1, 1, 1, 0.95], floor: [0, 0, 0, 0.2] },
  dark: { rail: ['#e9e9ee', '#9c9ca3', '#5d5d63'], shelf: ['#56565b', '#3a3a3e'], edge: '#77777d', glow: [0.86, 0.87, 0.92, 0.2], floor: [0, 0, 0, 0.55] },
};

/** Les pièces affichées dans « Ta tenue du jour » : identifiant, cadre de l'image à l'écran, ordre. Vide si pas prêt. */
function boardPieces() {
  const out = [];
  for (const b of document.querySelectorAll('.shell > .view .outfit-card .outfit-top ~ .board .piece[data-id]')) {
    const img = b.querySelector('.art img, .art svg');
    if (!img || (img.tagName === 'IMG' && !img.complete)) return [];
    // l'entrée en douceur du plateau ne doit pas fausser la mesure : on lit la boîte de mise en page
    const host = b.offsetParent.getBoundingClientRect();
    out.push({ id: b.dataset.id, z: Number(b.style.zIndex) || 0, x: host.left + b.offsetLeft, y: host.top + b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
  }
  return out;
}

export function ClosetIntro({ onDone }) {
  const st = getState();
  const canvasRef = useRef(null);
  const [labels, setLabels] = useState([]);
  const [phase, setPhase] = useState('in'); // in → pick → out
  const done = useRef(false);
  const leave = (fast) => {
    if (done.current) return;
    done.current = true;
    markPlayed();
    setPhase(fast ? 'skip' : 'out');
    setTimeout(onDone, fast ? 260 : TIMES.fade * 1000 + 40);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const dark = isDark();
    const look = LOOK[dark ? 'dark' : 'light'];
    let scene, raf = 0, alive = true;
    try { scene = createScene(canvas, dark); } catch (_) { scene = null; }
    if (!scene) { leave(true); return undefined; }
    window.scrollTo(0, 0);
    document.documentElement.style.overflow = 'hidden';

    const W = innerWidth, H = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2.5);
    const resize = () => { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); };
    resize();
    // zone libre entre l'encoche et la barre d'accueil
    const safe = canvas.parentNode.querySelector('.closet-safe');
    const top = safe.offsetTop + 118, bottom = H - safe.offsetTop - safe.offsetHeight + 58;

    const byId = Object.fromEntries(st.items.map((i) => [i.id, i]));
    const groups = sortCloset(st.items, (st.day.current?.ids || []));
    const all = groups.flatMap((g) => g.items);
    const src = new Map(all.map((i) => [i.id, artSource(i)]));
    const metric = (i) => metricsFor(i, src.get(i.id), { guess: true });
    const size = (i) => { const m = sizeUnits(metric(i), shapeOf(i), i.category); return { w: (m.box[2] - m.box[0]) * m.imgW, h: (m.box[3] - m.box[1]) * m.imgH }; };
    let lay = null;
    const pieces = new Map(); // id → { g, m, slot }
    const addPiece = async (i, tall = 420) => {
      const s = src.get(i.id) || artSource(i);
      const url = await cleanURL(s);
      if (!url || !alive) return null;
      const img = await loadImage(url);
      return alive ? scene.garment(img, metricsFor(i, s, { guess: true }), tall) : null;
    };
    const loading = Promise.all(all.map((i) => measureSource(src.get(i.id)))).then(async () => {
      if (!alive) return;
      lay = layoutCloset(groups, size, { width: W, height: H, top, bottom });
      setLabels(lay.labels);
      for (const s of lay.slots) pieces.set(s.id, { slot: s, m: sizeUnits(metric(byId[s.id]), shapeOf(byId[s.id]), byId[s.id].category), g: null });
      // toutes les images en même temps, posées sur la carte graphique au fil de l'eau
      await Promise.all(lay.slots.map(async (s) => { try { pieces.get(s.id).g = await addPiece(byId[s.id]); } catch (_) { /* image illisible : la pièce manque, rien de grave */ } }));
    });

    let t0 = 0, last = 0, slow = 0, frames = 0;
    let pickAt = Infinity, chosen = [], seen = '', since = 0;
    const opened = performance.now();
    let ready = false;
    Promise.race([loading, new Promise((r) => setTimeout(r, 1600))]).then(() => { ready = true; });

    /** La tenue est-elle prête (météo comprise) et stable depuis un instant ? */
    const lookForOutfit = (t) => {
      const list = boardPieces();
      const s = getState(), w = s.weather;
      const key = list.length ? `${list.map((p) => p.id)}@${w?.at || 0}` : '';
      if (key !== seen) { seen = key; since = t; }
      // la météo du jour peut encore changer la tenue : on lui laisse le temps d'arriver (hors ligne, on n'attend pas plus)
      const wx = !s.settings.location || t > 3 || (w && (w.manual || Date.now() - w.at < 30 * 60 * 1000));
      return key && wx && t - since > 0.35 ? list : null;
    };

    const frame = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      if (!ready || !lay) { if (now - opened > 4000) leave(true); return; }
      if (!t0) t0 = now;
      const t = (now - t0) / 1000;
      // un appareil qui peine passe à une définition plus légère, sans que ça se voie
      if (last && !done.current) { frames++; if (now - last > 30) slow++; if (frames === 14 && slow > 8 && dpr > 1.5) { dpr = 1.5; resize(); } }
      last = now;

      if (pickAt === Infinity && t > TIMES.pick - 0.2) {
        const list = lookForOutfit(t);
        if (list) {
          pickAt = Math.max(TIMES.pick, t + 0.05);
          const rank = (p) => { const s = pieces.get(p.id)?.slot; return s ? s.order : 1e4; };
          chosen = [...list].sort((a, b) => rank(a) - rank(b)).map((p, i) => ({ ...p, at: pickAt + i * TIMES.step }));
          // la tenue finit à la même netteté que l'app : images en grand, et pièces qui n'étaient pas exposées
          for (const c of chosen) {
            const it = byId[c.id] || getState().items.find((x) => x.id === c.id);
            if (!it) continue;
            const s = artSource(it, { full: true });
            cleanURL(s).then((u) => u && loadImage(u)).then((img) => { if (alive && img) c.g = scene.garment(img, metricsFor(it, s, { guess: true }), 1100); }).catch(() => {});
            c.m = sizeUnits(metricsFor(it, s, { guess: true }), shapeOf(it), it.category);
          }
          markPlayed();
          setPhase('pick');
        } else if (t > TIMES.giveUp) return leave(true);
      }

      const settle = outQuint(t / 1.5);
      // le dressing s'efface quand la dernière pièce est sortie du portant
      const away = pickAt === Infinity ? 0 : smooth((t - pickAt - (chosen.length - 1) * TIMES.step - TIMES.fly * 0.26) / 0.7);
      scene.begin(W, H, [(1 - settle) * -0.62, (1 - settle) * 0.05, 1500, (1 - settle) * 260 + away * 150]);
      const fadeIn = smooth(t / 0.45);
      const stage = fadeIn * (1 - away); // tout le dressing d'un bloc (voir veil)

      if (stage > 0.002) {
        const l = lay;
        // lumière douce derrière les cintres, tringles, étagères
        for (const r of l.rails) scene.rect([r.x0 - 60, r.y - 46, -120], [r.x1 - r.x0 + 120, 0, 0], [0, 250, 0], { top: look.glow, soft: 0.5, alpha: 1 });
        for (const s of l.shelves) {
          const wd = s.x1 - s.x0;
          scene.rect([s.x0 - 6, s.y + 3, -40], [wd + 12, 0, 0], [0, 26, 0], { top: look.floor, bot: [0, 0, 0, 0], mid: [0, 0, 0, look.floor[3] * 0.25], soft: 0.12, alpha: 0.7 });
          scene.rect([s.x0, s.y, -74], [wd, 0, 0], [0, 0, 120], { top: hex(look.shelf[1]), bot: hex(look.shelf[0]), alpha: 1 });
          scene.rect([s.x0, s.y, 46], [wd, 0, 0], [0, 4, 0], { top: hex(look.edge), alpha: 1 });
        }
        const grow = outQuint((t - 0.05) / 0.9);
        const metal = { top: hex(look.rail[0]), mid: hex(look.rail[1]), bot: hex(look.rail[2]) };
        // les deux montants du meuble, puis les tringles
        const y0 = l.rails[0].y - 14, y1 = l.floor;
        for (const x of [l.rails[0].x0, l.rails[0].x1]) scene.rect([x - 2, y0, -6], [0, (y1 - y0) * grow, 0], [4, 0, 0], metal);
        for (const r of l.rails) {
          const mid = (r.x0 + r.x1) / 2, half = ((r.x1 - r.x0) / 2) * grow;
          scene.rect([mid - half, r.y - 2.6, 0], [half * 2, 0, 0], [0, 5.2, 0], metal);
        }
      }

      const list = [...pieces.values()].filter((p) => p.g).sort((a, b) => a.slot.row - b.slot.row || b.slot.x - a.slot.x);
      const restOf = (p) => {
        const s = p.slot;
        const u = clamp((s.x - lay.rails[0].x0) / Math.max(1, lay.rails[0].x1 - lay.rails[0].x0)) * 0.8 + s.row * 0.1;
        const a = outCubic((t - 0.04 - s.order * 0.014) / TIMES.arrive);
        const w = wave(t, u);
        let dx = 0, sw = swing(t - 0.04 - s.order * 0.014 - TIMES.arrive * 0.55, s.stand ? 0 : 0.09);
        // les voisines s'écartent quand une pièce sort
        for (const c of chosen) {
          const o = pieces.get(c.id)?.slot;
          if (!o || o.group !== s.group || o.id === s.id || s.stand) continue;
          const g = outCubic((t - c.at) / 0.45), far = Math.abs(s.x - o.x);
          dx += Math.sign(s.x - o.x) * 9 * g * Math.exp(-far / 34);
          sw += Math.sign(s.x - o.x) * swing(t - c.at - 0.05, 0.07) * Math.exp(-far / 40);
        }
        const kx = p.m.imgW * s.k, ky = p.m.imgH * s.k;
        const [bx0, by0, bx1, by1] = p.m.box;
        return {
          hang: [(bx0 + bx1) / 2, s.stand ? by1 : by0], size: [kx, ky],
          org: [s.x + dx + (1 - a) * (70 + s.order * 3), s.stand ? s.y : s.y + s.drop, (s.stand ? 4 : 0) + w * (s.stand ? 10 : 26)],
          ang: s.rest - w * (s.stand ? 0.3 : 0.46), thick: (s.stand ? 22 : 46) * s.k, sway: [sw + (1 - a) * -0.05, sw * 0.5], flat: s.stand ? 0.75 : 0, alpha: 1,
          w,
        };
      };

      const lerp = (a, b, x) => a + (b - a) * x;
      /** Une pièce choisie : elle glisse hors du portant, se tourne vers toi, puis rejoint sa place dans la tenue. */
      const flight = (c) => {
        const p = pieces.get(c.id)?.g ? pieces.get(c.id) : null;
        const q = clamp((t - c.at) / TIMES.fly);
        const { m } = c;
        const from = p ? restOf(p) : null;
        const hang = from ? from.hang : [(m.box[0] + m.box[2]) / 2, m.box[1]];
        const to = [c.x + hang[0] * c.w, c.y + hang[1] * c.h];
        const f = from || { org: [to[0], to[1] + 26, 0], size: [c.w * 0.92, c.h * 0.92], ang: 0, thick: 0, sway: [0, 0], flat: 1 };
        const racked = !!p && !p.slot.stand;
        const pull = racked ? smooth(q / 0.36) * (m.box[2] - m.box[0]) * f.size[0] * 1.05 : 0;
        const e = inOut(racked ? (q - 0.14) / 0.86 : q);
        const ang = f.ang * (1 - (racked ? inOut((q - 0.2) / 0.55) : outCubic(q * 1.35)));
        const pop = Math.sin(Math.PI * e);
        const wide = lerp(f.size[0], c.w, e);
        // elle passe devant sans jamais sortir de l'écran
        const x = lerp(f.org[0] + pull * Math.cos(f.ang), to[0], e);
        const half = Math.min(W / 2 - 4, ((m.box[2] - m.box[0]) / 2) * wide * Math.cos(ang) * 1.18 + 6);
        return {
          q, lift: Math.max(pop, racked ? smooth(q / 0.36) * (1 - e) : 0), racked: racked && q < 0.32, g: c.g && (q > 0.32 || !p) ? c.g : p?.g || c.g, z: c.z,
          p: {
            hang, size: [wide, lerp(f.size[1], c.h, e)],
            org: [lerp(x, clamp(x, half, W - half), smooth((q - 0.3) / 0.25)), lerp(f.org[1], to[1], e) - pop * 14, lerp(f.org[2] + pull * Math.sin(f.ang), 0, e) + pop * 40],
            ang, thick: f.thick * (1 - smooth((e - 0.5) / 0.45)),
            sway: [f.sway[0] * (1 - e) + swing((q - 0.22) * TIMES.fly, 0.07) * (1 - smooth((q - 0.7) / 0.25)), 0],
            flat: Math.max(f.flat, smooth((q - 0.32) / 0.5)), alpha: p ? 1 : smooth(q / 0.5),
          },
        };
      };
      const fly = chosen.filter((c) => t >= c.at && (c.g || pieces.get(c.id)?.g)).map((c) => ({ id: c.id, ...flight(c) }));
      const moving = new Map(fly.map((f) => [f.id, f]));

      list.forEach((p, i) => {
        const f = moving.get(p.slot.id);
        if ((f && !f.racked) || stage <= 0.002) return;
        const r = f ? f.p : restOf(p);
        const s = p.slot;
        if (s.stand) scene.rect([r.org[0] - r.size[0] * 0.44, s.y - 3, 10], [r.size[0] * 0.88, 0, 0], [0, 9, 0], { top: look.floor, soft: 0.5 });
        else {
          // son cintre : il accompagne la pièce qui sort, puis s'efface
          const w = 250 * s.k, c = Math.cos(r.ang), z = Math.sin(r.ang);
          scene.rect([r.org[0] - (w / 2) * c, s.y - 23 * s.k, r.org[2] - (w / 2) * z], [w * c, 0, w * z], [0, 156 * s.k, 0], { tex: scene.hangers[s.group === 'bottom' ? 1 : 0], alpha: f ? 1 - smooth(f.q / 0.26) : 1 });
        }
        scene.cloth(p.g, r, i, list.length);
      });
      scene.veil(1 - stage);

      // sorties du portant, elles passent devant tout le reste
      scene.front();
      fly.filter((f) => !f.racked).sort((a, b) => a.z - b.z).forEach((f, i, a) => {
        scene.shade(f.g, { ...f.p, org: [f.p.org[0], f.p.org[1] + 3 + f.lift * 16, f.p.org[2] - 40 * f.lift] }, f.p.alpha * (0.13 + f.lift * 0.2) * (dark ? 1.7 : 1));
        scene.cloth(f.g, f.p, i, a.length);
      });

      if (chosen.length && t > endOf(pickAt, chosen.length)) leave(false);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      document.documentElement.style.overflow = '';
      scene.end();
    };
  }, []);

  const name = st.profile.name;
  // le même titre, au même endroit que l'écran « Aujourd'hui » : il ne bouge pas quand l'animation s'efface
  return html`<div class=${'closet is-' + phase} onClick=${() => leave(true)} role="presentation">
    <span class="closet-safe"></span>
    <header class="closet-head today-hero"><div class="date">${formatLongDate(new Date())}</div><h1>${greeting()}${name ? ` ${name}` : ''}</h1></header>
    <canvas ref=${canvasRef} aria-hidden="true"></canvas>
    ${labels.map((l) => html`<span class="closet-label" key=${l.id} style=${`left:${l.x}px;top:${l.y}px`}>${l.text}</span>`)}
    <button type="button" class="closet-skip" onClick=${(e) => { e.stopPropagation(); leave(true); }}>Passer</button>
  </div>`;
}
