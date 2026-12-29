// D'une fiche à une pièce en volume : son modèle 3D s'il est là (pack « 3D », voir shots.js),
// sinon sa photo détourée, gonflée sur place. Sert au dressing virtuel et à l'animation du matin.
import * as idb from '../core/idb.js';
import { readModel, canInflate, puff, qMul, qTurn, qMat, FRONT } from '../core/volume.js';
import { toMeasure } from '../core/truesize.js';
import { sizeUnits } from '../core/compose.js';
import { artSource, cleanURL, loadImage, measureSource, metricsFor, shapeOf } from './outfit-art.js';

const RAD = Math.PI / 180;

/** Le modèle 3D rangé avec la pièce. Null s'il manque ou si l'iPhone ne sait pas le lire. */
async function fromModel(item, raw) {
  if (!item.model || !canInflate()) return null;
  const blob = await idb.getImage(item.model);
  if (!blob) return null;
  const m = await readModel(await blob.arrayBuffer());
  const images = await Promise.all(m.images.map((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }))));
  return { m: raw ? m : toMeasure(m, item.measures), images }; // ses vraies mesures, si tu les as notées
}

/** La photo détourée, gonflée. */
async function fromPhoto(item) {
  const src = artSource(item, { full: true });
  await measureSource(src);
  const url = await cleanURL(src);
  const img = url && (await loadImage(url));
  if (!img) return null;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = Math.min(1, 1100 / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(iw * s)); c.height = Math.max(2, Math.round(ih * s));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  const k = 120 / Math.max(iw, ih), W = Math.max(8, Math.round(iw * k)), H = Math.max(8, Math.round(ih * k));
  const t = document.createElement('canvas');
  t.width = W; t.height = H;
  const tg = t.getContext('2d', { willReadFrequently: true });
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(c, 0, 0, W, H);
  const px = tg.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
  const size = sizeUnits(metricsFor(item, src, { guess: true }), shapeOf(item), item.category).imgW / 1000;
  return { m: { ...puff(a, W, H, { category: item.category, size }), size }, images: [c] };
}

/** Prépare une pièce (sans toucher à la carte graphique). photo : forcer la photo, pour qu'elle se pose pile à sa place ; raw : le modèle d'origine, sans le mettre à ses mesures (l'essayage le fait). */
export async function readPiece(item, { photo = false, raw = false } = {}) {
  if (!photo) {
    try { const r = await fromModel(item, raw); if (r) return r; } catch (_) { /* fichier abîmé : la photo prend le relais */ }
  }
  return fromPhoto(item);
}

/** Pose la pièce préparée sur la scène. base : son orientation au repos. */
export function setPiece(stage, { m, images }) {
  const g = stage.load(m, images);
  for (const i of images) i.close?.();
  const [yaw, pitch] = m.pose || [0, 0];
  g.base = m.pose ? qMul(qTurn(1, 0, 0, pitch * RAD), qTurn(0, 0, 1, yaw * RAD)) : FRONT;
  g.size = m.size || 0;
  return g;
}

/** Demi-largeur et demi-hauteur d'une pièce à l'écran, en mètres, pour une orientation donnée. */
export function extent(g, q) {
  const m = qMat(q), e = [0, 1, 2].map((i) => (g.hi[i] - g.lo[i]) / 2);
  return [Math.abs(m[0]) * e[0] + Math.abs(m[3]) * e[1] + Math.abs(m[6]) * e[2], Math.abs(m[2]) * e[0] + Math.abs(m[5]) * e[1] + Math.abs(m[8]) * e[2]];
}
