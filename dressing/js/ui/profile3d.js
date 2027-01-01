// Les pièces rangées dans le dressing : une image de chaque modèle 3D, tournée de trois quarts, avec son relief (la profondeur).
// Elles sont dessinées une seule fois (stage-gl.js), puis gardées sur l'iPhone, même après une mise à jour de l'app.
import { qMul, qTurn } from '../core/volume.js';
import { artSource, cleanURL, loadImage, metricsFor, shapeOf } from './outfit-art.js';
import { sizeUnits } from '../core/compose.js';
import { openStage } from './stage-gl.js';
import { readPiece, setPiece, extent } from './piece3d.js';

const RAD = Math.PI / 180;
const S = 960; // côté du dessin, en pixels
const OUT = 600; // plus grand côté de l'image gardée
const STORE = 'dressing-reliefs'; // à renommer (-2, -3…) si leur dessin change : les anciennes sont alors effacées ici
const SIDE = { shoes: [-24, 7], accessory: [-32, 8] }; // tour et bascule, en degrés ; vêtements : de trois quarts
const GX = 40, GY = 52, DEEP = 0.45; // la carte de profondeur : cases, et portée en mètres
const made = new Map(); // clé → { url, w, h, pad, cx, cy, deep, gx, gy, range, eye } (mètres), ou null si la pièce est illisible

const keyOf = (i) => (i.model ? [i.model, ...Object.entries(i.measures || {}).sort().flat()].join('-') : artSource(i, { full: true }).id);

/** L'orientation d'une pièce rangée. Une simple photo mise en volume tourne moins : son dos n'existe pas. */
export function sideOf(item, g) {
  const [yaw, pitch] = SIDE[item.category] || [g.photo ? 30 : 48, 4];
  return qMul(qTurn(1, 0, 0, pitch * RAD), qMul(qTurn(0, 0, 1, yaw * RAD), g.base));
}
/** Distance de l'œil : la même ici et quand la pièce sort, pour que l'une prenne la place de l'autre sans que ça se voie. */
export const eyeOf = (g) => 2.6 * Math.max(0.35, (g.hi[0] - g.lo[0]) / 0.75);

/** La pièce posée en (cx, cy) dans le dessin, détourée au plus près, avec sa carte de profondeur. */
async function shoot(stage, canvas, item) {
  const r = await readPiece(item);
  if (!r) return null;
  const g = setPiece(stage, r), q = sideOf(item, g), px = (S * 0.93) / (2 * Math.max(...extent(g, q)));
  stage.begin();
  stage.draw(g, { px, q, far: eyeOf(g) });
  const flat = document.createElement('canvas');
  flat.width = flat.height = S;
  const f = flat.getContext('2d', { willReadFrequently: true });
  f.drawImage(canvas, 0, 0);
  stage.begin();
  stage.draw(g, { px, q, far: eyeOf(g), deep: DEEP });
  const back = document.createElement('canvas'); // la profondeur, en petit : elle n'a pas besoin de détails
  back.width = back.height = S / 4;
  const z = back.getContext('2d', { willReadFrequently: true });
  z.drawImage(canvas, 0, 0, S / 4, S / 4);
  g.free();
  const a = f.getImageData(0, 0, S, S).data;
  let x0 = S, y0 = S, x1 = 0, y1 = 0;
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) if (a[(y * S + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return null;
  const pad = S * 0.045, w = x1 - x0, h = y1 - y0, k = Math.min(1, OUT / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round((w + 2 * pad) * k); c.height = Math.round((h + 2 * pad) * k);
  const o = c.getContext('2d');
  o.imageSmoothingQuality = 'high';
  o.drawImage(flat, x0 - pad, y0 - pad, w + 2 * pad, h + 2 * pad, 0, 0, c.width, c.height);
  const deep = depthGrid(z.getImageData(0, 0, S / 4, S / 4).data, S / 4, (x0 - pad) / 4, (y0 - pad) / 4, (w + 2 * pad) / 4, (h + 2 * pad) / 4);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.92));
  return blob && { blob, box: { w: w / px, h: h / px, pad: pad / px, cx: ((x0 + x1) / 2 - S / 2) / px, cy: ((y0 + y1) / 2 - S / 2) / px, gx: GX, gy: GY, range: DEEP, eye: eyeOf(g) }, deep };
}

/** La profondeur moyenne de chaque case ; hors de la pièce, celle du bord le plus proche, pour que rien ne se déchire. */
function depthGrid(px, n, x0, y0, w, h) {
  const v = new Float32Array(GX * GY).fill(-1);
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const cx = x0 + ((i + 0.5) / GX) * w, cy = y0 + ((j + 0.5) / GY) * h;
    let sum = 0, m = 0;
    for (let y = Math.floor(cy - 1); y <= cy + 1; y++) for (let x = Math.floor(cx - 1); x <= cx + 1; x++) { const o = (y * n + x) * 4; if (x >= 0 && y >= 0 && x < n && y < n && px[o + 3] > 250) { sum += px[o]; m++; } }
    if (m > 4) v[j * GX + i] = sum / m;
  }
  for (let turn = 0; turn < GX && v.includes(-1); turn++) {
    const was = v.slice();
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      if (was[j * GX + i] >= 0) continue;
      let sum = 0, m = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < GX && y < GY && was[y * GX + x] >= 0) { sum += was[y * GX + x]; m++; } }
      if (m) v[j * GX + i] = sum / m;
    }
  }
  return Uint8Array.from(v, (d) => (d < 0 ? 128 : Math.round(d)));
}
/** Sans carte graphique ou sans modèle lisible : la photo détourée, à plat. La pièce reste à sa place et s'ouvre. */
async function flat(item) {
  const src = artSource(item, { full: true }), url = await cleanURL(src), img = url && (await loadImage(url));
  if (!img) return null;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.min(1, OUT / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(iw * k)); c.height = Math.max(2, Math.round(ih * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.92)), w = sizeUnits(metricsFor(item, src, { guess: true }), shapeOf(item), item.category).imgW / 1000;
  return blob && { url: URL.createObjectURL(blob), w, h: (w * ih) / iw, pad: 0, cx: 0, cy: 0, gx: GX, gy: GY, range: DEEP, eye: 2.6, deep: new Uint8Array(GX * GY).fill(128) };
}
const pack = (a) => btoa(String.fromCharCode(...a)), unpack = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

