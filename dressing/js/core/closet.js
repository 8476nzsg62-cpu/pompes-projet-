// L'animation du matin : un dressing vu de côté, rangé par catégorie, d'où sort la tenue du jour.
// Ici, tout ce qui se calcule sans écran : quand la jouer, comment ranger les pièces, où les accrocher
// et le déroulé dans le temps. Le dessin (WebGL) est dans ui/closet.js.
// Module pur (sans DOM ni stockage), testé par tests/run.mjs.
import { colorInfo } from './colors.js';

/** À jouer ? Une fois par jour, à la première ouverture, si le dressing a de quoi faire une tenue. */
export function introDue({ last, today, items = [], off = false, reduced = false }) {
  if (off || reduced || !today || last === today) return false;
  const has = (...cats) => items.some((i) => (i.status || 'active') === 'active' && cats.includes(i.category));
  return has('top', 'knit', 'dress') && has('bottom', 'dress') && items.filter((i) => (i.status || 'active') === 'active').length >= 6;
}

/** Les groupes du dressing, dans l'ordre : deux tringles, des étagères sous les hauts. */
export const GROUPS = [
  { id: 'outer', label: 'Vestes', cats: ['outer'], rail: 0 },
  { id: 'knit', label: 'Pulls', cats: ['knit'], rail: 0 },
  { id: 'top', label: 'Hauts', cats: ['top'], rail: 1 },
  { id: 'bottom', label: 'Pantalons', cats: ['bottom', 'dress'], rail: 1 },
  { id: 'shoes', label: 'Chaussures', cats: ['shoes'], shelf: true },
];
/** Au-delà, les cintres se toucheraient : on garde les pièces les mieux notées (et toujours la tenue du jour). */
export const MAX_GROUP = 14;
const MAX_SHOES = 6;

/** Range les pièces actives par catégorie, puis par type et du clair au foncé. keep : pièces à garder à coup sûr. */
export function sortCloset(items, keep = []) {
  const must = new Set(keep);
  const light = (i) => (i.colors?.[0] ? colorInfo(i.colors[0]).l : 0.5);
  return GROUPS.map((g) => {
    const max = g.shelf ? MAX_SHOES : MAX_GROUP;
    let list = items.filter((i) => g.cats.includes(i.category) && ((i.status || 'active') === 'active' || must.has(i.id)));
    if (list.length > max) {
      list = [...list].sort((a, b) => must.has(b.id) - must.has(a.id) || (b.rating || 0) - (a.rating || 0)).slice(0, max);
    }
    return { ...g, items: list.sort((a, b) => light(b) - light(a) || String(a.name).localeCompare(String(b.name))) };
  }).filter((g) => g.items.length);
}

/** Angle d'une pièce accrochée : presque de profil. */
export const REST = (76 * Math.PI) / 180;
const HOOK = 74; // du haut de la tringle au col, en unités de vêtement
const THICK = 92;

/**
 * Place tout le dressing dans l'écran. sizeOf(item) → { w, h } en unités de vêtement (celles de compose.js).
 * Renvoie { k, rails: [{ x0, x1, y }], shelves: [{ x0, x1, y }], slots: [{ id, group, x, y, k, order }], labels, floor }.
 */
