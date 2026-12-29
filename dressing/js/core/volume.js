// Le volume d'une pièce, prêt pour la carte graphique : le dressing virtuel et l'animation du matin s'en servent.
// Deux origines, une seule forme :
//  - readModel : le modèle 3D fait sur mesure d'après ses photos (devant, côté, dos), reçu par un pack (shots.js) ;
//  - puff : pour une pièce qui n'en a pas, sa photo détourée gonflée sur place.
// Repère : x vers la droite, y vers le fond, z vers le haut, en mètres, centré sur la pièce.
// Module pur (sans DOM), testé par tests/run.mjs.

const MAGIC = 0x31544556; // « VET1 »
export const canInflate = () => typeof DecompressionStream === 'function';

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Additionne les écarts d'une colonne (le fichier ne garde que les différences) et la range en place k sur n. */
function column(src, at, count, out, k, n) {
  let v = 0;
  for (let i = 0; i < count; i++) { v += src[at + i]; out[i * n + k] = v; }
}

/** La capuche d'un modèle : hauteur du col où elle tient, et 1 / sa hauteur ; rien pour une pièce sans capuche. */
export function hoodOf({ capuche, hi }) {
  const h = hi[2] - capuche;
  return h > 0.02 ? [capuche, 1 / h] : null;
}

/** Lit un modèle : { nv, nf, pos, mor, uv, us, nor, wei, tag, idx, images: [Uint8Array…], …entête }. */
export async function readModel(buffer) {
  const d = new DataView(buffer);
  if (buffer.byteLength < 16 || d.getUint32(0, true) !== MAGIC) throw new Error('Modèle 3D illisible.');
  const hl = d.getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, hl)));
  if (h.v !== 2 && h.v !== 3) throw new Error('Modèle 3D plus récent que l’app.');
  const body = 8 + hl, part = ([at, size]) => new Uint8Array(buffer, body + at, size);
  const raw = await inflate(part(h.geo));
  const { nv, nf } = h, words = 9 * nv + 3 * nf, tags = h.v === 3 ? 4 : 3; // v3 : le membre (manche, jambe) auquel tient chaque point
  if (raw.byteLength !== words * 2 + (7 + tags) * nv) throw new Error('Modèle 3D incomplet.');
  const w = new Int16Array(raw.buffer, raw.byteOffset, words);
  const m = { ...h, pos: new Int16Array(nv * 3), mor: new Int16Array(nv * 2), uv: new Uint16Array(nv * 2), us: new Uint16Array(nv * 2), idx: new Uint16Array(nf * 3), nor: new Int8Array(nv * 4), wei: new Uint8Array(nv * 4), tag: new Uint8Array(nv * 4) };
  let at = 0;
  for (const [out, n] of [[m.pos, 3], [m.mor, 2], [m.uv, 2], [m.us, 2]]) for (let k = 0; k < n; k++, at += nv) column(w, at, nv, out, k, n);
  column(w, at, nf * 3, m.idx, 0, 1);
  let o = words * 2;
  const bytes = new Int8Array(raw.buffer, raw.byteOffset);
  for (let k = 0; k < 3; k++, o += nv) for (let i = 0; i < nv; i++) m.nor[i * 4 + k] = bytes[o + i];
  for (let k = 0; k < 4; k++, o += nv) for (let i = 0; i < nv; i++) m.wei[i * 4 + k] = raw[o + i];
  for (let k = 0; k < tags; k++, o += nv) for (let i = 0; i < nv; i++) m.tag[i * 4 + k] = raw[o + i];
  m.images = h.img.map(part);
  return m;
}

/** Épaisseur d'une pièce gonflée d'après sa photo, en part de sa largeur. */
const THICK = { outer: 0.2, knit: 0.17, top: 0.15, dress: 0.17, bottom: 0.24, shoes: 0.34, accessory: 0.12 };

/**
 * Gonfle une silhouette : alpha (0-255) sur une grille W × H, autour de la pièce. size = largeur réelle de la grille, en mètres.
 * Le devant et le dos se rejoignent sur le contour, que l'image elle-même découpe net.
 */