/** Prépare les profils, dans l'ordre. onShot(id, profil) à chaque pièce prête ; alive() → faux pour arrêter. */
export async function profiles(items, onShot, alive) {
  let store = null;
  try { store = await globalThis.caches?.open(STORE); } catch (_) { /* pas de rangement ici : les images seront refaites la prochaine fois */ }
  const at = (i) => new Request(`${location.origin}/profil/${encodeURIComponent(keyOf(i))}`);
  const missing = [];
  await Promise.all(items.map(async (i) => {
    const k = keyOf(i);
    if (!made.has(k)) {
      const r = await store?.match(at(i)).catch(() => null);
      if (r) { const { deep, ...box } = JSON.parse(r.headers.get('x-cadre')); made.set(k, { ...box, deep: unpack(deep), url: URL.createObjectURL(await r.blob()) }); }
    }
    if (made.has(k)) onShot(i.id, made.get(k)); else missing.push(i);
  }));
  if (!missing.length || !alive()) return;
  let canvas = null, stage = null, lost = 0;
  const set = () => {
    canvas = document.createElement('canvas'); stage = null;
    try { stage = openStage(canvas); stage?.size(S, S, 1); } catch (_) { /* pas de WebGL 2 */ }
  };
  set();
  for (const i of missing) {
    if (!alive()) break;
    let shot = null;
    try {
      let r = stage && (await shoot(stage, canvas, i));
      // l'iPhone a repris la carte graphique en plein travail : on la redemande, et on refait cette pièce
      if (!r && stage?.lost() && lost++ < 3) { set(); r = stage && (await shoot(stage, canvas, i)); }
      if (r) {
        shot = { ...r.box, deep: r.deep, url: URL.createObjectURL(r.blob) };
        store?.put(at(i), new Response(r.blob, { headers: { 'content-type': r.blob.type, 'x-cadre': JSON.stringify({ ...r.box, deep: pack(r.deep) }) } })).catch(() => { /* stockage plein */ });
      }
    } catch (_) { /* modèle illisible : la photo à plat prend le relais */ }
    if (!shot) shot = await flat(i).catch(() => null);
    made.set(keyOf(i), shot);
    onShot(i.id, shot);
    await new Promise((ok) => setTimeout(ok, 0)); // l'écran reste fluide entre deux pièces
  }
  stage?.end();
}
