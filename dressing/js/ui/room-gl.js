// Dessine la pièce du dressing en WebGL 2. Les murs, le bois et la pierre viennent d'images calculées en lancer de rayons
// (room/ : la lumière du jour d'un côté, les bandeaux lumineux de l'autre), posées sur leurs vrais volumes : la caméra
// peut glisser, la perspective suit. Chaque vêtement est une image en relief, avec son ombre au fond et son reflet au sol.
import { ROOM } from '../core/room.js';
import { SHAPES } from '../core/room-shapes.js';
import { program } from './stage-gl.js';

const EYE = `
uniform vec3 u_cam; uniform vec3 u_proj; uniform float u_flip;   // caméra : x, distance ; projection : 2s/W, 2s/H, décalage
vec4 see(vec3 p){
  if (u_flip > .5) p.z = -p.z;
  float w = (u_cam.y + p.y) / u_cam.y;
  return vec4((p.x - u_cam.x)*u_proj.x, (p.z - 1.3)*u_proj.y + w*u_proj.z, 1.5455*w - .7636, w);
}`;
const TONE = `
uniform vec2 u_light;
vec3 lit(vec3 day, vec3 led){
  vec3 x = pow(day, vec3(2.2))*1.2*u_light.x + pow(led, vec3(2.2))*1.5*u_light.y;
  x = clamp(x*(2.51*x + .03)/(x*(2.43*x + .59) + .14), 0., 1.);
  return mix(x*12.92, 1.055*pow(max(x, 1e-5), vec3(.416667)) - .055, step(.0031308, x));
}
float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453) - .5; }`;

/* les meubles, le sol et le plafond */
const WV = `#version 300 es
precision highp float; layout(location=0) in vec3 a_p; uniform float u_x; out vec3 v_p;
${EYE}
void main(){ v_p = a_p; gl_Position = see(a_p + vec3(u_x, 0., 0.)); }`;
const WF = `#version 300 es
precision highp float; in vec3 v_p; uniform sampler2D u_day, u_led, u_back; uniform float u_kind; uniform vec2 u_size; out vec4 o;
${TONE}
void main(){
  vec2 q;
  if (u_kind < .5) { float t = ${ROOM.far.toFixed(2)}/(${ROOM.far.toFixed(2)} + v_p.y); q = vec2(v_p.x*t/${ROOM.bay.toFixed(2)} + .5, 1. - (${ROOM.eye.toFixed(2)} + (v_p.z - ${ROOM.eye.toFixed(2)})*t)/${ROOM.top.toFixed(2)}); }
  else { q = vec2(v_p.x/${ROOM.bay.toFixed(2)} + .5, -v_p.y/${ROOM.front.toFixed(2)}); if (u_kind > 1.5) q.y = 1. - q.y; }
  vec3 c = lit(texture(u_day, q).rgb, texture(u_led, q).rgb);
  if (u_kind > .5 && u_kind < 1.5) {   // la pierre polie : le dressing s'y reflète, de plus en plus flou vers toi
    vec2 s = gl_FragCoord.xy / u_size; float d = -v_p.y, l = 1.2 + 3.2*smoothstep(0., .9, d); vec2 r = vec2(.0045, .0030)*(.25 + 2.6*d); vec3 m = vec3(0.);
    for (int i = 0; i < 9; i++) { float a = float(i)*2.4, k = sqrt((float(i) + .5)/9.); m += textureLod(u_back, s + r*k*vec2(cos(a), sin(a)*1.6), l).rgb; }
    float k = .20 + .16*smoothstep(0., .9, d); c = min(c*(1. - k*.62) + m/9.*k, 1.);
  }
  o = vec4(c + grain(gl_FragCoord.xy)/255., 1.);
}`;

