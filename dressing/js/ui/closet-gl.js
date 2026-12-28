// Le dressing en volume, dessiné en WebGL 2 sans bibliothèque : utilisé par l'animation du matin
// (closet.js) et par la vue « Portant » de l'onglet Dressing (closet-view.js).
// Un vrai meuble : caisson en chêne, étagères, tiroirs, lumière sous chaque étagère, ombres portées.
// Chaque vêtement est sa vraie photo détourée, enroulée sans l'étirer autour d'un volume de tissu
// (devant, côté, dos, plis), et éclairée par la même lumière que le meuble.
import { artSource, cleanURL, loadImage, metricsFor, measureSource, shapeOf } from './outfit-art.js';
import { sizeUnits } from '../core/compose.js';
import { EYE, BOARD, EDGE, clamp, smooth, inOut, outCubic, swing, quirk } from '../core/closet.js';

const lerp = (a, b, x) => a + (b - a) * x;

const CAM = `
uniform vec2 u_res, u_eye; uniform vec4 u_cam;
vec4 project(vec3 w){
  vec3 p = w - vec3(u_eye, 0.);
  float cy = cos(u_cam.x), sy = sin(u_cam.x), cx = cos(u_cam.y), sx = sin(u_cam.y);
  p = vec3(p.x*cy + p.z*sy, p.y, -p.x*sy + p.z*cy);
  p = vec3(p.x, p.y*cx - p.z*sx, p.y*sx + p.z*cx);
  float D = u_cam.z, wc = D - p.z + u_cam.w;
  vec2 o = (u_eye*2./u_res - 1.)*wc;
  return vec4(p.x*2./u_res.x*D + o.x, -p.y*2./u_res.y*D - o.y, 0., wc);
}`;