export function layoutCloset(groups, sizeOf, { width, height, top = 0, bottom = 0 }) {
  const w = Math.min(width, 460);
  const left = (width - w) / 2 + 24;
  const right = (width + w) / 2 - 38; // de la place pour une pièce qui s'entrouvre
  const on = (r) => groups.filter((g) => g.rail === r);
  const tall = (g) => Math.max(...g.items.map((i) => sizeOf(i).h));
  const shoes = groups.find((g) => g.shelf);
  const LABEL = 30;
  // hauteur : deux tringles l'une sous l'autre ; les étagères tiennent sous les hauts, à côté des pantalons
  const rows = [0, 1].map(on).filter((r) => r.length);
  const shoeRows = shoes ? Math.ceil(shoes.items.length / 2) : 0;
  const shoeH = 235;
  const need = rows.map((r) => HOOK + Math.max(...r.map((g) => tall(g) + (g.id === 'top' && shoes ? 70 + shoeRows * shoeH : 0))));
  if (!rows.length) return { k: 0, rails: [], shelves: [], slots: [], labels: [], floor: 0 };
  const free = height - top - bottom - rows.length * LABEL;
  const k = Math.min(0.34, free / need.reduce((a, b) => a + b, 0));

  const slots = [];
  const labels = [];
  const rails = [];
  const shelves = [];
  let y = top;
  let order = 0;
  rows.forEach((row, ri) => {
    const foot = (g) => Math.max(...g.items.map((i) => sizeOf(i).w)) * k * Math.cos(REST) + THICK * k;
    const gap = 30;
    const n = row.reduce((a, g) => a + g.items.length - 1, 0);
    const room = right - left - gap * (row.length - 1) - row.reduce((a, g) => a + foot(g), 0);
    const step = Math.max(5, Math.min(25, n ? room / n : 0));
    const used = row.reduce((a, g) => a + foot(g) + step * (g.items.length - 1), 0) + gap * (row.length - 1);
    let x = left + Math.max(0, right - left - used) / 2;
    const railY = y + LABEL;
    rails.push({ x0: left - 8, x1: right + 22, y: railY });
    for (const g of row) {
      const f = foot(g);
      labels.push({ id: g.id, text: g.label, x, y: y + 2 });
      g.items.forEach((it, i) => slots.push({ id: it.id, group: g.id, x: x + f / 2 + i * step, y: railY, drop: HOOK * k, k, rest: REST, order: order++, row: ri }));
      if (g.id === 'top' && shoes) shelves.push({ from: x - 4, to: x + f + step * (g.items.length - 1) + 4, y: railY + (HOOK + tall(g) + 70) * k });
      x += f + step * (g.items.length - 1) + gap;
    }
    y = railY + need[ri] * k;
  });

  // Chaussures : deux paires par étagère, de face
  if (shoes) {
    const at = shelves.pop() || { from: left, to: right, y: y + 20 };
    const x0 = at.from, x1 = Math.max(at.to, at.from + 150);
    const cell = (x1 - x0) / 2;
    const ks = Math.min(k * 0.86, (cell - 8) / 385);
    labels.push({ id: 'shoes', text: shoes.label, x: x0 + 4, y: at.y - 4 });
    shoes.items.forEach((it, i) => {
      const sy = at.y + (Math.floor(i / 2) + 1) * shoeH * k;
      if (i % 2 === 0) shelves.push({ x0, x1, y: sy });
      const alone = i === shoes.items.length - 1 && i % 2 === 0;
      slots.push({ id: it.id, group: 'shoes', x: alone ? x0 + cell / 2 : x0 + cell * ((i % 2) + 0.5), y: sy, k: ks, rest: 0.3, stand: true, order: order++, row: 2 });
    });
  }
  return { k, rails, shelves, slots, labels, floor: Math.max(y, ...shelves.map((s) => s.y)) + 10 };
}

/* ---------------- Déroulé ---------------- */

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const outCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const outQuint = (x) => 1 - Math.pow(1 - clamp(x), 5);
export const inOut = (x) => { const t = clamp(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

/** Les temps forts, en secondes. La sélection attend que la tenue du jour soit prête. */
export const TIMES = { arrive: 0.8, wave: 0.75, waveLen: 1.15, pick: 1.75, step: 0.16, fly: 1.45, hold: 0.12, fade: 0.45, giveUp: 6 };

/** Quand la dernière pièce est posée, pour n pièces choisies à partir de `pick`. */
export const endOf = (pick, n) => pick + Math.max(0, n - 1) * TIMES.step + TIMES.fly + TIMES.hold;

/** Balancement d'un cintre après un choc : grand au début, vite amorti. */
export const swing = (t, amp = 0.1) => (t <= 0 ? 0 : amp * Math.exp(-3.6 * t) * Math.sin(8.5 * t));

/** La main qui passe sur les cintres, de gauche à droite : 0 au repos, 1 quand la pièce s'entrouvre. */
export const wave = (t, u) => { const d = (t - TIMES.wave - u * TIMES.waveLen) / 0.26; return Math.abs(d) >= 1 ? 0 : Math.pow(Math.cos((d * Math.PI) / 2), 2); };
