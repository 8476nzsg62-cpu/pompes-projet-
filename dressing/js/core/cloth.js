// L'étoffe : son grain (maille, sergé, nylon…) et la façon dont les manches et les jambes pendent et se balancent.
// Module pur (sans DOM), testé par tests/run.mjs. Dessin : ui/stage-gl.js.
import { clamp, smooth, spring } from './closet.js';
import { qBack } from './volume.js';

const TAU = Math.PI * 2;

/* ---------- Le grain ---------- */

/** Un bruit doux qui se répète sans raccord : n cases par côté. */
function noise(n, seed) {
  let s = seed >>> 0;
  const g = Float32Array.from({ length: n * n }, () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
  return (u, v) => {
    const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n, i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j), I = (i + 1) % n, J = (j + 1) % n;
    const p = g[(j % n) * n + (i % n)], q = g[(j % n) * n + I], r = g[J * n + (i % n)], t = g[J * n + I];
    return p + (q - p) * a + (r - p + (p - q - r + t) * a) * b;
  };
}
const part = (x) => x - Math.floor(x);
/** Une maille à l'endroit : des V empilés, en colonnes. */
const stitch = (a, b) => { const x = Math.abs(part(a) - 0.5) * 2, y = part(b + x * 0.55); return Math.sin(Math.PI * y) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, x * 0.92 + 0.06))); };
/** Un sergé : des côtes en biais, coupées de temps en temps. */
const twill = (a, b, cut) => { const y = part(a + b); return Math.sin(Math.PI * y) * (0.72 + 0.28 * Math.sin(TAU * (a - b * 0.5))) * (1 - 0.5 * cut); };

// tile : côté du carreau, en mètres ; relief, nuance : force du grain et des écarts de teinte ; duvet : la lumière accrochée par les fibres, sur les bords
const CLOTH = {
  jersey: { tile: 0.064, relief: 0.8, nuance: 0.05, duvet: 0.1, h: (u, v, n) => stitch(u * 32, v * 40) * 0.8 + n(1, u, v) * 0.25, c: (u, v, n) => n(0, u, v) },
  molleton: { tile: 0.064, relief: 1.0, nuance: 0.07, duvet: 0.2, h: (u, v, n) => stitch(u * 26, v * 32) * 0.8 + n(1, u, v) * 0.6, c: (u, v, n) => n(0, u, v) * 0.6 + n(1, u, v) * 0.4 },
  maille: { tile: 0.072, relief: 1.3, nuance: 0.08, duvet: 0.26, h: (u, v, n) => stitch(u * 16, v * 20) + n(1, u, v) * 0.4, c: (u, v, n, h) => n(0, u, v) * 0.4 + h * 0.6 },
  cotes: { tile: 0.072, relief: 1.0, nuance: 0.06, duvet: 0.26, h: (u, v, n) => stitch(u * 24, v * 30) * 0.8 + n(1, u, v) * 0.5, c: (u, v, n) => n(0, u, v) },
  pique: { tile: 0.06, relief: 1.1, nuance: 0.05, duvet: 0.08, h: (u, v) => { const r = Math.floor(v * 24), x = part(u * 24 + (r % 2) * 0.5) - 0.5, y = part(v * 24) - 0.5; return Math.min(1, Math.hypot(x, y) * 2.1) ** 1.6; }, c: (u, v, n, h) => 0.5 + (h - 0.6) * 0.5 },
  oxford: { tile: 0.056, relief: 0.85, nuance: 0.11, duvet: 0.04, h: (u, v, n) => { const a = Math.floor(u * 34), b = Math.floor(v * 34), o = (a + b) % 2, x = part(u * 34), y = part(v * 34); return Math.sin(Math.PI * (o ? x : y)) * 0.9 + n(1, u, v) * 0.15; }, c: (u, v, n) => ((Math.floor(u * 34) + Math.floor(v * 34)) % 2 ? 0.72 : 0.28) + (n(0, u, v) - 0.5) * 0.5 },
  popeline: { tile: 0.05, relief: 0.4, nuance: 0.035, duvet: 0.03, h: (u, v, n) => Math.sin(TAU * u * 48) * 0.3 + Math.sin(TAU * v * 48) * 0.3 + n(2, u * 1, v) * 0.7, c: (u, v, n) => n(2, u, v) },
  denim: { tile: 0.064, relief: 1.25, nuance: 0.2, duvet: 0.05, h: (u, v, n) => twill(u * 34, v * 22, n(1, u, v)), c: (u, v, n, h) => h * 0.45 + n(1, u, v) * 0.35 + n(2, u, v) * 0.2 },
  serge: { tile: 0.056, relief: 0.85, nuance: 0.07, duvet: 0.06, h: (u, v, n) => twill(u * 36, v * 24, n(1, u, v) * 0.5), c: (u, v, n, h) => h * 0.5 + n(1, u, v) * 0.5 },
  nylon: { tile: 0.05, relief: 0.4, nuance: 0.02, duvet: 0, h: (u, v, n) => Math.sin(TAU * u * 44) * 0.22 + Math.sin(TAU * v * 44) * 0.22 + n(0, u, v) * 0.9, c: () => 0.5 },
  laine: { tile: 0.08, relief: 1.15, nuance: 0.09, duvet: 0.34, h: (u, v, n) => n(1, u, v) * 0.8 + n(2, u, v) * 0.8, c: (u, v, n) => n(1, u, v) * 0.6 + n(2, v, u) * 0.4 },
  cuir: { tile: 0.06, relief: 0.8, nuance: 0.03, duvet: 0, h: (u, v, n) => { const a = n(0, u, v), b = n(1, u, v); return Math.min(1, Math.abs(a - 0.5) * 5) * 0.6 + Math.min(1, Math.abs(b - 0.5) * 4.5) * 0.4; }, c: (u, v, n, h) => h },
};
export const clothOf = (kind) => CLOTH[kind] || null;