/* les vêtements : une grille soulevée par sa carte de profondeur */
const GV = `#version 300 es
precision highp float; layout(location=0) in vec2 a_g; uniform highp sampler2D u_deep;
uniform vec3 u_at; uniform vec4 u_box; uniform vec4 u_how; uniform vec2 u_row; uniform vec2 u_hang; out vec2 v_g; out vec3 v_p;   // u_box : largeur, hauteur, échelle, recul de l'œil ; u_how : relief, élan, avance, 1 = ombre
${EYE}
void main(){
  v_g = a_g; vec2 q = (a_g - .5)*u_box.xy; float d = 0.;
  if (u_how.w < .5) d = (textureLod(u_deep, a_g, 0.).r - .5)*2.*u_how.x;
  float e = 1. + d/u_box.w;
  vec3 p = u_at + u_box.z*vec3(q.x*e, d, -q.y*e);
  if (u_how.w > .5) p = vec3(u_at.x + q.x*u_box.z*1.05 + .02, u_at.y, u_at.z - q.y*u_box.z*1.04 - .055);
  float low = clamp((u_row.y - p.z)/(u_row.y - u_row.x), 0., 1.);
  p.x += u_how.y*low*sqrt(low); p.y -= u_how.z;
  v_p = p; gl_Position = see(p);
}`;
const GF = `#version 300 es
precision highp float; in vec2 v_g; in vec3 v_p; uniform sampler2D u_img; uniform vec4 u_how; uniform vec3 u_tint; uniform vec2 u_row; uniform vec3 u_open; uniform float u_a; uniform vec3 u_cam; out vec4 o;
void main(){
  // on ne voit la pièce qu'à travers l'ouverture de son meuble
  float t = u_cam.y/(u_cam.y + v_p.y), x = u_cam.x + (v_p.x - u_cam.x)*t, f = max(fwidth(x), 1e-5);
  float k = u_a * clamp((x - u_open.x)/f + .5, 0., 1.) * clamp((u_open.y - x)/f + .5, 0., 1.);
  if (k <= 0.) discard;
  if (u_how.w > .5) {
    float a = 0.; vec2 r = vec2(.085, .064);
    for (int i = 0; i < 12; i++) { float g = float(i)*2.4, q = sqrt((float(i) + .5)/12.); a += textureLod(u_img, v_g + r*q*vec2(cos(g), sin(g)), 4.).a; }
    vec2 e = smoothstep(0., .08, v_g)*smoothstep(0., .08, 1. - v_g); o = vec4(0., 0., 0., a/12.*k*e.x*e.y); return;
  }
  vec4 c = texture(u_img, v_g); float h = clamp((v_p.z - u_row.x)/(u_row.y - u_row.x), 0., 1.);
  vec3 e = c.rgb * u_tint * mix(1. - u_open.z, 1. + u_open.z*.4, h*h);
  o = vec4(e + (c.a - e)*vec3(.075, .062, .05)*u_open.z*(1. + h), c.a) * k;   // le soir, la lumière d'ambiance débouche les noirs
}`;

/* une ombre douce posée à plat sous la pièce */
const SV = `#version 300 es
precision highp float; layout(location=0) in vec2 a_g; uniform vec3 u_at; uniform vec2 u_r; out vec2 v;
${EYE}
void main(){ v = a_g*2. - 1.; gl_Position = see(u_at + vec3(v*u_r, 0.)); }`;
const SF = `#version 300 es
precision highp float; in vec2 v; uniform float u_a; out vec4 o; void main(){ o = vec4(0., 0., 0., u_a*pow(max(0., 1. - dot(v, v)), 1.7)); }`;

