// Images des pièces pour composer une tenue : quelle image afficher, où se trouve le
// vêtement dedans (mesuré une fois puis gardé), et rendu de la tenue en image (notification).
import { getState, imageURL, cachedImageURL } from '../core/store.js';
import * as idb from '../core/idb.js';
import { typeInfo } from '../core/taxonomy.js';
import { isoFrame } from '../core/iso.js';
import { visualOf } from '../core/shots.js';
import { composeOutfit, composeLineup, composeFigure, fitComposition, guessBox } from '../core/compose.js';
import { garmentSVG } from './garments.js';

export const shapeOf = (item) => typeInfo(item?.type, item?.category).shape;

/** Même choix que ItemArt : photo studio détourée, modèle 3D, photo détourée, photo, ou illustration. */
export function artSource(item, { full = false } = {}) {
  const v = visualOf(item, getState().settings.visual);
  if (v === 'shot' && item.shotCut) return { kind: 'shot', id: full ? item.shotCut : item.shotMini || item.shotCut };
  if (v === 'shot') return { kind: 'photo', id: full ? item.shot : item.shotThumb || item.shot };
  if (v === 'iso') return { kind: frameFor(item) ? 'iso' : 'mesh', id: full ? item.iso : item.isoThumb || item.iso };
  const id = full ? item?.cutout || item?.thumb : item?.thumb || item?.cutout;
  if (id) return { kind: item.isCutout || id === item.cutout ? 'cutout' : 'photo', id };
  const shape = shapeOf(item);
  const hex = item?.colors?.[0]?.hex || '';
  return { kind: 'svg', id: `svg:${shape}:${hex}`, svg: garmentSVG(shape, hex) };
}

/* ---------------- Mesure (boîte du vêtement dans l'image) ---------------- */

const LS_KEY = 'dressing-art-boxes';
let boxes = null;
function loadBoxes() {
  if (boxes) return boxes;
  try {
    boxes = new Map(Object.entries(JSON.parse(localStorage.getItem(LS_KEY) || '{}')));
  } catch (_) {
    boxes = new Map();
  }
  return boxes;
}
let saveTimer;
function saveBoxes() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const entries = [...boxes.entries()].slice(-400);
      localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch (_) {
      /* stockage plein : on remesurera */
    }
  }, 400);
}

// taille explicite : sans elle, certains navigateurs donnent une image de 0 × 0
const svgURL = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg width="512" height="512" '));

const frames = new WeakMap();
/** Cadrage du modèle 3D d'une pièce (gardé tant que la pièce ne change pas). */
function frameFor(item) {
  if (!frames.has(item)) frames.set(item, isoFrame(item));
  return frames.get(item);
}

export async function urlOf(src) {
  if (src.kind === 'svg') return svgURL(src.svg);
  return cachedImageURL(src.id) || imageURL(src.id);
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = url;
  });
}

/** Boîte [x0, y0, x1, y1] (fractions) des pixels opaques, et rapport hauteur / largeur. */
export function measureImage(img) {
  const ar = (img.naturalHeight || img.height || 1) / (img.naturalWidth || img.width || 1);
  const W = 120, H = Math.max(1, Math.round(W * ar));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  let data;
  try {
    data = g.getImageData(0, 0, W, H).data;
  } catch (_) {
    return { ar, box: [0, 0, 1, 1] };
  }
  let x0 = W, y0 = H, x1 = -1, y1 = -1, opaque = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // seuil haut : l'ombre portée douce (≈ 18 % d'opacité) ne compte pas
      if (data[(y * W + x) * 4 + 3] > 70) {
        opaque++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0 || opaque > W * H * 0.97) return { ar, box: [0, 0, 1, 1] };
  return { ar, box: [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H] };
}

/* ---------------- Version « sans ombre au sol » des modèles 3D ---------------- */
// Les modèles 3D ont une ombre portée au sol, jolie seule mais gênante quand les pièces se
// superposent : on l'efface (pixels très transparents) une fois, et on garde le résultat.

const cleanURLs = new Map();
const cleaning = new Map();
const needsClean = (src) => src.kind === 'iso' || src.kind === 'mesh';
export const cleanCached = (src) => (needsClean(src) ? cleanURLs.get(src.id) || null : null);
export const cleanReady = (src) => !needsClean(src) || cleanURLs.has(src.id);