/** Le carreau d'une étoffe, S × S pixels : pente du relief (rouge, vert), écart de teinte (bleu). Il se répète sans raccord. */
export function weave(kind, S = 512) {
  const f = CLOTH[kind];
  if (!f) return null;
  const ns = [noise(40, 7), noise(110, 21), noise(190, 35)], n = (k, u, v) => ns[k](u, v);
  const h = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) h[i] = f.h(x / S, y / S, n);
  let sum = 0;
  const tone = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) sum += tone[i] = f.c(x / S, y / S, n, h[i]);
  const mid = sum / (S * S), at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    out[i * 4] = clamp(0.5 - (at(x + 1, y) - at(x - 1, y)) * 0.9) * 255;
    out[i * 4 + 1] = clamp(0.5 - (at(x, y + 1) - at(x, y - 1)) * 0.9) * 255;
    out[i * 4 + 2] = clamp(0.5 + (tone[i] - mid)) * 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/* ---------- Les manches et les jambes ---------- */

// Chaque membre a deux charnières : en haut (épaule, hanche) et au milieu (coude, genou). Deux angles pour chacune :
// d'avant en arrière, et de côté (positif : vers l'extérieur). Limites : [avant-arrière, vers l'extérieur, vers le corps].
const LIMIT = { haut: [[0.27, 0.26, 0.03], [0.26, 0.2, 0.12]], court: [[0.1, 0.14, 0.02], [0, 0, 0]], bas: [[0.2, 0.09, 0.012], [0.26, 0.07, 0.03]] };

/** Les membres d'un modèle, au repos. Null s'il n'en a pas. */
export function limbsOf({ membres, genre, court, rabat }) {
  if (!membres) return null;
  return { nape: rabat || null, h: [0, 0], hv: [0, 0], drape: new Float32Array(2), rule: LIMIT[court ? 'court' : genre] || LIMIT.haut, at: membres, a: [0, 0, 0, 0, 0, 0, 0, 0], v: [0, 0, 0, 0, 0, 0, 0, 0], out: new Float32Array(8) };
}