const CLOTH_V = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_uv;  // place dans la photo
layout(location=1) in vec2 a_p;   // largeur une fois le tissu enroulé, épaisseur (fractions de la largeur de l'image)
layout(location=2) in vec3 a_n;
layout(location=3) in float a_e;  // passe sous zéro hors du vêtement
uniform vec2 u_hang, u_size, u_sway; uniform vec3 u_org; uniform float u_ang, u_vol;
${CAM}
out vec2 v_uv; out vec3 v_n, v_w; out float v_h, v_e;
void main(){
  vec2 d = (vec2(mix(a_uv.x, a_p.x, u_vol), a_uv.y) - u_hang) * u_size;
  vec3 t = vec3(cos(u_ang), 0., sin(u_ang)), n = vec3(-sin(u_ang), 0., cos(u_ang));
  vec3 w = u_org + t*d.x + vec3(0., d.y, 0.) + n*(a_p.y * u_size.x * u_vol);
  w.x += (u_sway.x + u_sway.y * d.y / max(u_size.y, 1.)) * d.y;
  vec3 l = normalize(vec3(a_n.xy * u_vol, a_n.z));
  v_n = t*l.x + vec3(0., l.y, 0.) + n*l.z;
  v_uv = a_uv; v_e = a_e; v_w = w - u_org; v_h = d.y / max(u_size.y, 1.);
  gl_Position = project(w);
}`;

const CLOTH_F = `#version 300 es
precision highp float;
in vec2 v_uv; in vec3 v_n, v_w; in float v_h, v_e;
uniform sampler2D u_tex; uniform float u_flat, u_alpha, u_in, u_deep; uniform vec3 u_led, u_amb; uniform vec4 u_lift;
out vec4 o;
void main(){
  vec4 c = texture(u_tex, v_uv);
  if (u_flat < .5 && v_e < -.03) discard;
  if (u_flat < .5 && c.a < .97) {
    // au bord d'une manche ou d'un côté, le tissu continue autour du vêtement : il reprend la couleur d'à côté.
    // Pas à l'ourlet, qui reste coupé net.
    vec2 e = vec2(.012, .012*float(textureSize(u_tex, 0).x)/float(textureSize(u_tex, 0).y));
    float l = textureLod(u_tex, v_uv - vec2(e.x, 0.), 2.5).a, r = textureLod(u_tex, v_uv + vec2(e.x, 0.), 2.5).a;
    float t = textureLod(u_tex, v_uv - vec2(0., e.y), 2.5).a, b = textureLod(u_tex, v_uv + vec2(0., e.y), 2.5).a;
    if (t - b < abs(l - r)*1.1 && max(l, r) > .04) {
      float side = l > r ? -1. : 1.;
      for (float i = 1.; i < 9.; i++) {
        vec4 k = textureLod(u_tex, v_uv + vec2(side*i*.004, 0.), .5);
        if (k.a > .985) { c = k; break; }
      }
    }
  }
  if (c.a < .02) discard;
  vec3 rgb = c.rgb / c.a;
  float a = mix(smoothstep(.12, .62, c.a), c.a, u_flat);
  vec3 n = normalize(v_n);
  if (u_in > .5) { o = vec4(rgb * u_amb * .2, 1.) * a * u_alpha; return; }   // l'intérieur du vêtement, par le col ou l'ourlet
  // la lumière de la pièce vient de devant, celle du meuble d'en haut (bande LED sous l'étagère)
  float front = max(0., n.z*.86 - n.y*.3 + .1), top = max(0., -n.y*.72 + n.z*.42 + .12);
  float deep = mix(.46, 1., smoothstep(-1.05, .85, v_w.z / u_deep));         // le fond du meuble est dans l'ombre
  float down = mix(1.16, .84, smoothstep(0., 1.1, v_h));                      // et la lumière baisse vers l'ourlet
  vec3 light = (u_amb * (.40 + .62*front) + u_led * top * down) * deep;
  vec3 lit = rgb * light + u_lift.rgb * u_lift.a * pow(front, 2.) * deep;
  o = vec4(min(mix(lit, rgb, u_flat), vec3(1.)), 1.) * a * u_alpha;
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
in vec2 v_uv; uniform vec4 u_top, u_mid, u_bot; uniform float u_alpha, u_soft; uniform sampler2D u_tex; uniform float u_mode;
out vec4 o;
void main(){
  if (u_mode > 1.5) { o = vec4(0., 0., 0., texture(u_tex, v_uv).r * u_alpha); return; }   // ombre floutée
  if (u_mode > .5) { o = texture(u_tex, v_uv) * u_alpha; return; }                        // image
  vec4 c = v_uv.y < .5 ? mix(u_top, u_mid, v_uv.y*2.) : mix(u_mid, u_bot, v_uv.y*2. - 1.);
  float e = u_soft > 0. ? smoothstep(0., u_soft, v_uv.x)*smoothstep(0., u_soft, 1. - v_uv.x) : 1.;
  if (u_soft > .4) { vec2 q = v_uv*2. - 1.; e = pow(max(0., 1. - dot(q, q)), 1.6); }
  o = vec4(c.rgb*c.a, c.a) * e * u_alpha;
}`;

/* Un panneau du meuble : bois, ombre dans les angles, lumière de la bande LED. */
const PANEL_F = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex; uniform vec2 u_len, u_off; uniform float u_turn, u_alpha, u_wood;
uniform vec4 u_ao;    // ombre dans les angles : gauche, haut, droite, bas
uniform vec4 u_glow;  // force de la LED en haut, portée ; lumière générale, assombrissement vers le bas
uniform vec3 u_led, u_amb;
out vec4 o;
void main(){
  vec2 px = v_uv * u_len, g = (u_turn > .5 ? px.yx : px) + u_off;
  vec3 wood = texture(u_tex, g / vec2(230., 920.)).rgb;
  vec4 d = vec4(px.x, px.y, u_len.x - px.x, u_len.y - px.y);
  vec4 s = u_ao * (exp(-d / 34.)*.62 + exp(-d / 9.)*.38);
  float ao = (1. - s.x)*(1. - s.y)*(1. - s.z)*(1. - s.w);
  // la bande LED ne touche pas les bords : son halo s'arrondit dans les coins
  float along = smoothstep(-30., 60., px.x) * smoothstep(-30., 60., u_len.x - px.x);
  float led = u_glow.x * along * (.62*exp(-px.y / u_glow.y) + .38*exp(-px.y / (u_glow.y*3.4)));
  vec3 light = u_amb * u_glow.z * (1. - u_glow.w*v_uv.y) * ao + u_led * led * mix(1., ao, .5);
  o = vec4(min(wood * light, vec3(1.)), 1.) * u_alpha;
}`;

/* Le bois, dessiné une fois dans une texture : placage à fil droit, veines, pores. */
const BAKE_V = `#version 300 es
layout(location=0) in vec2 a_p; out vec2 v_uv;
void main(){ v_uv = a_p; gl_Position = vec4(a_p*2. - 1., 0., 1.); }`;
const BAKE_F = `#version 300 es
precision highp float;
in vec2 v_uv; uniform vec3 u_c0, u_c1, u_c2; out vec4 o;
float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float n(vec2 p, vec2 r){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); vec2 j = mod(i + 1., r); i = mod(i, r);
  return mix(mix(h(i), h(vec2(j.x, i.y)), f.x), mix(h(vec2(i.x, j.y)), h(j), f.x), f.y); }
float fbm(vec2 u, vec2 r){ float s = 0., a = .5; for (int k = 0; k < 4; k++) { s += a*n(u*r, r); r *= 2.; a *= .5; } return s; }
void main(){
  vec2 u = v_uv;
  float bend = fbm(u, vec2(3., 3.));
  float ring = .5 + .5*sin((u.x*9. + bend*2.6)*6.2832);              // cernes, larges et doux
  float vein = fbm(vec2(u.x + bend*.02, u.y), vec2(46., 5.));        // fil du bois
  float fine = fbm(u, vec2(210., 9.));
  float pore = smoothstep(.70, .86, n(u*vec2(420., 30.), vec2(420., 30.))) * smoothstep(.35, .7, vein);
  float tone = fbm(u, vec2(4., 2.));
  vec3 c = mix(u_c0, u_c1, clamp(ring*.26 + (vein - .35)*.95 + (tone - .5)*.4, 0., 1.));
  c = mix(c, u_c1, (fine - .47)*.7);
  c = mix(c, u_c2, pore*.24);
  o = vec4(c, 1.);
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

const NX = 44, NY = 40;
/** Épaisseur d'une pièce sur son cintre et ampleur de ses plis, en unités de vêtement (≈ mm). */
const BODY = { outer: [66, 5], knit: [58, 4.5], top: [44, 6], dress: [50, 7], bottom: [30, 2.5], shoes: [40, 0], accessory: [18, 0] };

/**
 * Le volume d'une pièce, tiré du contour de sa photo : sur chaque ligne, buste, manche ou jambe devient un
 * tube de tissu aplati. La photo est enroulée dessus en suivant la longueur du tissu : elle n'est jamais étirée.
 * Renvoie les sommets du devant puis du dos (u, v, largeur enroulée, épaisseur, normale, repère du bord).
 */
function volume(alpha, W, H, box, { cat, imgW, seed }) {
  const [body, fold] = BODY[cat] || BODY.top;
  const B = body / imgW, on = (i) => alpha[i] >= 110;
  let h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; ) {
      if (!on(y * W + x)) { x++; continue; }
      let e = x;
      while (e < W && on(y * W + e)) e++;
      const half = (e - x) / 2, mid = (x + e) / 2, z = Math.min(B, (0.62 * half) / W);
      for (let i = x; i < e; i++) h[y * W + i] = z * Math.sqrt(1 - Math.pow(Math.min(1, Math.abs(i + 0.5 - mid) / half), 2.8));
      x = e;
    }
  }
  const blur = (dx, dy) => {
    const o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!on(i)) continue;
      const a = y >= dy && x >= dx && on(i - dx - dy * W) ? h[i - dx - dy * W] : h[i], b = y + dy < H && x + dx < W && on(i + dx + dy * W) ? h[i + dx + dy * W] : h[i];
      o[i] = (h[i] * 2 + a + b) / 4;
    }
    h = o;
  };
  for (let k = 0; k < 14; k++) blur(0, 1);
  blur(1, 0);
  // les épaules se referment en haut
  const close = Math.max(2, (30 / imgW) * W);
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H && !on(y * W + x)) y++;
    for (let i = 0; i < close && y + i < H; i++) h[(y + i) * W + x] *= Math.sqrt((i + 0.3) / close);
  }
  const read = (m, u, v) => {
    const x = clamp(u * W - 0.5, 0, W - 1.001), y = clamp(v * H - 0.5, 0, H - 1.001);
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return (m[j * W + i] * (1 - a) + m[j * W + i + 1] * a) * (1 - b) + (m[(j + 1) * W + i] * (1 - a) + m[(j + 1) * W + i + 1] * a) * b;
  };
  const inside = (u, v) => read(alpha, u, v) >= 128;
  const [x0, y0, x1, y1] = box, ar = H / W, px = 0.01, py = 0.008;
  const C = NX + 1, R = NY + 1, U = new Float32Array(C), V = new Float32Array(R);
  for (let i = 0; i < C; i++) U[i] = clamp(x0 - px + ((x1 - x0 + 2 * px) * i) / NX);
  for (let j = 0; j < R; j++) V[j] = clamp(y0 - py + ((y1 - y0 + 2 * py) * j) / NY);
  const Z = new Float32Array(C * R);
  let X = new Float32Array(C * R);
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) Z[j * C + i] = inside(U[i], V[j]) ? Math.max(0.06 * B, read(h, U[i], V[j])) : -9;
  // le devant et le dos se rejoignent pile sur le contour : hors du vêtement, l'épaisseur passe sous zéro juste ce qu'il faut
  const outer = Z.map((z, l) => {
    if (z > -9) return z;
    const i = l % C, j = (l - i) / C;
    let best = -9;
    for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= C || b >= R || Z[b * C + a] <= 0) continue;
      if (dj === -1) { best = Math.max(best, Z[b * C + a]); continue; } // sous l'ourlet : le tube reste ouvert
      let lo = 0, hi = 1; // du sommet intérieur (0) vers celui-ci (1)
      for (let k = 0; k < 6; k++) { const t = (lo + hi) / 2; if (inside(U[a] + (U[i] - U[a]) * t, V[b] + (V[j] - V[b]) * t)) lo = t; else hi = t; }
      best = Math.max(best, (-Z[b * C + a] * (1 - lo)) / Math.max(0.08, lo));
    }
    return best > -9 ? best : -B;
  });
  Z.set(outer);
  const m = NX / 2;
  for (let j = 0; j < R; j++) {
    const o = j * C;
    X[o + m] = U[m];
    for (const s of [1, -1]) for (let i = m + s; i >= 0 && i < C; i += s) {
      const du = Math.abs(U[i] - U[i - s]), dz = (Z[o + i] - Z[o + i - s]) / (du || 1);
      X[o + i] = X[o + i - s] + s * du * Math.sqrt(1 - Math.min(0.88, dz * dz));
    }
  }
  for (let k = 0; k < 4; k++) {
    const o = X.slice();
    for (let j = 1; j < NY; j++) for (let i = 0; i < C; i++) o[j * C + i] = (X[(j - 1) * C + i] + 2 * X[j * C + i] + X[(j + 1) * C + i]) / 4;
    X = o;
  }
  // plis du tissu qui tombe : nuls aux épaules, plus amples vers l'ourlet
  const F = fold / imgW, f1 = 3 + quirk(seed, 1) * 3, f2 = quirk(seed, 2) * 3, len = 130 + 25 * quirk(seed, 4);
  const out = new Float32Array(C * R * 2 * 8);
  let q = 0;
  for (const side of [1, -1]) {
    const P = new Float32Array(C * R);
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      const v = (V[j] - y0) / (y1 - y0), a = (U[i] * imgW * 6.2832) / len, z = Z[j * C + i];
      const w = (Math.sin(a + f1 + v * 1.6 * f2) + 0.55 * Math.sin(a * 1.83 + f2 - v * 1.1)) * F * Math.pow(clamp(v), 1.15) * clamp(z / (0.45 * B));
      P[j * C + i] = side * z + w;
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      const l = j * C + Math.max(0, i - 1), r = j * C + Math.min(NX, i + 1), t = Math.max(0, j - 1) * C + i, b = Math.min(NY, j + 1) * C + i;
      const ax = X[r] - X[l], az = P[r] - P[l], by = (V[Math.min(NY, j + 1)] - V[Math.max(0, j - 1)]) * ar, bx = X[b] - X[t], bz = P[b] - P[t];
      let nx = -az * by, ny = az * bx - ax * bz, nz = ax * by;
      const n = (Math.hypot(nx, ny, nz) || 1) * side;
      nx /= n; ny /= n; nz /= n;
      out.set([U[i], V[j], X[j * C + i], P[j * C + i], nx, ny, nz, Z[j * C + i] / B], q);
      q += 8;
    }
  }
  return out;
}

const PAD = 0.22; // marge de l'ombre autour de la pièce (fraction de l'image)

/** Ombre floutée d'une pièce, calculée une fois pour toutes : une petite image en niveaux de gris. */
function softShadow(alpha, W, H) {
  const w = 72, h = Math.max(24, Math.round((w * H) / W));
  let a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = ((x + 0.5) / w) * (1 + 2 * PAD) - PAD, v = ((y + 0.5) / h) * (1 + 2 * PAD) - PAD;
    if (u >= 0 && v >= 0 && u < 1 && v < 1) a[y * w + x] = alpha[Math.floor(v * H) * W + Math.floor(u * W)] / 255;
  }
  for (let k = 0; k < 3; k++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const o = new Float32Array(w * h), r = 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const X = x + i * dx, Y = y + i * dy; if (X >= 0 && Y >= 0 && X < w && Y < h) s += a[Y * w + X]; }
      o[y * w + x] = s / (2 * r + 1);
    }
    a = o;
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i] * 255);
  return { w, h, data: out };
}

export const hex = (h, a = 1) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, a];

/** Le cintre : crochet chromé et épaules en bois (ou pinces pour un pantalon), dessinés une fois. */
function hangerTexture(clips, dark) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.lineCap = 'round'; g.lineJoin = 'round';
  const metal = g.createLinearGradient(200, 0, 312, 0);
  for (const [p, k] of dark ? [[0, '#6f6f76'], [0.5, '#e4e2de'], [1, '#55555a']] : [[0, '#77777e'], [0.45, '#f2f2f4'], [1, '#5e5e65']]) metal.addColorStop(p, k);
  const hook = () => { g.beginPath(); g.moveTo(218, 84); g.arc(256, 72, 38, Math.PI * 0.9, Math.PI * 2.35); g.quadraticCurveTo(256, 132, 256, 172); g.stroke(); };
  g.strokeStyle = metal; g.lineWidth = 15; hook();
  if (clips) {
    g.lineWidth = 16; g.beginPath(); g.moveTo(80, 184); g.lineTo(432, 184); g.stroke();
    g.lineWidth = 30; for (const x of [104, 408]) { g.beginPath(); g.moveTo(x, 190); g.lineTo(x, 262); g.stroke(); }
  } else {
    const wood = g.createLinearGradient(0, 160, 0, 300);
    for (const [p, k] of dark ? [[0, '#8a6a4c'], [1, '#4a3727']] : [[0, '#b98d62'], [1, '#7f5a3a']]) wood.addColorStop(p, k);
    g.strokeStyle = wood; g.lineWidth = 26;
    g.beginPath(); g.moveTo(46, 288); g.quadraticCurveTo(232, 196, 256, 180); g.quadraticCurveTo(280, 196, 466, 288); g.stroke();
  }
  return c;
}

/** Un nom de catégorie, gravé dans le chant de l'étagère. */
function labelTexture(text, ink, edge) {
  const s = 4, c = document.createElement('canvas');
  const g = c.getContext('2d'), font = `600 ${11.5 * s}px Inter, -apple-system, system-ui, sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 8 * s; c.height = 18 * s;
  g.font = font; g.textBaseline = 'middle';
  g.fillStyle = edge; g.fillText(text, 0, 9 * s + s * 0.6);
  g.fillStyle = ink; g.fillText(text, 0, 9 * s);
  return c;
}

