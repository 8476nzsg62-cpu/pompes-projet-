// Le studio : dessine en WebGL 2 des pièces en vrai volume (core/volume.js), sans bibliothèque.
// Chaque pièce porte jusqu'à trois photos (devant, côté, dos). Selon l'angle, la matière passe de l'une à l'autre
// en fondu ; une lumière de studio fixe glisse dessus quand elle tourne ; le tissu suit le mouvement avec un temps de retard.
// De face, sans perspective, l'image est exactement la photo studio.
import { qMat, hoodOf } from '../core/volume.js';
import { clothOf, limbsOf, weave } from '../core/cloth.js';

const LIGHT = `
const vec3 L0 = vec3(-.5441,-.6134,.5441), L1 = vec3(.6519,-.6309,.4206), L2 = vec3(0.,-.3490,.9371), L3 = vec3(-.9656,-.2541,.0508);
float studio(vec3 n){
  vec3 v = vec3(0.,-1.,0.), r = 2.*max(dot(n,v), -1.)*n - v;
  float s = .34 + .20*max(dot(n,L0),0.), m = .50 + .42*max(dot(n,L0),0.) + .12*max(dot(n,L1),0.) + .10*max(n.z,0.);
  s += .55*(exp(-(1.-dot(r,L0))/.16) + .55*exp(-(1.-dot(r,L1))/.12) + .5*exp(-(1.-dot(r,L2))/.22) + .35*exp(-(1.-dot(r,L3))/.10));
  return mix(m, s, u_shine);
}`;

