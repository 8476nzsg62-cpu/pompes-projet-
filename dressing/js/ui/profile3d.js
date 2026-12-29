// Les pièces vues de côté, rangées dans les niches du dressing : une image de chaque modèle 3D, tournée de profil.
// Elles sont dessinées une seule fois (stage-gl.js), puis gardées sur l'iPhone jusqu'à la prochaine version de l'app.
import { qMul, qTurn } from '../core/volume.js';
import { artSource } from './outfit-art.js';
import { openStage } from './stage-gl.js';
import { readPiece, setPiece, extent } from './piece3d.js';

const RAD = Math.PI / 180;
const S = 960; // côté du dessin, en pixels
const OUT = 600; // plus grand côté de l'image gardée
const STORE = 'dressing-profils';
const SIDE = { shoes: [-28, 6], accessory: [-32, 4] }; // tour et bascule, en degrés ; vêtements : presque de profil
const made = new Map(); // clé → { url, w, h, pad, cx, cy } (mètres), ou null si la pièce est illisible

const keyOf = (i) => i.model || artSource(i, { full: true }).id;

/** L'orientation d'une pièce rangée. Une simple photo mise en volume tourne moins : son dos n'existe pas. */
export function sideOf(item, g) {
  const [yaw, pitch] = SIDE[item.category] || [g.photo ? 34 : 60, 5];
  return qMul(qTurn(1, 0, 0, pitch * RAD), qMul(qTurn(0, 0, 1, yaw * RAD), g.base));
}
/** Distance de l'œil : la même ici et quand la pièce sort, pour que l'une prenne la place de l'autre sans que ça se voie. */
export const eyeOf = (g) => 2.6 * Math.max(0.35, (g.hi[0] - g.lo[0]) / 0.75);

/** La pièce posée en (cx, cy) dans le dessin, détourée au plus près, avec son ombre douce. */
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
  o.shadowColor = 'rgba(12, 12, 20, 0.34)'; o.shadowBlur = pad * k * 0.8; o.shadowOffsetX = pad * k * 0.12; o.shadowOffsetY = pad * k * 0.16;
  o.drawImage(flat, x0 - pad, y0 - pad, w + 2 * pad, h + 2 * pad, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.92));
  return blob && { blob, box: { w: w / px, h: h / px, pad: pad / px, cx: ((x0 + x1) / 2 - S / 2) / px, cy: ((y0 + y1) / 2 - S / 2) / px } };
}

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
      if (r) made.set(k, { ...JSON.parse(r.headers.get('x-cadre')), url: URL.createObjectURL(await r.blob()) });
    }
    if (made.has(k)) onShot(i.id, made.get(k)); else missing.push(i);
  }));
  if (!missing.length || !alive()) return;
  const canvas = document.createElement('canvas');
  let stage = null;
  try { stage = openStage(canvas); } catch (_) { /* pas de WebGL 2 */ }
  if (!stage) return;
  stage.size(S, S, 1);
  for (const i of missing) {
    if (!alive()) break;
    let shot = null;
    try {
      const r = await shoot(stage, canvas, i);
      if (r) {
        shot = { ...r.box, url: URL.createObjectURL(r.blob) };
        store?.put(at(i), new Response(r.blob, { headers: { 'content-type': r.blob.type, 'x-cadre': JSON.stringify(r.box) } })).catch(() => { /* stockage plein */ });
      }
    } catch (_) { /* image illisible : la pièce manque, rien de grave */ }
    made.set(keyOf(i), shot);
    onShot(i.id, shot);
    await new Promise((ok) => setTimeout(ok, 0)); // l'écran reste fluide entre deux pièces
  }
  stage.end();
}