/** Efface l'ombre douce (opacité < 16 %) en gardant des bords nets et lisses. */
export function stripShadow(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  const lo = 40, k = 255 / (255 - lo);
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a < 255) d[i] = a <= lo ? 0 : Math.round((a - lo) * k);
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** Adresse de l'image à afficher dans une tenue (sans ombre pour les modèles 3D). */
export function cleanURL(src) {
  if (!needsClean(src)) return urlOf(src);
  if (cleanURLs.has(src.id)) return Promise.resolve(cleanURLs.get(src.id));
  if (cleaning.has(src.id)) return cleaning.get(src.id);
  const key = 'clean:' + src.id;
  const p = (async () => {
    let blob = await idb.getImage(key).catch(() => null);
    if (!blob) {
      const raw = await urlOf(src);
      if (!raw) return null;
      const c = stripShadow(await loadImage(raw));
      blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      if (!blob) return raw;
      idb.putImage(key, blob).catch(() => {});
    }
    const url = URL.createObjectURL(blob);
    cleanURLs.set(src.id, url);
    return url;
  })()
    .catch(() => urlOf(src))
    .finally(() => cleaning.delete(src.id));
  cleaning.set(src.id, p);
  return p;
}

const pending = new Map();
/** Mesure (en cache) de l'image d'une source. */
export function measureSource(src) {
  const b = loadBoxes();
  if (b.has(src.id)) return Promise.resolve(b.get(src.id));
  if (pending.has(src.id)) return pending.get(src.id);
  const p = (async () => {
    const url = await urlOf(src);
    if (!url) return null;
    const img = await loadImage(url);
    const m = measureImage(img);
    const v = [...m.box.map((n) => Math.round(n * 1000) / 1000), Math.round(m.ar * 1000) / 1000];
    b.set(src.id, v);
    saveBoxes();
    return v;
  })()
    .catch(() => null)
    .finally(() => pending.delete(src.id));
  pending.set(src.id, p);
  return p;
}

/** Mesure complète d'une pièce pour composeOutfit (synchrone : null si pas encore mesurée). */
export function metricsFor(item, src, { guess = false } = {}) {
  const saved = loadBoxes().get(src.id);
  if (!saved && !guess) return null;
  const box = saved ? saved.slice(0, 4) : guessBox(src.kind);
  const ar = saved ? saved[4] : 1;
  if (src.kind === 'iso') {
    const f = frameFor(item);
    if (f) return { ar: 1, box, unit: f.unit / f.size, anchor: [f.anchor[0] / f.size, f.anchor[1] / f.size] };
  }
  // photo studio : hauteur réelle de la pièce donnée par le pack (sinon celle de son type)
  if (src.kind === 'shot' && item.shotH) return { ar, box, unit: ((box[3] - box[1]) * ar) / item.shotH };
  return { ar, box };
}

/** Toutes les pièces d'une tenue, dans l'ordre de la composition. */
export function outfitItems(o) {
  const s = o?.slots || {};
  return [s.outer, s.knit, s.top, s.dress, s.bottom, s.shoes, ...(o?.accessories || []), ...(o?.extras || [])].filter(Boolean);
}

/* ---------------- Image de la tenue (notification) ---------------- */

/** Pièce presque unie (clarté moyenne + un peu de détail) : les reflets d'un cuir ne brouillent pas le widget. */
function flatten(img, keep = 0.25) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  const lum = (i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    sum += lum(i);
    n++;
  }
  const mean = n ? sum / n : 128;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = mean + (lum(i) - mean) * keep;
  g.putImageData(im, 0, 0);
  return c;
}

const fmtDay = (d) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

const LAYOUTS = { board: composeOutfit, lineup: composeLineup, figure: composeFigure };

