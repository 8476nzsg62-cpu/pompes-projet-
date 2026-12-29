// Le dressing virtuel et l'animation du matin : tout ce qui se calcule sans écran.
// Quand jouer l'animation, dans quel ordre ranger les pièces, comment lire un geste, et le déroulé dans le temps.
// Le dessin est dans ui/stage-gl.js. Module pur (sans DOM ni stockage), testé par tests/run.mjs.
import { colorInfo } from './colors.js';

/** À jouer ? Une fois par jour, à la première ouverture, si le dressing a de quoi faire une tenue. */
export function introDue({ last, today, items = [], off = false, reduced = false }) {
  if (off || reduced || !today || last === today) return false;
  const has = (...cats) => items.some((i) => (i.status || 'active') === 'active' && cats.includes(i.category));
  return has('top', 'knit', 'dress') && has('bottom', 'dress') && items.filter((i) => (i.status || 'active') === 'active').length >= 6;
}

/** Les rayons du dressing, de gauche à droite. */
export const GROUPS = [
  { id: 'outer', label: 'Vestes', cats: ['outer'] },
  { id: 'knit', label: 'Pulls', cats: ['knit'] },
  { id: 'top', label: 'Hauts', cats: ['top'] },
  { id: 'dress', label: 'Robes', cats: ['dress'] },
  { id: 'bottom', label: 'Pantalons', cats: ['bottom'] },
  { id: 'shoes', label: 'Chaussures', cats: ['shoes'] },
  { id: 'accessory', label: 'Accessoires', cats: ['accessory'] },
];

/** Range les pièces par rayon, puis du clair au foncé. Renvoie les rayons qui ne sont pas vides, avec leur première place. */
export function sortCloset(items) {
  const light = (i) => (i.colors?.[0] ? colorInfo(i.colors[0]).l : 0.5);
  let at = 0;
  return GROUPS.map((g) => ({ ...g, items: items.filter((i) => g.cats.includes(i.category)).sort((a, b) => light(b) - light(a) || String(a.name).localeCompare(String(b.name))) }))
    .filter((g) => g.items.length)
    .map((g) => { const start = at; at += g.items.length; return { ...g, start }; });
}

/** Le visuel choisi pour l'onglet Dressing : en 3D dès que des pièces ont leur modèle, sinon en vignettes. */
export const closetMode = (settings, items) => (['3d', 'grid'].includes(settings?.closetMode) ? settings.closetMode : items.some((i) => i.model) ? '3d' : 'grid');

/** Hauteur d'une niche et place prise par les pièces, en points. Vêtements : alignés en haut ; le reste est posé au sol. */
const NICHE = { bottom: [232, 0.78], shoes: [132, 0.6], accessory: [132, 0.62] };
const LOOSE = 26, TIGHT = 26; // au plus large entre deux pièces ; au plus serré, d'une pièce à l'autre

/**
 * Range un rayon dans sa niche : toutes les pièces côte à côte, sans rien à faire défiler tant que ça tient.
 * sizes : [{ w, h }] en mètres ; W : largeur de la niche. Renvoie { H, W, k, at: [{ x, y, w, h, k }] }, en points
 * (x, y : milieu de la pièce ; k : points par mètre). Trop de pièces : W dépasse la largeur demandée, la niche défile.
 */
export function shelve(id, sizes, W) {
  const [H, part] = NICHE[id] || [216, 0.77], pad = 16, stand = id === 'shoes' || id === 'accessory';
  const most = Math.max(...sizes.map((s) => s.h)), room = W - 2 * pad;
  // un manteau reste plus long qu'un blouson, un peu moins qu'en vrai ; une montre et une ceinture ont chacune leur échelle
  const ks = sizes.map((s) => (id === 'accessory' ? Math.min((H * part) / s.h, 92 / s.w) : id === 'shoes' ? Math.min((H * part) / most, 76 / Math.max(...sizes.map((z) => z.w))) : ((H * part) / s.h) * Math.pow(s.h / most, 0.65)));
  const ws = sizes.map((s, i) => s.w * ks[i]), sum = ws.reduce((a, w) => a + w, 0), n = sizes.length;
  const xs = [];
  let wide = W;
  if (sum + 6 * (n - 1) <= room) {
    const gap = n > 1 ? Math.min(LOOSE, (room - sum) / (n - 1)) : 0;
    let x = (W - sum - gap * (n - 1)) / 2;
    for (const w of ws) { xs.push(x + w / 2); x += w + gap; }
  } else {
    const a = pad + ws[0] / 2, step = Math.max(TIGHT, (W - pad - ws[n - 1] / 2 - a) / (n - 1));
    for (let i = 0; i < n; i++) xs.push(a + i * step);
    wide = Math.max(W, xs[n - 1] + ws[n - 1] / 2 + pad);
  }
  const top = 19;
  return { H, W: wide, at: sizes.map((s, i) => { const h = s.h * ks[i]; return { x: xs[i], y: stand ? H - 26 - h / 2 : top + h / 2, w: ws[i], h, k: ks[i] }; }) };
}

/** La pièce touchée dans une niche : la première, d'avant en arrière, dont la largeur utile passe sous le doigt ; sinon la plus proche. */
export function touched(at, x) {
  const i = at.findIndex((p) => Math.abs(x - p.x) < p.w * 0.44);
  return i >= 0 ? i : at.reduce((b, p, n) => (Math.abs(x - p.x) - p.w / 2 < Math.abs(x - at[b].x) - at[b].w / 2 ? n : b), 0);
}

/* ---------------- Gestes ---------------- */

/**
 * Un doigt posé sur la pièce la fait tourner ; un coup bref et bien horizontal passe à la suivante.
 * Renvoie −1 (pièce d'avant), 1 (pièce d'après) ou 0 (c'était une rotation).
 */
export function flick({ dx, dy, ms }) {
  if (ms > 210 || Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 2.2) return 0;
  return dx < 0 ? 1 : -1;
}

/** Où s'arrête le défilement lâché en pos (en pièces) à la vitesse v (pièces par seconde) : toujours pile sur une pièce. */
export function settle(pos, v, from, count) {
  const to = Math.round(pos + clamp(v * 0.16, -2, 2));
  const near = Math.abs(pos - from) > 0.12 && to === from ? from + Math.sign(pos - from) : to;
  return clamp(near, 0, count - 1);
}

/* ---------------- Déroulé ---------------- */

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const outCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const inOut = (x) => { const t = clamp(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const outQuint = (x) => 1 - Math.pow(1 - clamp(x), 5);

/** Un ressort, sur un petit pas : renvoie [position, vitesse]. */
export function spring(x, v, to, dt, k, c) {
  for (let i = 0; i < 2; i++) { v += ((to - x) * k - v * c) * (dt / 2); x += v * (dt / 2); }
  return [x, v];
}

/** Une pièce sort de sa niche, puis y retourne, en secondes. */
export const FLIGHT = { in: 0.8, out: 0.5 };

/** L'arrivée du matin, en secondes : décalage entre deux pièces, durée d'une pièce, fondu final, attente au plus. */
export const TIMES = { step: 0.07, fly: 1.05, fade: 0.2, giveUp: 3.2 };
/** Durée totale pour n pièces. */
export const introTime = (n) => Math.max(0, n - 1) * TIMES.step + TIMES.fly + TIMES.fade;