export function puff(alpha, W, H, { category = 'top', size = 0.7 } = {}) {
  const on = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) on[i] = alpha[i] > 127 ? 1 : 0;
  // une membrane tendue sur le contour (où les deux faces se touchent), gonflée d'une pression égale partout
  const inside = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    inside[i] = on[i] && on[i - 1] && on[i + 1] && on[i - W] && on[i + W] && on[i - W - 1] && on[i - W + 1] && on[i + W - 1] && on[i + W + 1] ? 1 : 0;
  }
  const u = new Float32Array(W * H), w = 1.86;
  for (let n = 0; n < 160; n++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (inside[i]) u[i] += w * ((u[i - 1] + u[i + 1] + u[i - W] + u[i + W] + 1) / 4 - u[i]);
  }
  let max = 1e-6;
  for (const v of u) if (v > max) max = v;
  let n = 0;
  const left = [], right = [];
  for (let y = 0; y < H; y++) { let a = W, b = 0; for (let x = 0; x < W; x++) if (on[y * W + x]) { a = Math.min(a, x); b = Math.max(b, x); n++; } left.push(a); right.push(b); }
  if (n < 12) throw new Error('Photo sans contour.');
  const wide = Math.max(...right.map((b, y) => b - left[y])), k = size / W, half = ((THICK[category] || 0.16) * wide * k) / 2;
  const deep = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) deep[i] = half * Math.sqrt(Math.max(0, u[i]) / max);
  // une maille de marge autour du contour : c'est la photo qui découpe le bord
  const id = new Int32Array(W * H).fill(-1), at = [];
  const near = (x, y) => { for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < W && Y < H && on[Y * W + X]) return true; } return false; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (near(x, y)) { id[y * W + x] = at.length; at.push([x, y]); }
  const nv = at.length * 2, E = Math.max(W, H) * k * 0.5 + 0.01;
  const m = { v: 2, nv, E, Em: 1, W, H, k, brille: category === 'shoes' ? 0.2 : 0.12, envers: 1, clarte: 1, doublure: [0.05, 0.05, 0.05], genre: category === 'shoes' ? 'chaussure' : category === 'accessory' ? 'objet' : category === 'bottom' ? 'bas' : 'haut', photo: true, pos: new Int16Array(nv * 3), mor: new Int16Array(nv * 2), uv: new Uint16Array(nv * 2), us: new Uint16Array(nv * 2), nor: new Int8Array(nv * 4), wei: new Uint8Array(nv * 4), tag: new Uint8Array(nv * 4) };
  const D = (x, y) => deep[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  const lo = [1e9, -half, 1e9], hi = [-1e9, half, -1e9];
  at.forEach(([x, y], i) => {
    const X = (x + 0.5 - W / 2) * k, Z = (H / 2 - y - 0.5) * k;
    if (on[y * W + x]) { lo[0] = Math.min(lo[0], X); hi[0] = Math.max(hi[0], X); lo[2] = Math.min(lo[2], Z); hi[2] = Math.max(hi[2], Z); }
    const gx = (D(x + 1, y) - D(x - 1, y)) / (2 * k), gy = (D(x, y + 1) - D(x, y - 1)) / (2 * k), l = 1 / Math.hypot(gx, gy, 0.55);
    for (const s of [0, 1]) {
      const j = i + s * at.length, side = s ? 1 : -1;
      m.pos.set([(X / E) * 32767, ((side * D(x, y)) / E) * 32767, (Z / E) * 32767], j * 3);
      m.uv.set([((x + 0.5) / W) * 65535, ((y + 0.5) / H) * 65535], j * 2);
      m.us.set([(((x + 0.5) / W + 0.25) / 1.5) * 65535, (((y + 0.5) / H + 0.25) / 1.5) * 65535], j * 2);
      m.nor.set([-gx * l * 127, side * 0.55 * l * 127, gy * l * 127], j * 4);
      m.wei.set([255, 0, 0, 0], j * 4);
      m.tag.set([s, 0, 255], j * 4);
    }
  });
  const tri = [];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = id[y * W + x], b = id[y * W + x + 1], c = id[(y + 1) * W + x], d = id[(y + 1) * W + x + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    const t = at.length;
    tri.push(a, c, b, b, c, d, a + t, b + t, c + t, b + t, d + t, c + t);
  }
  return { ...m, nf: tri.length / 3, idx: new Uint16Array(tri), lo, hi };
}

/* ---------- Rotation libre (quaternions [x, y, z, w]) ---------- */

export const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qNorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
export const qTurn = (x, y, z, a) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; };
/** Le doigt va de (dx, dy) en radians : la pièce tourne autour de l'écran, dans tous les sens, où qu'elle en soit. */
export const drag = (q, dx, dy) => { const a = Math.hypot(dx, dy); return a < 1e-6 ? q : qNorm(qMul(qTurn(dy, 0, dx, a), q)); };
export function qSlerp(a, b, t) {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const B = c < 0 ? b.map((v) => -v) : b;
  c = Math.abs(c);
  if (c > 0.9995) return qNorm(a.map((v, i) => v + (B[i] - v) * t));
  const o = Math.acos(c), s = Math.sin(o), p = Math.sin((1 - t) * o) / s, r = Math.sin(t * o) / s;
  return a.map((v, i) => v * p + B[i] * r);
}
export const FRONT = [0, 0, 0, 1];
/** Matrice 3 × 3 en colonnes, comme WebGL les attend. */
export function qMat([x, y, z, w]) {
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]);
}
/** Un vecteur de l'écran, vu depuis la pièce. */
export function qBack(q, v) { const m = qMat(q); return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