/** Charge les images d'une tenue et la compose. Renvoie { comp, imgs }. */
async function loadOutfit(o, { flat = false, layout = 'board' } = {}) {
  const items = outfitItems(o);
  const srcs = new Map(items.map((it) => [it.id, artSource(it, { full: true })]));
  await Promise.all([...srcs.values()].map(measureSource));
  const imgs = new Map();
  await Promise.all(
    items.map(async (it) => {
      const url = await cleanURL(srcs.get(it.id));
      const img = url ? await loadImage(url).catch(() => null) : null;
      if (img) imgs.set(it.id, flat && srcs.get(it.id).kind === 'shot' ? flatten(img) : img);
    }),
  );
  return { comp: LAYOUTS[layout](o, (it) => metricsFor(it, srcs.get(it.id), { guess: true }), shapeOf), imgs };
}

/** Dessine une tenue composée dans le rectangle [x, y, w, h], avec une ombre douce si demandé. */
function drawOutfit(g, { comp, imgs }, [x, y, w, h], { pad = 0.07, shadow = 0, blur = 0.022, drop = 0.01, size = w } = {}) {
  for (const p of fitComposition(comp, w, h, { pad }).sort((a, b) => a.z - b.z)) {
    const img = imgs.get(p.item.id);
    if (!img) continue;
    g.save();
    if (shadow) {
      g.shadowColor = `rgba(30, 30, 50, ${shadow})`;
      g.shadowBlur = size * blur;
      g.shadowOffsetY = size * drop;
    }
    g.drawImage(img, x + p.left, y + p.top, p.width, p.height);
    g.restore();
  }
}

/** Fond des widgets : le gris clair des photos studio, uni pour se fondre dans le widget. */
export const STUDIO_BG = '#efefed';

/**
 * Dessine la tenue dans une image (par défaut 1080 × 1350, format portrait des notifications).
 * opts = { date: Date, weather: { temp, label } | null, title, layout: 'board' | 'lineup' }
 */
export async function renderOutfitImage(o, { width = 1080, height = 1350, date = new Date(), weather = null, title = '', header = true, bg: bgColors = ['#fbfbfd', '#eeeef2'], shadow = true, flat = false, layout = 'board', pad = 0.07 } = {}) {
  const loaded = await loadOutfit(o, { flat, layout });

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  // fond clair et doux, comme la carte de l'app (aucun fond : transparent)
  if (bgColors) {
    const bg = g.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, bgColors[0]);
    bg.addColorStop(1, bgColors[1]);
    g.fillStyle = bg;
    g.fillRect(0, 0, width, height);
  }
  if (!header) {
    // version widget : seulement les pièces, sur un fond uni
    drawOutfit(g, loaded, [0, 0, width, height], { pad, shadow: shadow ? 0.14 : 0, size: Math.min(width, height) });
    return c;
  }
  const glow = g.createRadialGradient(width * 0.3, height * 0.12, 0, width * 0.3, height * 0.12, width * 0.9);
  glow.addColorStop(0, 'rgba(255,255,255,0.9)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);

  // en-tête : jour, titre et météo (température à droite, ciel en dessous)
  const font = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
  const L = width * 0.07, R = width * 0.93;
  const y1 = width * 0.085, y2 = width * 0.15, y3 = width * 0.195;
  const head = width * 0.215;
  g.textBaseline = 'alphabetic';
  let tempW = 0;
  if (weather && weather.temp != null) {
    g.textAlign = 'right';
    g.fillStyle = '#1d1d1f';
    g.font = `300 ${Math.round(width * 0.1)}px ${font}`;
    const t = `${Math.round(weather.temp)}°`;
    tempW = g.measureText(t).width;
    g.fillText(t, R, y2);
    if (weather.label) {
      g.fillStyle = '#86868b';
      g.font = `500 ${Math.round(width * 0.028)}px ${font}`;
      g.fillText(weather.label, R, y3);
    }
    g.textAlign = 'left';
  }
  const day = fmtDay(date);
  g.fillStyle = '#86868b';
  g.font = `600 ${Math.round(width * 0.034)}px ${font}`;
  g.fillText(day.charAt(0).toUpperCase() + day.slice(1), L, y1);
  g.fillStyle = '#1d1d1f';
  g.font = `700 ${Math.round(width * 0.056)}px ${font}`;
  g.fillText(title || 'Ta tenue du jour', L, y2, R - L - (tempW ? tempW + width * 0.05 : 0));

  const top = head;
  drawOutfit(g, loaded, [0, top, width, height - top], { pad: 0.08, shadow: 0.16, blur: 0.025, drop: 0.012 });
  return c;
}