/**
 * Fait vivre les membres pendant dt secondes. q : orientation de la pièce ; w : sa vitesse de rotation à l'écran (rad/s) ;
 * air : un souffle, de 0 à 1 ; clock : l'heure de la scène. Renvoie l'agitation restante (0 : tout est posé).
 * Range dans L.out les angles : [haut gauche a, b, haut droite a, b, bas gauche a, b, bas droite a, b].
 */
export function swing(L, q, w, dt, air = 0, clock = 0) {
  const g = qBack(q, [0, 0, -1]), t = qBack(q, w), down = Math.max(0.25, -g[2]);
  const fall = Math.atan2(g[1], down), tilt = Math.atan2(-g[0], down);
  let stir = 0;
  for (let side = 0; side < 2; side++) {
    const s = side ? -1 : 1, [p] = L.at[side]; // s : +1 à gauche de l'écran, où « vers l'extérieur » est vers la gauche
    // l'air retient le tissu : il part à l'opposé du mouvement ; la rotation l'écarte du corps
    const vx = t[1] * p[2] - t[2] * p[1], vy = t[2] * p[0] - t[0] * p[2], open = Math.min(0.1, 0.006 * t[2] * t[2]);
    for (let j = 0; j < 2; j++) {
      const [fb, outside, inside] = L.rule[j], k = j * 4 + side * 2, up = j ? 0.45 : 0.8;
      const breath = air * (j ? 0.03 : 0.022) * Math.sin(clock * (1.1 + side * 0.13) + side * 1.9 - j * 0.7);
      const a = clamp(fall * up - vy * 0.2 + breath, -fb, fb) - (j ? L.v[side * 2] * 0.05 : 0);
      const b = clamp(tilt * s * up + (vx * s) * 0.22 + open + breath * 0.5 * (outside > 0.1 ? 1 : 0), -inside, outside) - (j ? L.v[side * 2 + 1] * 0.03 : 0);
      [L.a[k], L.v[k]] = spring(L.a[k], L.v[k], a, dt, j ? 58 : 84, j ? 5 : 6.6);
      [L.a[k + 1], L.v[k + 1]] = spring(L.a[k + 1], L.v[k + 1], b, dt, j ? 58 : 84, j ? 6 : 8);
      stir = Math.max(stir, Math.abs(L.v[k]), Math.abs(L.v[k + 1]), Math.abs(L.a[k] - a), Math.abs(L.a[k + 1] - b));
      L.out[k] = clamp(L.a[k], -fb * 1.25, fb * 1.25);
      L.out[k + 1] = clamp(L.a[k + 1], -inside, outside * 1.2) * s;
    }
  }
  // la capuche rabattue pend dans le dos, sous la nuque : le dos l'arrête d'un côté, elle s'ouvre librement de l'autre
  if (L.nape) {
    const [x, y, z] = L.nape, r = [0, 0.07, -0.09]; // son poids, depuis la nuque
    const vx = t[1] * (z + r[2]) - t[2] * (y + r[1]), vy = t[2] * x - t[0] * (z + r[2]);
    const breath = air * 0.03 * Math.sin(clock * 0.9 + 1.2);
    const a = clamp(Math.atan2(g[1], down) * 0.9 - vy * 0.45 + 0.012 * t[2] * t[2] + breath, -0.05, 1.15), b = clamp(tilt * 0.45 + vx * 0.3, -0.35, 0.35);
    [L.h[0], L.hv[0]] = spring(L.h[0], L.hv[0], a, dt, 46, 4.6);
    [L.h[1], L.hv[1]] = spring(L.h[1], L.hv[1], b, dt, 52, 5.2);
    if (L.h[0] < -0.06) { L.h[0] = -0.06; L.hv[0] = Math.abs(L.hv[0]) * 0.25; } // elle retombe sur le dos, sans le traverser
    stir = Math.max(stir, Math.abs(L.hv[0]), Math.abs(L.hv[1]), Math.abs(L.h[0] - a), Math.abs(L.h[1] - b));
    L.drape[0] = Math.min(L.h[0], 1.25); L.drape[1] = clamp(L.h[1], -0.4, 0.4);
  }
  return stir;
}