/** Les deux ambiances : chêne clair de jour, chêne fumé la nuit. */
export const LOOK = {
  light: {
    wood: ['#dfd2be', '#c5b092', '#94795a'], amb: [1, 0.99, 0.975], led: [0.44, 0.41, 0.36], glow: 1.15, back: 0.88, side: 0.82, front: 1.03, lift: [0, 0, 0, 0],
    rail: ['#fbfbfc', '#a9a9b0', '#6d6d74'], ink: 'rgba(66, 48, 30, 0.86)', edge: 'rgba(255, 250, 240, 0.55)', shade: 0.42, gap: '#5d4a33',
  },
  dark: {
    wood: ['#5b4b3e', '#3c3027', '#1f1812'], amb: [0.62, 0.61, 0.62], led: [0.95, 0.80, 0.60], glow: 1.35, back: 0.86, side: 0.74, front: 1.02, lift: [1, 0.96, 0.9, 0.028],
    rail: ['#d9d3ca', '#77736e', '#35332f'], ink: 'rgba(255, 240, 220, 0.78)', edge: 'rgba(0, 0, 0, 0.5)', shade: 0.6, gap: '#0c0906',
  },
};

/** Prépare la scène dans un canvas (null si WebGL 2 manque). Rien n'est gardé d'une image à l'autre. */
export function createScene(canvas, dark) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const look = LOOK[dark ? 'dark' : 'light'];
  const cloth = program(gl, CLOTH_V, CLOTH_F), quad = program(gl, QUAD_V, QUAD_F), board = program(gl, QUAD_V, PANEL_F), bake = program(gl, BAKE_V, BAKE_F);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const sharp = aniso ? Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const wrap = (mode) => { for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, mode); };
  const smoothly = () => {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
  };
  const texture = (src) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    smoothly();
    wrap(gl.CLAMP_TO_EDGE);
    return t;
  };
  const grey = ({ w, h, data }) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    wrap(gl.CLAMP_TO_EDGE);
    return t;
  };
  // colonnes du fond vers l'avant : la manche la plus proche passe devant sans calcul de profondeur
  const idx = new Uint16Array(NX * NY * 12), back = (NX + 1) * (NY + 1);
  let q = 0;
  for (let i = 0; i < NX; i++) for (const [o, s] of [[back, 1], [0, 0]]) for (let j = 0; j < NY; j++) {
    const a = o + j * (NX + 1) + i, b = a + NX + 1;
    idx.set(s ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1], q);
    q += 6;
  }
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

  // le bois, une fois pour toutes
  const wood = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, wood);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wood, 0);
  gl.viewport(0, 0, 1024, 1024);
  gl.useProgram(bake.p);
  look.wood.forEach((c, i) => gl.uniform3f(bake.u['u_c' + i], ...hex(c).slice(0, 3)));
  gl.bindVertexArray(unit);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.bindTexture(gl.TEXTURE_2D, wood);
  smoothly();
  wrap(gl.REPEAT);

  const hangers = [texture(hangerTexture(false, dark)), texture(hangerTexture(true, dark))];
  const names = new Map();

  let W = 1, H = 1, cam = [0, 0, EYE, 0], eye = [0, 0];
  const use = (pr) => { gl.useProgram(pr.p); gl.uniform2f(pr.u.u_res, W, H); gl.uniform2f(pr.u.u_eye, ...eye); gl.uniform4f(pr.u.u_cam, ...cam); };
  const corner = (u, a, b, c) => { gl.uniform3f(u.u_a, ...a); gl.uniform3f(u.u_b, ...b); gl.uniform3f(u.u_c, ...c); };
  const strip = () => { gl.bindVertexArray(unit); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const bind = (t) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); };

  function rect(a, b, c, { top = [0, 0, 0, 0], mid, bot, soft = 0, alpha = 1, tex = null, mode = 1 }) {
    use(quad);
    corner(quad.u, a, b, c);
    gl.uniform1f(quad.u.u_mode, tex ? mode : 0);
    if (tex) bind(tex);
    gl.uniform4f(quad.u.u_top, ...top); gl.uniform4f(quad.u.u_mid, ...(mid || top)); gl.uniform4f(quad.u.u_bot, ...(bot || mid || top));
    gl.uniform1f(quad.u.u_soft, soft); gl.uniform1f(quad.u.u_alpha, alpha);
    strip();
  }
  /** Un panneau de bois. turn : fil du bois couché ; ao : ombre des quatre angles ; glow : LED du haut. */
  function panel(a, b, c, { turn = false, ao = [0, 0, 0, 0], glow = 0, reach = 60, light = 1, fall = 0, off = 0, face = true }) {
    use(board);
    const u = board.u;
    corner(u, a, b, c);
    bind(wood);
    gl.uniform2f(u.u_len, Math.hypot(...b), Math.hypot(...c));
    gl.uniform2f(u.u_off, off * 61.7, off * 233.1);
    gl.uniform1f(u.u_turn, turn ? 1 : 0); gl.uniform1f(u.u_alpha, 1);
    gl.uniform4f(u.u_ao, ...ao); gl.uniform4f(u.u_glow, glow, reach, light, fall);
    gl.uniform3f(u.u_led, ...look.led); gl.uniform3f(u.u_amb, ...look.amb);
    if (face) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); }
    strip();
    gl.disable(gl.CULL_FACE);
  }
  /** Ombre douce d'une pièce. onto : seulement sur ce qui est déjà dessiné. */
  function shade(g, { hang, size, org, ang }, alpha, onto = false) {
    if (alpha < 0.004) return;
    const c = Math.cos(ang), z = Math.sin(ang), k = 1 + 2 * PAD, x = (-PAD - hang[0]) * size[0], y = (-PAD - hang[1]) * size[1];
    if (onto) gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    rect([org[0] + x * c, org[1] + y, org[2] + x * z], [k * size[0] * c, 0, k * size[0] * z], [0, k * size[1], 0], { tex: g.soft, mode: 2, alpha });
    if (onto) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  return {
    rect, panel, hangers, shade, look, dark,
    eye: () => eye,
    /** Envoie une photo détourée à la carte graphique : image, volume, ombre. tall : hauteur gardée, en pixels. */
    garment(img, m, tall, spec) {
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      const s = Math.min(1, tall / Math.max(iw, ih));
      const c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(iw * s)); c.height = Math.max(2, Math.round(ih * s));
      const cg = c.getContext('2d');
      cg.imageSmoothingQuality = 'high';
      cg.drawImage(img, 0, 0, c.width, c.height);
      const w = 128, h = Math.max(8, Math.round((w * ih) / iw));
      const t = document.createElement('canvas');
      t.width = w; t.height = h;
      const g = t.getContext('2d', { willReadFrequently: true });
      g.drawImage(c, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
      for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
      const vao = gl.createVertexArray(), vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, volume(a, w, h, m.box, spec), gl.STATIC_DRAW);
      for (const [i, n, o] of [[0, 2, 0], [1, 2, 8], [2, 3, 16], [3, 1, 28]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bindVertexArray(null);
      const tex = texture(c), soft = grey(softShadow(a, w, h));
      return { tex, soft, vao, count: idx.length, free() { gl.deleteTexture(tex); gl.deleteTexture(soft); gl.deleteVertexArray(vao); gl.deleteBuffer(vbo); } };
    },
    /** Nouvelle image : taille en points, caméra [lacet, tangage, distance, recul], hauteur de l'œil. */
    begin(w, h, view, at = [w / 2, h / 2]) {
      W = w; H = h; cam = view; eye = at;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    cloth(g, p) {
      use(cloth);
      const u = cloth.u;
      bind(g.tex);
      gl.uniform2f(u.u_hang, ...p.hang); gl.uniform2f(u.u_size, ...p.size); gl.uniform3f(u.u_org, ...p.org);
      gl.uniform1f(u.u_ang, p.ang); gl.uniform1f(u.u_vol, p.vol); gl.uniform2f(u.u_sway, ...p.sway);
      gl.uniform1f(u.u_alpha, p.alpha); gl.uniform1f(u.u_flat, p.flat); gl.uniform1f(u.u_deep, p.deep || 100);
      gl.uniform3f(u.u_led, ...look.led); gl.uniform3f(u.u_amb, ...look.amb); gl.uniform4f(u.u_lift, ...look.lift);
      gl.bindVertexArray(g.vao);
      gl.enable(gl.CULL_FACE);
      if (p.vol > 0.05) { gl.cullFace(gl.FRONT); gl.uniform1f(u.u_in, 1); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0); }
      gl.cullFace(gl.BACK);
      gl.uniform1f(u.u_in, 0);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
    },
    label(text, x, y, z) {
      if (!names.has(text)) { const c = labelTexture(text, look.ink, look.edge); names.set(text, { t: texture(c), w: c.width / 4, h: c.height / 4 }); }
      const n = names.get(text);
      rect([x, y - n.h / 2, z], [n.w, 0, 0], [0, n.h, 0], { tex: n.t });
    },
    /** Efface d'un bloc tout ce qui est déjà dessiné (0 : rien, 1 : tout), sans laisser voir les pièces au travers. */
    veil(a) {
      if (a <= 0) return;
      const keep = [cam, eye];
      cam = [0, 0, EYE, 0]; eye = [W / 2, H / 2];
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      rect([-W, -H, 0], [W * 3, 0, 0], [0, H * 3, 0], { top: [0, 0, 0, 1], alpha: a });
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      [cam, eye] = keep;
    },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/* ---------------- Le meuble et les pièces ---------------- */

/** L'intérieur du meuble : fond, joues, dessous et dessus des étagères, tringles, ombres des vêtements sur le fond. */
export function drawInside(scene, lay, poses = []) {
  const { look } = scene, d = lay.depth;
  // du plus loin de l'œil au plus proche : chaque étagère cache bien ce qui est derrière elle
  const far = (c) => Math.abs((c.y0 + c.y1) / 2 - scene.eye()[1]);
  lay.cells.map((c, i) => [c, i]).sort((a, b) => far(b[0]) - far(a[0])).forEach(([c, i]) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0, glow = look.glow * c.led;
    scene.panel([c.x0, c.y0, -d], [w, 0, 0], [0, h, 0], { ao: [0.5, 0.3, 0.5, 0.5], glow, reach: Math.min(70, h * 0.4), light: look.back, fall: 0.2, off: i });
    scene.panel([c.x0, c.y0, d], [0, 0, -2 * d], [0, h, 0], { ao: [0, 0.3, 0.5, 0.35], glow: glow * 0.6, reach: 56, light: look.side, fall: 0.16, off: i + 3 });
    scene.panel([c.x1, c.y0, -d], [0, 0, 2 * d], [0, h, 0], { ao: [0.5, 0.3, 0, 0.35], glow: glow * 0.6, reach: 56, light: look.side, fall: 0.16, off: i + 5 });
    scene.panel([c.x0, c.y1, -d], [w, 0, 0], [0, 0, 2 * d], { turn: true, ao: [0.4, 0.55, 0.4, 0], light: look.front * 0.94, off: i + 7 });
    scene.panel([c.x0, c.y0, d], [w, 0, 0], [0, 0, -2 * d], { turn: true, ao: [0.4, 0, 0.4, 0.4], light: look.side * 0.8, off: i + 9 });
    // la bande LED, juste derrière le chant
    scene.rect([c.x0 + 6, c.y0 + 0.5, d * 0.8], [w - 12, 0, 0], [0, 0, -5], { top: [1, scene.dark ? 0.9 : 0.98, scene.dark ? 0.74 : 0.93, 0.95 * Math.min(1, c.led)], soft: 0.02 });
  });
  // ombres des vêtements sur le fond, puis tringles
  for (const [p, r] of poses) if (!p.slot.stand) scene.shade(p.g, { ...r, org: [r.org[0] + 5, r.org[1] + 10, -d + 1], ang: 1.02, size: [r.size[0] * 1.06, r.size[1] * 1.02] }, look.shade * 0.42 * r.alpha, true);
  const metal = { top: hex(look.rail[0]), mid: hex(look.rail[1]), bot: hex(look.rail[2]) };
  for (const r of lay.rails) {
    scene.rect([r.x0, r.y + 4, -d + 1], [r.x1 - r.x0, 0, 0], [0, 12, 0], { top: [0, 0, 0, 0], mid: [0, 0, 0, 0.16], bot: [0, 0, 0, 0] });
    scene.rect([r.x0, r.y - 3, 0], [r.x1 - r.x0, 0, 0], [0, 6, 0], metal);
    for (const x of [r.x0, r.x1 - 3]) scene.rect([x, r.y - 6, 0], [3, 0, 0], [0, 12, 0], metal);
  }
}

/** Ce qui passe devant les vêtements : chants des étagères et des montants, noms gravés, tiroirs. */
export function drawFront(scene, lay) {
  const { look } = scene, d = lay.depth, z = d + 1;
  const line = (x, y, w, h, a, c = [0, 0, 0]) => scene.rect([x, y, z + 0.5], [w, 0, 0], [0, h, 0], { top: [...c, a] });
  lay.boards.forEach((b, i) => {
    const w = b.x1 - b.x0;
    // ombre que l'étagère fait juste en dessous, puis son chant
    scene.panel([b.x0, b.y, z], [w, 0, 0], [0, b.h, 0], { turn: true, light: look.front, fall: 0.05, off: i + 11 });
    line(b.x0, b.y, w, 1, scene.dark ? 0.12 : 0.5, [1, 0.97, 0.92]);
    line(b.x0, b.y + b.h - 1, w, 1, 0.22);
  });
  lay.drawers.forEach((b, i) => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    scene.rect([b.x0 - 1, b.y0 - 2, z - 0.5], [w + 2, 0, 0], [0, h + 2, 0], { top: hex(look.gap) });
    scene.panel([b.x0, b.y0, z], [w, 0, 0], [0, h, 0], { turn: true, light: look.front, fall: 0.1, off: 2.4 });
    line(b.x0, b.y0, w, 1, scene.dark ? 0.14 : 0.5, [1, 0.97, 0.92]);
    // prise de main creusée en haut du tiroir
    scene.rect([b.x0 + w / 2 - 26, b.y0, z + 0.4], [52, 0, 0], [0, 5, 0], { top: [...hex(look.gap).slice(0, 3), 0.95], bot: [...hex(look.gap).slice(0, 3), 0.7], soft: 0.03 });
  });
  lay.posts.forEach((b, i) => {
    scene.panel([b.x, b.y0, z], [EDGE, 0, 0], [0, b.y1 - b.y0, 0], { light: look.front, off: i + 17 });
    line(b.x, b.y0, 1, b.y1 - b.y0, scene.dark ? 0.1 : 0.35, [1, 0.97, 0.92]);
    line(b.x + EDGE - 1, b.y0, 1, b.y1 - b.y0, 0.2);
  });
  for (const l of lay.labels) scene.label(l.text, l.x, l.y + BOARD / 2, z + 1);
}

/** Une pièce à sa place dans le dressing, avec son cintre et l'ombre qu'elle fait à sa voisine. */
export function drawPiece(scene, p, r, { hanger = 1, shadow = 1 } = {}) {
  const s = p.slot, { look } = scene;
  if (s.stand) {
    // ombre large sur l'étagère, puis ombre de contact, serrée et plus sombre, juste sous la semelle
    const w = s.w * 1.16, d = Math.min(p.deep * 0.8, 46), t = s.w * 0.98, y = s.y - 0.4;
    scene.rect([r.org[0] - w / 2, y, r.org[2] - d * 0.7], [w, 0, 0], [0, 0, d * 1.4], { top: [0, 0, 0, 0.42 * shadow], soft: 0.5 });
    scene.rect([r.org[0] - t / 2, y, r.org[2] - 13], [t, 0, 0], [0, 0, 26], { top: [0, 0, 0, 0.8 * shadow], soft: 0.5 });
  } else {
    scene.shade(p.g, { ...r, org: [r.org[0] + 8, r.org[1] + 5, r.org[2]] }, look.shade * 1.25 * shadow, true);
    const w = 250 * s.k, c = Math.cos(r.ang), z = Math.sin(r.ang);
    scene.rect([r.org[0] - (w / 2) * c, r.org[1] - s.drop - 23 * s.k, r.org[2] - (w / 2) * z], [w * c, 0, w * z], [0, 156 * s.k, 0], { tex: scene.hangers[s.clips ? 1 : 0], alpha: hanger });
  }
  scene.cloth(p.g, r);
}

/** Position d'une pièce au repos. open : 0 à 1, elle s'entrouvre ; dx, sway : décalage et balancement. */
export function restPose(p, { dx = 0, sway = 0, open = 0 } = {}) {
  const s = p.slot;
  const [bx0, by0, bx1, by1] = p.m.box;
  return {
    hang: [(bx0 + bx1) / 2, s.stand ? by1 : by0], size: [p.m.imgW * s.k, p.m.imgH * s.k],
    org: [s.x + dx, s.stand ? s.y : s.y + s.drop, (s.stand ? 4 : 0) + open * (s.stand ? 12 : 26)],
    ang: s.rest - open * (s.stand ? s.rest : 0.5), vol: s.stand ? 0.3 : 1, sway: [sway + (s.tilt || 0), sway * 0.5], flat: s.stand ? 0.55 : 0, alpha: 1, deep: p.deep,
  };
}

/** Tailles et photos des pièces à ranger. load(scene, id, hauteur) envoie une photo à la carte graphique. */
export async function closetPieces(items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const src = new Map(items.map((i) => [i.id, artSource(i, { full: true })]));
  await Promise.all(items.map((i) => measureSource(src.get(i.id))));
  const measure = (i) => sizeUnits(metricsFor(i, src.get(i.id), { guess: true }), shapeOf(i), i.category);
  return {
    byId, measure,
    size: (i) => { const m = measure(i); return { w: (m.box[2] - m.box[0]) * m.imgW, h: (m.box[3] - m.box[1]) * m.imgH }; },
    async load(scene, id, tall) {
      const url = await cleanURL(src.get(id));
      return url ? garmentOf(scene, await loadImage(url), byId.get(id), src.get(id), tall) : null;
    },
  };
}

/** Le vêtement en volume, à partir de son image. */
export function garmentOf(scene, img, item, src, tall) {
  const m = metricsFor(item, src, { guess: true });
  return scene.garment(img, m, tall, { cat: item.category, imgW: sizeUnits(m, shapeOf(item), item.category).imgW, seed: item.id });
}

/**
 * Une pièce qui sort : elle glisse hors du portant, se tourne vers toi, puis rejoint sa place à l'écran.
 * rest : sa position au repos (ou null si elle n'est pas exposée) ; to : { x, y, w, h }, cadre de l'image à l'arrivée ;
 * q : 0 (rangée) à 1 (arrivée) ; time : durée du trajet en secondes ; width : largeur de l'écran.
 */
export function flightPose(m, rest, to, q, { stand = false, time = 1, width }) {
  const hang = rest ? rest.hang : [(m.box[0] + m.box[2]) / 2, m.box[1]];
  const end = [to.x + hang[0] * to.w, to.y + hang[1] * to.h];
  const f = rest || { org: [end[0], end[1] + 26, 0], size: [to.w * 0.92, to.h * 0.92], ang: 0, vol: 0, sway: [0, 0], flat: 1 };
  const racked = !!rest && !stand;
  const out = smooth(q / 0.36), full = (m.box[2] - m.box[0]) * f.size[0];
  const pull = racked ? out * full * 1.05 : 0;
  const e = inOut(racked ? (q - 0.14) / 0.86 : q);
  const ang = f.ang * (1 - (racked ? inOut((q - 0.2) / 0.55) : outCubic(q * 1.35)));
  const pop = Math.sin(Math.PI * e), wide = lerp(f.size[0], to.w, e);
  // elle passe devant sans jamais sortir de l'écran
  const x = lerp(f.org[0] + pull * Math.cos(f.ang), end[0], e);
  const half = Math.min(width / 2 - 4, ((m.box[2] - m.box[0]) / 2) * wide * Math.cos(ang) * 1.18 + 6);
  return {
    racked: racked && q < 0.32,
    lift: Math.max(pop, racked ? out * (1 - e) : 0),
    pose: {
      hang, size: [wide, lerp(f.size[1], to.h, e)],
      org: [lerp(x, clamp(x, half, width - half), smooth((q - 0.3) / 0.25)), lerp(f.org[1], end[1], e) - pop * 14, lerp(f.org[2] + pull * Math.sin(f.ang), 0, e) + pop * 40],
      ang, vol: f.vol * (1 - smooth((e - 0.4) / 0.6)), deep: (rest?.deep || 100) * (1 + out * 1.5),
      sway: [f.sway[0] * (1 - e) + swing((q - 0.22) * time, 0.07) * (1 - smooth((q - 0.7) / 0.25)), 0],
      flat: Math.max(f.flat, smooth((q - 0.32) / 0.5)), alpha: rest ? 1 : smooth(q / 0.5),
    },
  };
}

/** Dessine une pièce en vol, avec son ombre douce. */
export function drawFlying(scene, g, { pose, lift }, rest = 0.13) {
  scene.shade(g, { ...pose, org: [pose.org[0], pose.org[1] + 3 + lift * 16, pose.org[2] - 40 * lift] }, pose.alpha * (rest + lift * 0.24) * (scene.dark ? 1.7 : 1));
  scene.cloth(g, pose);
}