export const canvasToJpeg = (c, q = 0.86) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));

/**
 * Pièces en blanc sur fond transparent, pour l'écran verrouillé, où l'iPhone affiche les widgets
 * sans couleur. L'opacité suit la clarté de chaque pièce (un pull marine est plus discret qu'un
 * t-shirt blanc) et un fin trait sépare les pièces qui se superposent. `c` est dessiné en double
 * taille : il est réduit de moitié, pour des bords nets et doux.
 */
function whiten(c) {
  const W = c.width, H = c.height;
  const g = c.getContext('2d');
  const im = g.getImageData(0, 0, W, H);
  const d = im.data;
  const n = W * H;
  const A = new Float32Array(n);
  const L0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    A[i] = d[i * 4 + 3] / 255;
    L0[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  }
  // clarté lissée (moyenne 5×5) : la texture des pièces ne fait pas de faux bords
  const L = new Float32Array(n);
  const R = 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0, w = 0;
      for (let dy = -R; dy <= R; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const k = yy * W + xx;
          if (A[k] < 0.5) continue;
          sum += L0[k];
          w++;
        }
      }
      L[y * W + x] = w ? sum / w : L0[y * W + x];
    }
  }
  const S = 3; // écart pour repérer le bord entre deux pièces
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!A[i]) continue;
      let e = 0;
      if (A[i] > 0.9) {
        for (const [dx, dy] of [[S, 0], [0, S], [-S, 0], [0, -S]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (A[j] > 0.9 && L[j] < L[i]) e = Math.max(e, L[i] - L[j]);
        }
      }
      const edge = e > 0.12 ? 0.55 : 0;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
      d[i * 4 + 3] = Math.round(255 * A[i] * (0.5 + 0.5 * Math.pow(L[i], 0.8)) * (1 - edge));
    }
  }
  g.putImageData(im, 0, 0);
  const out = document.createElement('canvas');
  out.width = W / 2;
  out.height = H / 2;
  const og = out.getContext('2d');
  og.imageSmoothingQuality = 'high';
  og.drawImage(c, 0, 0, W / 2, H / 2);
  return out;
}

/** La tenue en silhouette blanche pour l'écran verrouillé (carrée, ou en rang et large). */
export async function renderLockImage(o, width = 240, height = width, { layout = 'board' } = {}) {
  return whiten(await renderOutfitImage(o, { width: width * 2, height: height * 2, header: false, bg: null, shadow: false, flat: true, layout, pad: layout === 'board' ? 0.07 : 0.01 }));
}

/** Tailles des images des widgets (les mêmes proportions sont écrites dans le script des widgets). */
export const WIDGET_ART = { lineup: [1320, 480], week: [1260, 356], lockLineup: [480, 168], lockWeek: [476, 134] };

/**
 * La semaine en une image : 7 colonnes égales, du lundi au dimanche. `days` = 7 cases, chacune vide
 * (null) ou { outfit, ghost } ; ghost : tenue prévue pour demain, dessinée en transparence.
 */
export async function renderWeekImage(days, { lock = false } = {}) {
  const [w, h] = lock ? WIDGET_ART.lockWeek.map((v) => v * 2) : WIDGET_ART.week;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!lock) {
    g.fillStyle = STUDIO_BG;
    g.fillRect(0, 0, w, h);
  }
  const cw = w / 7;
  for (let i = 0; i < 7; i++) {
    const day = days[i];
    if (!day?.outfit) continue;
    const loaded = await loadOutfit(day.outfit, { layout: 'figure', flat: lock });
    // colonne dessinée à part : la transparence s'applique à la tenue entière, pas à chaque pièce
    const col = document.createElement('canvas');
    col.width = Math.round(cw);
    col.height = h;
    drawOutfit(col.getContext('2d'), loaded, [0, 0, col.width, h], { pad: 0.02, shadow: lock ? 0 : 0.14, blur: 0.04, drop: 0.015 });
    g.globalAlpha = day.ghost ? 0.45 : 1;
    g.drawImage(col, Math.round(i * cw), 0);
    g.globalAlpha = 1;
  }
  return lock ? whiten(c) : c;
}

export function canvasToPng(c) {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image impossible'))), 'image/png'));
}