/* la pièce floutée, derrière un vêtement sorti */
const BV = `#version 300 es
layout(location=0) in vec2 a_g; out vec2 v; void main(){ v = a_g; gl_Position = vec4(a_g*2. - 1., 0., 1.); }`;
const BF = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D u_img; uniform vec2 u_px; uniform vec4 u_veil; out vec4 o;
float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453) - .5; }
void main(){
  vec3 c = vec3(0.); float n = 0.;
  float lod = max(0., log2(u_px.y*float(textureSize(u_img, 0).y)*.26)); // autant de points, bien répartis : doux même quand le flou commence
  for (int i = 0; i < 40; i++) { float a = float(i)*2.39996, k = sqrt((float(i) + .5)/40.); vec3 s = textureLod(u_img, v + u_px*k*vec2(cos(a), sin(a)), lod).rgb; float w = 1. + 1.6*dot(s, s)*.33; c += s*w; n += w; }
  o = vec4(mix(c/n, u_veil.rgb, u_veil.a) + grain(gl_FragCoord.xy)/255., 1.);
}`;

const GX = 40, GY = 52;

/** Ouvre la pièce sur un canvas. onPart(nom) à chaque image de décor arrivée. Renvoie null sans WebGL 2. */
export function openRoom(canvas, onPart) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const wall = program(gl, WV, WF), cloth = program(gl, GV, GF), soft = program(gl, SV, SF), blur = program(gl, BV, BF);
  let W = 1, H = 1, live = true;

  const buffer = (data, n, idx) => {
    const vao = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, n, gl.FLOAT, false, 0, 0);
    if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); }
    gl.bindVertexArray(null);
    return { vao, n: idx ? idx.length : data.length / n };
  };
  const quad = buffer([0, 0, 1, 0, 0, 1, 1, 1], 2);
  const grid = (() => {
    const p = [], t = [];
    for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) p.push(i / GX, j / GY);
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { const a = j * (GX + 1) + i, b = a + GX + 1; t.push(a, b, a + 1, a + 1, b, b + 1); }
    return buffer(p, 2, t);
  })();
  const half = ROOM.bay / 2, flat = (z) => buffer([-half, 0, z, half, 0, z, -half, -ROOM.front, z, -half, -ROOM.front, z, half, 0, z, half, -ROOM.front, z], 3);
  const floor = flat(0), roof = flat(ROOM.top);

  /** Un meuble : ses volumes, en triangles. */
  const solids = new Map();
  const solid = (kind) => {
    if (!solids.has(kind)) {
      const v = [], face = (a, b, c, d) => v.push(...a, ...b, ...c, ...c, ...b, ...d);
      for (const s of SHAPES[kind]) {
        if (s[0] === 'b') {
          const [, x0, x1, y0, y1, z0, z1] = s, l = Math.max(x0, -half), r = Math.min(x1, half);
          face([l, y0, z0], [r, y0, z0], [l, y0, z1], [r, y0, z1]);
          face([l, y0, z0], [l, y1, z0], [l, y0, z1], [l, y1, z1]); face([r, y0, z0], [r, y1, z0], [r, y0, z1], [r, y1, z1]);
          face([l, y0, z0], [r, y0, z0], [l, y1, z0], [r, y1, z0]); face([l, y0, z1], [r, y0, z1], [l, y1, z1], [r, y1, z1]);
        } else {
          const [, x, y, line] = s, N = 28;
          for (let i = 0; i < N; i++) for (let j = 0; j + 1 < line.length; j++) {
            const at = (a, [r, z]) => [x + r * Math.cos(a), y + r * Math.sin(a), z], a = (i / N) * 2 * Math.PI, b = ((i + 1) / N) * 2 * Math.PI;
            face(at(a, line[j]), at(b, line[j]), at(a, line[j + 1]), at(b, line[j + 1]));
          }
        }
      }
      solids.set(kind, buffer(v, 3));
    }
    return solids.get(kind);
  };

  const texture = (img, { mips, cut, only } = {}) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!cut);
    if (only) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, only[0], only[1], 0, gl.RED, gl.UNSIGNED_BYTE, img);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    return t;
  };

  /* le décor arrive image par image ; ce qui manque n'est pas dessiné */
  const parts = new Map();
  const read = async (name) => {
    const r = await fetch(new URL(`../../room/${name}.webp`, import.meta.url));
    if (!r.ok) throw new Error(name);
    return createImageBitmap(await r.blob());
  };
  const part = (name) => {
    let p = parts.get(name);
    if (!p) {
      parts.set(name, (p = { day: null, led: null }));
      Promise.all([read(name + '-day'), read(name + '-led')]).then(([a, b]) => {
        if (live) { p.day = texture(a); p.led = texture(b); p.born = performance.now(); onPart?.(name); }
        a.close?.(); b.close?.();
      }).catch(() => { p.lost = true; onPart?.(name); });
    }
    return p.day ? p : null;
  };

  /* deux images de travail : le reflet au sol, et la pièce entière à flouter */
  const target = () => ({ f: gl.createFramebuffer(), t: gl.createTexture(), z: gl.createRenderbuffer(), w: 0, h: 0 });
  const mirror = target(), whole = target();
  const aim = (g, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.f);
    if (g.w !== w || g.h !== h) {
      g.w = w; g.h = h;
      gl.bindTexture(gl.TEXTURE_2D, g.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, e, gl.CLAMP_TO_EDGE);
      gl.bindRenderbuffer(gl.RENDERBUFFER, g.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g.t, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, g.z);
    }
    gl.viewport(0, 0, w, h);
  };
  const finish = (g) => { gl.bindTexture(gl.TEXTURE_2D, g.t); gl.generateMipmap(gl.TEXTURE_2D); };
  const bind = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };

  const look = (u, v, flip) => { gl.uniform3f(u.u_cam, v.x, v.far, 0); gl.uniform3f(u.u_proj, (2 * v.s) / v.W, (2 * v.s) / v.H, ((ROOM.eye - v.up) * 2 * v.s) / v.H); gl.uniform1f(u.u_flip, flip ? 1 : 0); };

  /** Tout ce qui se tient debout : les meubles, puis leurs vêtements, du fond vers toi. */
  const stand = (scene, v, flip) => {
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthRange(0.5, 1);
    gl.useProgram(wall.p); look(wall.u, v, flip);
    gl.uniform1i(wall.u.u_day, 0); gl.uniform1i(wall.u.u_led, 1); gl.uniform1f(wall.u.u_kind, 0);
    for (const b of scene.bays) {
      const p = part(b.kind);
      if (!p) continue;
      bind(0, p.day); bind(1, p.led);
      gl.uniform1f(wall.u.u_x, b.x); gl.uniform2f(wall.u.u_light, b.light[0], b.light[1]);
      const m = solid(b.kind); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // les ombres : au fond du meuble, et à plat sous la pièce
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(cloth.p); look(cloth.u, v, flip); gl.uniform1i(cloth.u.u_img, 0); gl.uniform1i(cloth.u.u_deep, 1); gl.bindVertexArray(grid.vao);
    for (const g of scene.things) if (g.shade > 0.004) paint(g, 1);
    gl.useProgram(soft.p); look(soft.u, v, flip); gl.bindVertexArray(quad.vao);
    for (const g of scene.things) if (g.ground > 0.004) { gl.uniform3f(soft.u.u_at, g.x, g.y, g.floor); gl.uniform2f(soft.u.u_r, g.w * g.k * 0.56, g.flatY); gl.uniform1f(soft.u.u_a, g.ground); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.useProgram(cloth.p); gl.bindVertexArray(grid.vao); gl.enable(gl.DEPTH_TEST);
    // chacun dans sa tranche de profondeur : il se cache lui-même, jamais son voisin
    scene.things.forEach((g, i) => { const e = 0.5 - ((i + 1) * 0.5) / (scene.things.length + 1); gl.depthRange(e, e + 0.5 / (scene.things.length + 1)); paint(g, 0); });
    gl.depthRange(0, 1);
  };
  const paint = (g, shadow) => {
    const u = cloth.u;
    bind(0, g.tex.img); bind(1, g.tex.deep);
    gl.uniform3f(u.u_at, g.x, shadow ? ROOM.deep - 0.004 : g.y, g.z); gl.uniform4f(u.u_box, g.tex.w, g.tex.h, g.k, g.tex.eye); gl.uniform4f(u.u_how, g.tex.range, g.sway * (shadow ? 0.8 : 1), shadow ? 0 : g.lift, shadow);
    gl.uniform2f(u.u_row, g.row[0], g.row[1]); gl.uniform3f(u.u_open, g.open[0], g.open[1], g.fall); gl.uniform3fv(u.u_tint, g.tint); gl.uniform1f(u.u_a, shadow ? g.shade : g.alpha);
    gl.drawElements(gl.TRIANGLES, grid.n, gl.UNSIGNED_SHORT, 0);
  };

  const all = (scene, v, w, h) => {
    gl.clearColor(...scene.back, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(wall.p); look(wall.u, v, false); gl.uniform2f(wall.u.u_size, w, h);
    gl.uniform1i(wall.u.u_day, 0); gl.uniform1i(wall.u.u_led, 1); gl.uniform1i(wall.u.u_back, 2); bind(2, mirror.t);
    for (const [name, m, kind] of [['floor', floor, 1], ['roof', roof, 2]]) {
      const p = part(name);
      if (!p) continue;
      bind(0, p.day); bind(1, p.led); gl.uniform1f(wall.u.u_kind, kind); gl.bindVertexArray(m.vao);
      for (const b of scene.bays) { gl.uniform1f(wall.u.u_x, b.x); gl.uniform2f(wall.u.u_light, b.light[0], b.light[1]); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
    }
    stand(scene, v, false);
  };

  return {
    size(w, h, dpr) {
      W = Math.round(w * dpr); H = Math.round(h * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    },
    /** Pose l'image en relief d'un vêtement (voir profile3d.js). */
    load(img, s) {
      const t = { img: texture(img, { mips: true, cut: true }), deep: texture(s.deep, { only: [s.gx, s.gy] }), w: s.w + 2 * s.pad, h: s.h + 2 * s.pad, range: s.range, eye: s.eye };
      t.free = () => { gl.deleteTexture(t.img); gl.deleteTexture(t.deep); };
      return t;
    },
    ready: (names) => names.every((n) => { part(n); const p = parts.get(n); return p.day || p.lost; }),
    /** Dessine tout. view : { x, far, s, up, W, H } (points) ; scene : { bays, things, back } ; focus : 0 net … 1 flou, veil : le voile posé dessus. */
    draw(scene, v, focus = 0, veil = [1, 1, 1, 0]) {
      const mw = Math.max(2, W >> 2), mh = Math.max(2, H >> 2);
      bind(2, null); // on ne lit jamais l'image qu'on est en train de peindre
      aim(mirror, mw, mh); gl.clearColor(...scene.back, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      stand(scene, v, true); finish(mirror);
      if (focus > 0.01) {
        const w = W >> 1, h = H >> 1;
        aim(whole, w, h); all(scene, v, w, h); finish(whole);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
        gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.useProgram(blur.p); bind(0, whole.t); gl.uniform1i(blur.u.u_img, 0);
        gl.uniform2f(blur.u.u_px, (0.045 * focus * H) / W, 0.045 * focus); gl.uniform4f(blur.u.u_veil, veil[0], veil[1], veil[2], veil[3] * focus);
        gl.bindVertexArray(quad.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); all(scene, v, W, H); }
      gl.bindVertexArray(null);
    },
    end() { live = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