const V = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec2 a_mor;
layout(location=2) in vec2 a_uv;
layout(location=3) in vec2 a_us;
layout(location=4) in vec3 a_nor;
layout(location=5) in vec4 a_wei;  // devant, côté, dos, creux sous la manche
layout(location=6) in vec4 a_tag;  // nappe (0 devant, 1 dos, 2 intérieur du col, 5 doublure qui ferme le dedans, 6 capuche rabattue), couture de l'emmanchure, distance au bord du col, manche ou jambe
layout(location=7) in vec4 a_bent; // porté : la pente du tissu une fois tombé, et combien ce point passe derrière la couche du dessus (a_mor.x : combien il flotte)
layout(location=8) in vec3 a_from; // porté : où était ce point juste avant (une veste qui s'ouvre)
uniform float u_from, u_mix; uniform float u_bent; uniform mat3 u_rot; uniform vec2 u_mor, u_res, u_angle, u_hood; uniform vec3 u_at, u_lagR, u_lagT, u_hoodR, u_box; uniform float u_e, u_dist, u_shine, u_px, u_obj, u_sink, u_hole;
uniform vec3 u_joint[4]; uniform vec2 u_bend[4]; uniform float u_limbs; uniform vec3 u_nape; uniform vec2 u_drape; uniform float u_solid;   // charnières (haut gauche, haut droite, milieu gauche, milieu droite) et leurs angles
out vec2 v_uv, v_us; out float v_sheet, v_w, v_rm, v_rs, v_hol, v_cut, v_deep, v_y; out vec3 v_n, v_p;
${LIGHT}
// plie autour d'une charnière : d'avant en arrière, puis de côté
void fold(inout vec3 p, inout vec3 n, vec3 at, vec2 a){
  vec2 c = cos(a), s = sin(a); p -= at;
  p = vec3(p.x, c.x*p.y - s.x*p.z, s.x*p.y + c.x*p.z); n = vec3(n.x, c.x*n.y - s.x*n.z, s.x*n.y + c.x*n.z);
  p = vec3(c.y*p.x + s.y*p.z, p.y, c.y*p.z - s.y*p.x) + at; n = vec3(c.y*n.x + s.y*n.z, n.y, c.y*n.z - s.y*n.x);
}
void main(){
  float t = u_angle.x;                                  // 0 de face ou de dos, 1 de profil
  vec3 p = a_pos * u_e;
  if (u_mix < 1.) p = mix(a_from * u_from, p, u_mix);
  float up = smoothstep(.22, .62, t), sk = smoothstep(.25, .85, t);
  p.y += a_mor.x * u_mor.x * up;
  p.z += a_mor.y * u_mor.x * (u_obj > .5 ? u_angle.y : sk);            // chaussure : le col du fond dépasse toujours de celui de devant
  v_p = p;
  vec3 n0 = normalize(a_nor), n = u_bent > .5 ? normalize(a_bent.xyz) : n0;
  float limb = floor(a_tag.w*255. + .5);
  if (u_limbs > .5 && limb > .5) {
    int i = limb > 127.5 ? 1 : 0; float l = (limb - (i == 1 ? 129. : 1.)) / 126.;
    fold(p, n, u_joint[2 + i], u_bend[2 + i] * smoothstep(.34, .66, l));
    fold(p, n, u_joint[i], u_bend[i] * smoothstep(.0, .26, l));
  }
  if (a_tag.x*255. > 5.5) fold(p, n, u_nape, u_drape * a_wei.w);                        // la capuche rabattue bat autour de la nuque
  float low = u_box.x + .06*u_box.y - p.z; v_deep = min(low, u_box.y - low);          // profondeur sous l'ouverture la plus proche
  float d = clamp((u_box.x - p.z) / u_box.y, 0., 1.), f = d*sqrt(d);  // plus c'est bas, plus ça traîne
  float h = clamp((p.z - u_hood.x) * u_hood.y, 0., 1.); h *= h*(3. - 2.*h);            // la capuche, elle, tient au col et bouge par le haut
  if (u_bent > .5) p += vec3(-p.y, p.x, 0.)*u_lagR.z*a_mor.x + u_lagT*a_mor.x;        // porté : ce qui flotte suit le corps avec un temps de retard
  else p += (cross(p - vec3(0.,0.,u_box.x), u_lagR) + u_lagT) * f * u_box.z + (cross(p - vec3(0.,0.,u_hood.x), u_hoodR) + u_lagT) * h;
  vec3 w = u_rot*p, nw = u_rot*n;
  float s = studio(nw), sheet = floor(a_tag.x*255. + .5);
  vec3 cap = sheet == 1. || sheet == 4. || (sheet == 0. && u_obj < .5 && u_angle.y < 0.) ? vec3(-n0.x, -n0.y, n0.z) : n0;                 // la lumière qu'il y avait sur la photo
  vec3 side = n0.x < 0. ? vec3(-n0.y, n0.x, n0.z) : vec3(-n0.y, -n0.x, n0.z);
  v_rm = clamp(s / studio(cap), .45, 2.4); v_rs = clamp(s / studio(side), .45, 2.4);
  v_n = nw;
  float main_ = sheet == 1. ? max(a_wei.z, u_obj) : sheet == 0. && u_obj < .5 && u_angle.y < 0. ? max(a_wei.x, a_wei.z) : a_wei.x;   // au raccord, le devant et le dos pèsent pareil
  float a = pow((main_ + .02)*(1.-t) + 1e-4, 3.), b = pow(a_wei.y*pow(t,.8)*(1. - a_tag.y*(1.-smoothstep(.55,.95,t))), 3.);
  v_w = sheet == 2. ? 1. : a / (a + b + 1e-12);
  if (u_bent > .5 && sheet < 1.5 && limb < .5) v_w *= 1. - smoothstep(.72, .96, abs(n0.x));   // porté, le flanc prend la photo de côté sous tous les angles : le devant et le dos s'y rejoignent sans trace
  if (u_obj < .5) v_rm = mix(v_rm, min(v_rm, 1.06), smoothstep(.5, .9, abs(n0.x)) * t);  // sur le flanc, la photo est déjà claire : pas de halo
  if (sheet == 2. || sheet == 4.) v_rm = mix(1., .72, max(t, u_mor.y));
  if (sheet == 3.) v_rm = 1.;
  if (sheet == 5.) { v_w = a_wei.x; v_rm = .72 + .42*studio(nw); }                      // la doublure qui ferme le dedans : son ombre est dans le modèle
  if (sheet == 6.) v_w = 1.;
  if (u_solid > .5) v_w = a_wei.x;                                                      // un vrai modèle : la lumière qui arrive au fond des creux
  float leve = u_limbs > .5 ? smoothstep(.03, .24, length(a_pos.x < 0. ? u_bend[0] : u_bend[1])) : 0.;   // le bras s'écarte : son ombre aussi
  v_hol = 1. - (.40 + .42*u_shine) * a_wei.w * smoothstep(.12, .5, t) * (1. - .7*leve);
  v_sheet = sheet; v_cut = a_tag.z - .50196;
  v_us = a_us*1.5 - .25;
  v_uv = u_obj > .5 ? mix(a_uv, v_us, max(smoothstep(.03, .25, t), u_mor.y)) : a_uv;
  v_y = w.y;
  float under = u_sink * (u_bent > .5 ? max(a_bent.w, 0.) : limb > .5 ? mix(1., .25, (limb - (limb > 127.5 ? 129. : 1.)) / 126.) : 1.) + (sheet == 2. || sheet == 5. ? u_hole : sheet == 6. && u_bent > .5 ? .2 * smoothstep(.05, .45, -n.y) * smoothstep(.2, .7, (u_rot * vec3(0., 1., 0.)).y) : 0.);   // une main passe devant la veste, une manche du dessous reste dans celle du dessus
  float wc = 1. + (w.y + u_at.z) / u_dist;
  gl_Position = vec4((w.x*u_px + u_at.x*wc)*2./u_res.x, (w.z*u_px - u_at.y*wc)*2./u_res.y, clamp((w.y + u_at.z + under)/4., -1., 1.)*wc, wc);
}`;

const F = `#version 300 es
precision highp float;
in vec2 v_uv, v_us; in float v_sheet, v_w, v_rm, v_rs, v_hol, v_cut, v_deep, v_y; in vec3 v_n, v_p;
uniform sampler2D u_front, u_side, u_back; uniform vec3 u_lining; uniform float u_soft, u_alpha, u_worn, u_solid, u_bump, u_inside, u_clear, u_obj, u_photo, u_first; uniform vec4 u_air; uniform vec2 u_angle, u_mor;
uniform sampler2D u_weave; uniform vec4 u_cloth; uniform float u_far; uniform float u_shine; uniform mat3 u_rot;   // le grain : relief, nuance, duvet, carreaux par mètre
out vec4 o;
${LIGHT}
vec3 lin(vec3 c){ return c*c*(c*.305306011 + .682171111) + c*.012522878; }
vec3 srgb(vec3 c){ return max(1.055*pow(max(c, 0.), vec3(.416666667)) - .055, 0.); }
// Métal, verre, cuir d'un vrai modèle. u_side donne la matière (rouge : métal, vert : brillance, bleu : lumière propre), u_back le relief fin.
// Le studio se reflète pour de vrai : grande boîte à lumière à gauche, bande à droite, plafonnier, sol clair, et des drapeaux noirs entre les deux.
float panel(vec3 r, vec3 c, vec3 a, vec2 size, float soft){
  float d = dot(r, c); if (d < .05) return 0.;
  vec3 b = cross(c, a); vec2 p = abs(vec2(dot(r, a), dot(r, b)) / d);
  vec2 q = 1. - smoothstep(size - soft, size + soft, p);
  return q.x*q.y;
}
vec3 room(vec3 r, float rough){
  float s = mix(.05, .75, rough);
  float up = smoothstep(-.75 - s, .85 + s, r.z);
  vec3 c = mix(vec3(.50,.49,.48), vec3(.20,.205,.215), smoothstep(-.35 - s, .15 + s, r.z)) + .16*up;    // sol clair, murs gris
  c *= mix(1., .38, (1. - smoothstep(.02, .16 + s, abs(r.z + .06))) * (1. - rough*.7));                 // la ligne sombre de l'horizon : c'est elle qui dessine le métal
  c += vec3(1.75,1.74,1.72) * panel(r, normalize(vec3(-.62,-.58,.53)), normalize(vec3(.68,-.73,0.)), vec2(.42,.62), s*.55);
  c += vec3(1.15,1.18,1.24) * panel(r, normalize(vec3(.86,-.42,.28)), normalize(vec3(.44,.90,0.)), vec2(.13,.95), s*.5);
  c += vec3(1.05) * panel(r, vec3(0.,0.,1.), vec3(1.,0.,0.), vec2(.75,.40), s*.7);
  c += vec3(.55,.56,.60) * panel(r, normalize(vec3(.25,.95,.2)), normalize(vec3(.95,-.25,0.)), vec2(.7,.5), s*.7);
  return c;
}
vec3 relief(vec3 n){
  if (u_bump < .5) return n;
  vec3 t = texture(u_back, v_uv).xyz*2. - 1.;
  vec3 m = n * u_rot, a = dFdx(v_p), b = dFdy(v_p); vec2 p = dFdx(v_uv), q = dFdy(v_uv);
  if (dot(p, p) + dot(q, q) < 1e-11) return n;                                                          // matière unie : rien à lire
  vec3 k = cross(b, m), l = cross(m, a), T = k*p.x + l*q.x, B = k*p.y + l*q.y;
  float e = max(dot(T,T), dot(B,B)); if (e <= 0.) return n;
  e = inversesqrt(e);
  return normalize(u_rot * (T*e*t.x + B*e*t.y + m*max(t.z, .2)));
}
vec3 solid(vec3 albedo, vec3 mat, vec3 n, float ao){
  vec3 v = vec3(0.,-1.,0.); if (dot(n, v) < 0.) n = -n;
  n = relief(n); float nv = max(dot(n, v), .02), rough = 1. - mat.g;
  vec3 r = reflect(-v, n), e = room(r, rough*rough);
  float d = .36 + .50*max(dot(n, vec3(-.5441,-.6134,.5441)), 0.) + .24*max(dot(n, vec3(.6519,-.6309,.4206)), 0.) + .20*(n.z*.5 + .5);
  float fr = (1. - nv)*(1. - nv); fr = fr*fr*(1. - nv);
  float sao = clamp(pow(nv + ao, exp2(-8.*rough - 1.)) - 1. + ao, 0., 1.);                              // dans les creux, rien ne se reflète
  vec3 cuir = albedo*d*ao + (.04*(1. - .7*smoothstep(.72, .98, -r.y)) + (.30 + .66*mat.g)*fr*mat.g)*e*mat.g*sao, metal = (albedo + (1. - albedo)*fr) * e * mix(sao, 1., .12);
  return mix(cuir, metal, mat.r) + albedo*mat.b*1.6;
}
void main(){
  vec4 f = texture(u_front, v_uv);
  float cut = clamp(v_cut / max(fwidth(v_cut), 1e-5) + .5, 0., 1.);   // le col, découpé au pixel près
  if (u_photo > .5) { cut = clamp((f.a - .5) / max(fwidth(f.a), 1e-3) + .5, 0., 1.); f.rgb /= max(f.a, .02); }   // pièce gonflée : sa photo la découpe
  if (v_sheet > 1.5 && v_sheet < 2.5) cut = 1.;
  if (u_soft > 0.) cut = smoothstep(0., u_soft, v_cut);               // une ombre portée : des bords qui se perdent
  if (cut < u_first) discard;
  vec3 c;
  if (u_solid > .5) c = solid(lin(f.rgb), texture(u_side, v_uv).rgb, normalize(v_n), v_w);
  else if (u_obj > .5) {
    if (v_sheet > 2.5 && v_sheet < 3.5) { cut = smoothstep(.35, .65, texture(u_back, v_uv).r); if (cut < u_first) discard; }   // lacets
    if (v_sheet > .5 && v_sheet < 1.5) f = texture(u_side, v_uv);
    c = lin(f.rgb) * (gl_FrontFacing || v_sheet > 2.5 ? v_rm : .55);
  }
  else {
    vec3 s = lin(texture(u_side, v_us).rgb) * v_rs; float flank = u_worn > .1 ? smoothstep(.55, .9, abs((normalize(v_n)*u_rot).x)) : 0.;
    if (u_worn > .1) {   // sur le mannequin, le bras laisse voir ce qu'il cachait sur la photo de côté : à la place de la tache noire, la couleur du tissu (la même devant et derrière, à la couture)
      vec3 t = mix(mix(lin(f.rgb), lin(texture(u_front, v_uv, 4.).rgb), .6), lin(textureLod(u_front, vec2(.17, .55), 6.).rgb), flank) * v_rs; float q = dot(s, vec3(.3, .6, .1)) / max(dot(t, vec3(.3, .6, .1)), .002);
      s = mix(t * .94, s, smoothstep(.45, .8, q));
    }
    // dedans : plus on est loin d'une ouverture, moins la lumière entre
    float seen = max(smoothstep(-.35, .1, u_angle.y), u_mor.y);                         // de dos et à plat, l'ourlet ne laisse voir aucun fond
    float hole = mix(1., mix(u_inside > .5 ? .52 : .22, 1., exp(-v_deep*v_deep/.0144)), seen);
    vec3 deep = (u_inside > .5 ? lin(texture(u_side, v_us).rgb) * u_clear * vec3(1., .985, .95) : u_lining * (.55 + .5*v_rs)) * hole;
    if (u_worn > .1) deep = u_worn > 1.1 && u_inside < .5 ? u_lining * (.7 + .4*v_rs) : s * min(u_worn, .85);                                                    // portée, une pièce ne montre son dedans que par un jour entre deux coutures : un pli dans l'ombre
    if (v_sheet > 5.5) {   // la capuche rabattue : un vrai volume, éclairé pour lui-même
      vec3 n = normalize(v_n); float e = 1. - abs(n.y);
      vec3 a = texture(u_weave, v_p.xz*u_cloth.w).rgb*2. - 1., b = texture(u_weave, v_p.yz*u_cloth.w).rgb*2. - 1.;
      float side = smoothstep(.45, .8, abs((n*u_rot).x));
      n = normalize(n + u_rot * mix(vec3(a.r, 0., a.g), vec3(0., b.r, b.g), side) * u_cloth.x * .35);
      c = lin(f.rgb) * clamp(pow(studio(gl_FrontFacing ? n : -n) / studio(vec3(0.,-1.,0.)), 1. + .5*u_shine), .2, 4.) * (gl_FrontFacing ? 1. + u_cloth.z*e*e*e : .62);
    }
    else if (v_sheet > 4.5) c = mix(u_inside > .5 ? lin(f.rgb) : u_lining*1.6, lin(f.rgb), smoothstep(.55, .85, v_w)) * v_w * v_rm;
    else if (!gl_FrontFacing) c = deep;
    else {
      bool behind = v_sheet > .5 && v_sheet < 1.5 || (v_sheet < .5 && u_angle.y < 0.);   // vu de dos, le bord du devant prend la photo du dos
      vec3 m = lin(behind ? texture(u_back, vec2(1. - fract(v_uv.x*2.), v_uv.y)).rgb : f.rgb) * v_rm;
      c = mix(s, m, v_w) * v_hol;
      if (u_cloth.w > 0.) {   // le grain de l'étoffe, éclairé comme le reste
        vec3 a = texture(u_weave, v_p.xz*u_cloth.w).rgb*2. - 1., b = texture(u_weave, v_p.yz*u_cloth.w).rgb*2. - 1.;
        vec3 d = u_rot * mix(vec3(0., b.r, b.g), vec3(a.r, 0., a.g), v_w);
        c *= max(.2, 1. + u_cloth.x*dot(d, vec3(-.44,-.25,.62)) + u_cloth.y*mix(b.b, a.b, v_w));
        float e = 1. - abs(normalize(v_n).y);
        c *= 1. + u_cloth.z * e*e*e * (1. + .5*v_n.z);
      }
      if (v_sheet > 1.5 && v_sheet < 2.5) {   // le fond du col : de côté, la même ombre que le reste du dedans, pour que les deux se rejoignent sans trace
        float t = smoothstep(.04, .3, max(u_angle.x, u_mor.y));
        c = lin(f.rgb) * mix(1., (u_inside > .5 ? u_clear : .72) * hole, t);
        c = mix(c, deep, (1. - smoothstep(.0, .2, v_cut)) * t);
      }
    }
  }
  o = vec4(mix(srgb(min(c, vec3(1.))), u_air.rgb, u_air.a), 1.) * (u_alpha * cut);
  if (u_far > 0.) o = vec4(vec3(clamp(v_y/u_far*.5 + .5, 0., 1.)), 1.);
}`;

const SV = `#version 300 es
layout(location=0) in vec2 a_p; uniform vec4 u_r; uniform vec2 u_res; out vec2 v;
void main(){ v = a_p*2. - 1.; vec2 q = u_r.xy + v*u_r.zw; gl_Position = vec4(q.x*2./u_res.x, -q.y*2./u_res.y, 0., 1.); }`;
const SF = `#version 300 es
precision highp float; in vec2 v; uniform float u_a; out vec4 o;
void main(){ float r = dot(v, v); o = vec4(0., 0., 0., u_a * pow(max(0., 1. - r), 2.2)); }`;

export function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

/** Ouvre le studio sur un canvas. Renvoie null sans WebGL 2. */
export function openStage(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const body = program(gl, V, F), soft = program(gl, SV, SF);
  const quad = gl.createVertexArray(), qb = gl.createBuffer();
  gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const top = Math.min(4, aniso ? gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1);
  let W = 1, H = 1, k = 1;
  // le grain de chaque étoffe : un carreau qui se répète, dessiné une seule fois
  const grains = new Map();
  const grain = (kind) => {
    if (!clothOf(kind)) return null;
    if (!grains.has(kind)) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, weave(kind, 512));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (top > 1) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, top);
      grains.set(kind, t);
    }
    return grains.get(kind);
  };

  const texture = (img, cutout) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!cutout);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    if (top > 1) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, top);
    return t;
  };

  return {
    gl,
    /** Taille en points et densité de pixels. */
    size(w, h, dpr) {
      W = w; H = h; k = dpr;
      const x = Math.round(w * dpr), y = Math.round(h * dpr);
      if (canvas.width !== x || canvas.height !== y) { canvas.width = x; canvas.height = y; }
    },
    /** Pose un modèle et ses images (déjà décodées) sur la carte graphique. kept : les images d'une pièce déjà posée (son .tex), à reprendre telles quelles. from : le même modèle dans sa pose d'avant ({ pos, E, idx }), pour passer de l'une à l'autre. */
    load(m, images, kept, from) {
      const vao = gl.createVertexArray(), bufs = [];
      gl.bindVertexArray(vao);
      const put = (loc, data, n, type, stride) => {
        const b = gl.createBuffer(); bufs.push(b);
        gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, true, stride, 0);
      };
      put(0, m.pos, 3, gl.SHORT, 6); put(1, m.mor, 2, gl.SHORT, 4);
      put(2, m.uv, 2, gl.UNSIGNED_SHORT, 4); put(3, m.us, 2, gl.UNSIGNED_SHORT, 4);
      put(4, m.nor, 3, gl.BYTE, 4); if (m.bent) put(7, m.bent, 4, gl.BYTE, 4); put(5, m.wei, 4, gl.UNSIGNED_BYTE, 4); put(6, m.tag, 4, gl.UNSIGNED_BYTE, 4);
      const faces = (idx) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); return b; };
      const moves = from && from.pos.length === m.pos.length;
      if (moves) put(8, from.pos, 3, gl.SHORT, 6);
      const more = moves && from.idx.length > m.idx.length ? faces(from.idx) : null, ib = faces(m.idx); // ce qui va disparaître reste là tant que ça bouge
      gl.bindVertexArray(null);
      const tex = kept || images.map((img) => texture(img, m.photo)), { E, Em, lo, hi } = m, f = clothOf(m.tissu), limbs = limbsOf(m);
      return {
        vao, bufs, tex, bent: !!m.bent, from: moves ? from.E : 0, ib, more, nMore: more ? from.idx.length : 0, n: m.nf * 3, E, Em, lo, hi, shine: m.brille, inside: m.envers, clear: m.clarte > 0.99 ? 0.6 : m.clarte, lining: m.doublure, obj: m.genre === 'chaussure' || m.genre === 'objet' || m.photo, photo: !!m.photo, solid: !!m.plein, bump: !!m.plein && tex.length > 2, supple: { haut: 1, bas: 0.8 }[m.genre] || 0, hood: hoodOf(m),
        weave: grain(m.tissu), cloth: f ? [f.relief, f.nuance, f.duvet, 1 / f.tile] : [0, 0, 0, 0], limbs,
        joints: limbs && new Float32Array([0, 1].flatMap((j) => limbs.at.flatMap((l) => l[j]))),
        /** Rend la mémoire ; keep : garder ses images, pour les reprendre plus tard. */
        free(keep = false) { gl.deleteVertexArray(vao); bufs.forEach((b) => gl.deleteBuffer(b)); if (!keep) tex.forEach((t) => gl.deleteTexture(t)); },
      };
    },
    begin() {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    /** Efface des images gardées par free(true). */
    drop(tex) { tex.forEach((t) => gl.deleteTexture(t)); },
    /** Ce qui suit passe devant tout ce qui est déjà dessiné. */
    over() { gl.clear(gl.DEPTH_BUFFER_BIT); },
    /** Une ombre douce : centre et demi-axes en points, depuis le milieu de l'écran. */
    shadow(x, y, rx, ry, a) {
      if (a < 0.004) return;
      gl.disable(gl.DEPTH_TEST); gl.useProgram(soft.p);
      gl.uniform4f(soft.u.u_r, x, y, rx, ry); gl.uniform2f(soft.u.u_res, W, H); gl.uniform1f(soft.u.u_a, a);
      gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    /**
     * Dessine une pièce. x, y : sa place depuis le milieu de l'écran (points) ; px : points par mètre ; q : son orientation ;
     * back : recul en mètres ; far : distance de l'œil (grande : aucune perspective) ; lagR, lagT : retard du tissu ; hoodR : celui de la capuche ;
     * bend, drape : les angles des manches ou des jambes, et de la capuche rabattue (core/cloth.js, swing) ;
     * sink : à combien de mètres derrière les autres pièces la compter (une couche du dessous ne perce jamais celle du dessus) ;
     * mix : de 0 (sa pose d'avant) à 1 ; fold : la clarté de son dedans, portée (au-dessus de 1 : sa doublure) ;
     * hole : de combien reculer son dedans, pour que ce qu'elle contient — un pull, un cou, une cheville — passe toujours devant ;
     * deep : au lieu des couleurs, la profondeur, de −deep (noir : près) à +deep mètres (blanc : loin) ;
     * air : [r, v, b, part] la couleur du fond, qui voile une pièce plus lointaine.
     */
    draw(g, { x = 0, y = 0, px, q, back = 0, far = 2.6, alpha = 1, air, sink = 0, hole = 0, fold = 0.5, shade = 0, mix = 1, deep = 0, lagR, lagT, hoodR = lagR, bend, drape }) {
      if (shade) { alpha = shade * mix; air = [0.03, 0.03, 0.05, 1]; }
      const { u, p } = body, m = qMat(q);
      gl.useProgram(p); gl.enable(gl.DEPTH_TEST);
      // l'œil, vu depuis la pièce : 0 de face ou de dos, 1 de profil (entre les deux quand on la regarde du dessus)
      const ex = -m[1], ey = -m[4], flat = Math.hypot(ex, ey), s = Math.min(1, Math.max(0, flat / 0.35)), ang = Math.atan2(Math.abs(ex), Math.abs(ey)) / (Math.PI / 2);
      gl.uniformMatrix3fv(u.u_rot, false, m);
      gl.uniform2f(u.u_angle, 0.5 + (ang - 0.5) * s * s * (3 - 2 * s), m[4]);
      const up = Math.min(1, Math.max(0, (Math.abs(m[7]) - 0.12) / 0.4));
      gl.uniform2f(u.u_mor, g.Em, up * up * (3 - 2 * up)); gl.uniform2f(u.u_res, W, H); gl.uniform3f(u.u_at, x, y, back);
      gl.uniform3fv(u.u_lagR, lagR || [0, 0, 0]); gl.uniform3fv(u.u_lagT, lagT || [0, 0, 0]);
      gl.uniform2fv(u.u_hood, g.hood || [0, 0]); gl.uniform3fv(u.u_hoodR, (g.hood && hoodR) || [0, 0, 0]);
      gl.uniform3f(u.u_box, g.hi[2] - (g.hi[2] - g.lo[2]) * 0.06, g.hi[2] - g.lo[2], g.supple);
      gl.uniform1f(u.u_bent, g.bent ? 1 : 0); gl.uniform1f(u.u_e, g.E); gl.uniform1f(u.u_dist, far); gl.uniform1f(u.u_shine, g.shine); gl.uniform1f(u.u_px, px); gl.uniform1f(u.u_obj, g.obj ? 1 : 0); gl.uniform1f(u.u_solid, g.solid ? 1 : 0); gl.uniform1f(u.u_bump, g.bump ? 1 : 0);
      gl.uniform3fv(u.u_lining, g.lining); gl.uniform1f(u.u_inside, g.inside); gl.uniform1f(u.u_clear, g.clear);
      gl.uniform1f(u.u_photo, g.photo ? 1 : 0); gl.uniform4fv(u.u_air, air || [0, 0, 0, 0]); gl.uniform1f(u.u_alpha, alpha); gl.uniform1f(u.u_soft, shade ? 0.24 : 0); gl.uniform1f(u.u_first, 0.02); gl.uniform1f(u.u_far, deep); gl.uniform1f(u.u_worn, hole > 0 ? fold : 0);
      for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, g.tex[i] || g.tex[0]); }
      gl.uniform1i(u.u_front, 0); gl.uniform1i(u.u_side, 1); gl.uniform1i(u.u_back, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, g.weave || g.tex[0]); gl.uniform1i(u.u_weave, 3); gl.uniform4fv(u.u_cloth, g.cloth);
      gl.uniform1f(u.u_limbs, g.limbs && bend ? 1 : 0);
      if (g.limbs && bend) { gl.uniform3fv(u['u_joint[0]'], g.joints); gl.uniform2fv(u['u_bend[0]'], bend); }
      gl.uniform3fv(u.u_nape, g.limbs?.nape || [0, 0, 0]); gl.uniform2fv(u.u_drape, (bend && drape) || [0, 0]);
      const going = g.from > 0 && mix < 1, count = going && g.more ? g.nMore : g.n;
      gl.uniform1f(u.u_from, g.from || 0); gl.uniform1f(u.u_mix, going ? mix : 1);
      gl.bindVertexArray(g.vao);
      if (g.more) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, going ? g.more : g.ib);
      gl.depthFunc(gl.LESS);
      // le dedans d'abord, reculé de quelques millimètres : il ne perce jamais l'étoffe
      const paint = () => {
        gl.uniform1f(u.u_sink, sink); gl.uniform1f(u.u_hole, 0);
        if (g.obj || g.photo) return gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        gl.uniform1f(u.u_sink, sink + hole);
        gl.enable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.cullFace(gl.FRONT); gl.polygonOffset(1, 8000);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK); gl.disable(gl.POLYGON_OFFSET_FILL); gl.uniform1f(u.u_sink, sink); gl.uniform1f(u.u_hole, hole);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.CULL_FACE);
      };
      if (shade) gl.depthMask(false); // une ombre ne cache rien
      else if (alpha < 0.996) { // à demi transparente : on ne voit pas l'intérieur au travers
        gl.colorMask(false, false, false, false); gl.uniform1f(u.u_first, 0.5); paint(); gl.uniform1f(u.u_first, 0.02);
        gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL);
      }
      paint(); gl.depthMask(true);
      gl.bindVertexArray(null);
    },
    lost: () => gl.isContextLost(),
    end() { grains.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
