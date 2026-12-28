// L'animation du matin : un dressing vu de côté, rangé par catégorie, d'où sort la tenue du jour.
// Ici, tout ce qui se calcule sans écran : quand la jouer, comment ranger les pièces, où les accrocher
// et le déroulé dans le temps. Le dessin (WebGL) est dans ui/closet-gl.js.
// Sert aussi à la vue « Portant » de l'onglet Dressing.
// Module pur (sans DOM ni stockage), testé par tests/run.mjs.
import { colorInfo } from './colors.js';

/** À jouer ? Une fois par jour, à la première ouverture, si le dressing a de quoi faire une tenue. */
export function introDue({ last, today, items = [], off = false, reduced = false }) {
  if (off || reduced || !today || last === today) return false;
  const has = (...cats) => items.some((i) => (i.status || 'active') === 'active' && cats.includes(i.category));
  return has('top', 'knit', 'dress') && has('bottom', 'dress') && items.filter((i) => (i.status || 'active') === 'active').length >= 6;
}

/** Le film 3D du matin : durée d'une pièce, pause sur la dernière, fondu entre deux (secondes). */
export const FILM = { step: 1.3, last: 0.55, fade: 0.3, max: 6 };

/**
 * Les pièces de la tenue à montrer en 3D, dans l'ordre où l'on s'habille. Les accessoires ne passent que
 * s'il reste de la place. Vide si moins de deux vêtements ont leur film : l'autre animation se joue alors.
 */
export function filmOrder(items) {
  const rank = ['top', 'knit', 'dress', 'outer', 'bottom', 'shoes', 'accessory'];
  const list = items.filter((i) => i?.film).sort((a, b) => rank.indexOf(a.category) - rank.indexOf(b.category));
  if (list.filter((i) => i.category !== 'accessory').length < 2) return [];
  return list.slice(0, FILM.max);
}

/** Les groupes du dressing, dans l'ordre : deux tringles, et des étagères là où il reste de la place dessous. */
export const GROUPS = [
  { id: 'outer', label: 'Vestes', cats: ['outer'], rail: 0, max: 14 },
  { id: 'knit', label: 'Pulls', cats: ['knit'], rail: 0, max: 14 },
  { id: 'top', label: 'Hauts', cats: ['top'], rail: 1, max: 14 },
  { id: 'bottom', label: 'Pantalons', cats: ['bottom', 'dress'], rail: 1, max: 14 },
  { id: 'shoes', label: 'Chaussures', cats: ['shoes'], shelf: 'top', max: 6 },
  { id: 'accessory', label: 'Accessoires', cats: ['accessory'], shelf: 'knit', max: 4 },
];

/**
 * Range les pièces par catégorie, puis du clair au foncé. keep : pièces à garder à coup sûr.
 * Au-delà de max, les cintres se toucheraient : on garde les mieux notées (all : tout garder, sans filtre).
 */
export function sortCloset(items, keep = [], { all = false } = {}) {
  const must = new Set(keep);
  const light = (i) => (i.colors?.[0] ? colorInfo(i.colors[0]).l : 0.5);
  return GROUPS.map((g) => {
    let list = items.filter((i) => g.cats.includes(i.category) && (all || (i.status || 'active') === 'active' || must.has(i.id)));
    if (!all && list.length > g.max) {
      list = [...list].sort((a, b) => must.has(b.id) - must.has(a.id) || (b.rating || 0) - (a.rating || 0)).slice(0, g.max);
    }
    return { ...g, items: list.sort((a, b) => light(b) - light(a) || String(a.name).localeCompare(String(b.name))) };
  }).filter((g) => g.items.length);
}

/** Distance de l'œil, en points : celle d'une photo prise debout devant le dressing. */
export const EYE = 1500;

/** Angle d'une pièce accrochée : vue de côté, mais assez tournée pour reconnaître chaque vêtement. */
export const REST = (68 * Math.PI) / 180;
const HOOK = 74; // du haut de la tringle au col, en unités de vêtement (1 unité ≈ 1 mm)
const THICK = 60;
const DEPTH = 300; // demi-profondeur du meuble
export const BOARD = 22; // chant d'une étagère qui porte un nom, en points
export const EDGE = 8; // chant d'une étagère simple, d'un montant
const LABEL = 40; // du haut d'une étagère à sa tringle
const SHOE_ROW = 258, ACC_ROW = 190; // hauteur d'une étagère
const POINT = { shoes: 385, accessory: 330 }; // place prise par une pièce posée
const AIR = { shoes: 60, accessory: 60 }; // entre le bas des vêtements et l'étagère du dessous
const DRAWER = 54;
const TOP = 48; // vue Portant : de l'air au-dessus, pour une pièce qui sort en grand

const span = (w, k) => (w * Math.cos(REST) + THICK) * k;

/** Petit hasard propre à chaque pièce (−1 à 1), toujours le même : dans un vrai dressing, rien n'est tiré au cordeau. */
export function quirk(id, salt = 0) {
  let h = 2166136261 ^ salt;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2147483648 - 1;
}

/** Accroche des groupes côte à côte sur une tringle. Renvoie la place prise par chacun, cloisons comprises. */
function hang(out, row, sizeOf, { left, right, y, k, line, most = 25 }) {
  const foot = (g) => span(Math.max(...g.items.map((i) => sizeOf(i).w)), k);
  const gap = 30;
  const n = row.reduce((a, g) => a + g.items.length - 1, 0);
  const feet = row.reduce((a, g) => a + foot(g), 0) + gap * (row.length - 1);
  const step = Math.max(4, Math.min(most, n ? (right - left - feet) / n : 0));
  let x = left + Math.max(0, right - left - feet - step * n) / 2;
  const railY = y + LABEL, x0 = left - 12, x1 = right + 26;
  const zones = row.map((g) => {
    const f = foot(g), wide = f + step * (g.items.length - 1);
    g.items.forEach((it, i) => {
      const loose = i && i < g.items.length - 1 ? quirk(it.id) * step * 0.13 : 0;
      out.slots.push({ id: it.id, group: g.id, x: x + f / 2 + i * step + loose, y: railY, drop: HOOK * k, k, foot: f, w: sizeOf(it).w * k, h: sizeOf(it).h * k, rest: REST + quirk(it.id, 7) * 0.05, tilt: quirk(it.id, 3) * 0.006, clips: g.id === 'bottom', order: out.slots.length, row: line });
    });
    const zone = { g, step, from: x, to: x + wide, low: railY + (HOOK + Math.max(...g.items.map((i) => sizeOf(i).h))) * k };
    x += wide + gap;
    return zone;
  });
  zones.forEach((z, i) => {
    z.x0 = i ? (zones[i - 1].to + z.from) / 2 : x0;
    z.x1 = i < zones.length - 1 ? (z.to + zones[i + 1].from) / 2 : x1;
    out.rails.push({ x0: z.x0, x1: z.x1, y: railY });
    if (z.g.label) out.labels.push({ id: z.g.id, text: z.g.label, x: Math.max(z.x0 + 12, i ? z.from : z.x0 + 12), y });
  });
  out.boards.push({ x0, x1, y, h: BOARD });
  return zones;
}

/** Pose un groupe sur des étagères, de face, dans un casier [x0, x1] qui commence en y. Renvoie le bas de la dernière. */
function stand(out, g, sizeOf, { x0, x1, y, k, line, per }) {
  const pad = 10, cell = (x1 - x0 - pad * 2) / per, h = (g.id === 'shoes' ? SHOE_ROW : ACC_ROW) * k + (g.id === 'shoes' ? 0 : 6);
  out.boards.push({ x0, x1, y, h: BOARD });
  if (g.label) out.labels.push({ id: g.id, text: g.label, x: x0 + 12, y });
  let low = y + BOARD;
  g.items.forEach((it, i) => {
    const size = sizeOf(it), ks = Math.min(k * 0.86, (cell - 8) / POINT[g.id], (h * (g.id === 'shoes' ? 0.9 : 0.8)) / size.h);
    const r = Math.floor(i / per), was = low;
    low = y + BOARD + (r + 1) * h;
    if (i % per === 0) {
      out.cells.push({ x0, x1, y0: r ? was + EDGE : y + BOARD, y1: low, led: 0.55 });
      if (r < Math.ceil(g.items.length / per) - 1) out.boards.push({ x0, x1, y: low, h: EDGE });
    }
    out.slots.push({ id: it.id, group: g.id, x: x0 + pad + cell * ((i % per) + 0.5), y: low - (g.id === 'shoes' ? 0 : 2), drop: 0, k: ks, foot: cell, w: size.w * ks, h: size.h * ks, rest: g.id === 'shoes' ? 0.3 : 0, stand: true, order: out.slots.length, row: line });
  });
  return low;
}

const empty = () => ({ k: 0, depth: 0, rails: [], boards: [], cells: [], posts: [], drawers: [], slots: [], labels: [], floor: 0 });

/** Le caisson autour de tout ça : montants, sol, tiroirs. */
function carcass(out, { x0, x1, y0, floor, k, drawer = DRAWER }) {
  out.depth = DEPTH * k;
  out.floor = floor;
  out.boards.push({ x0, x1, y: floor, h: EDGE });
  if (drawer) {
    const mid = (x0 + x1) / 2;
    for (const [a, b] of [[x0, mid], [mid, x1]]) out.drawers.push({ x0: a + 1, x1: b - 1, y0: floor + EDGE + 2, y1: floor + EDGE + drawer });
  }
  const y1 = floor + EDGE + drawer;
  out.posts.push({ x: x0 - EDGE, y0, y1 }, { x: x1, y0, y1 });
  out.frame = { x0: x0 - EDGE, x1: x1 + EDGE, y0, y1 };
  return out;
}

/**
 * Tout le dressing dans un seul meuble, à la hauteur demandée. sizeOf(item) → { w, h } en unités de
 * vêtement (celles de compose.js). Renvoie { k, depth, rails, boards, cells, posts, drawers, slots, labels, floor }.
 */
export function layoutCloset(groups, sizeOf, { width, height, top = 0, bottom = 0, drawer = DRAWER }) {
  const w = Math.min(width, 460);
  const left = (width - w) / 2 + 28, right = (width + w) / 2 - 42; // à droite, de la place pour une pièce qui s'entrouvre
  const out = empty();
  const rows = [0, 1].map((r) => groups.filter((g) => g.rail === r)).filter((r) => r.length);
  if (!rows.length) return out;
  const shelfOf = (g) => groups.find((s) => s.shelf === g.id);
  // hauteur prise par une rangée : des unités de vêtement (× k) et des points fixes (chants)
  const need = rows.map((r) => {
    let units = 0, fixed = 0;
    for (const g of r) {
      const s = shelfOf(g), tall = HOOK + Math.max(...g.items.map((i) => sizeOf(i).h));
      const u = tall + (s ? AIR[s.id] + (s.id === 'shoes' ? Math.ceil(s.items.length / 2) * SHOE_ROW : ACC_ROW) : 40);
      if (u > units) units = u;
      if (s) fixed = Math.max(fixed, BOARD + 6);
    }
    return { units, fixed: fixed + LABEL };
  });
  // en largeur aussi : au moins 10 points entre deux cintres
  const fits = rows.map((r) => (right - left - 30 * (r.length - 1) - 10 * r.reduce((a, g) => a + g.items.length - 1, 0)) / r.reduce((a, g) => a + span(Math.max(...g.items.map((i) => sizeOf(i).w)), 1), 0));
  const k = Math.min(0.34, Math.max(0.2, Math.min(...fits)), (height - top - bottom - need.reduce((a, r) => a + r.fixed, 0)) / need.reduce((a, r) => a + r.units, 0));
  out.k = k;
  let y = top;
  const splits = [];
  rows.forEach((row, line) => {
    const end = y + need[line].fixed + need[line].units * k;
    const zones = hang(out, row, sizeOf, { left, right, y, k, line });
    if (zones.length === 2) splits.push({ zones, y0: y + BOARD, y1: end });
    y = end;
  });
  // une cloison d'aplomb sur toute la hauteur, quand les deux rangées le permettent
  if (splits.length === 2) {
    const lo = Math.max(...splits.map((s) => s.zones[0].to)) + 3, hi = Math.min(...splits.map((s) => s.zones[1].from)) - 3;
    if (hi - lo >= EDGE - 2) for (const s of splits) s.zones[0].x1 = s.zones[1].x0 = (lo + hi) / 2;
  }
  out.rails = [];
  const at = [];
  rows.forEach((row, line) => { at.push(line ? at[line - 1] + need[line - 1].fixed + need[line - 1].units * k : top); });
  rows.forEach((row, line) => {
    const zones = splits.find((s) => s.zones[0].g === row[0])?.zones || [{ ...row[0], g: row[0], x0: left - 12, x1: right + 26 }];
    const y0 = at[line], end = y0 + need[line].fixed + need[line].units * k;
    for (const z of zones) {
      const s = shelfOf(z.g), half = zones.length > 1 ? EDGE / 2 : 0;
      const x0 = z.x0 + (z === zones[0] ? 0 : half), x1 = z.x1 - (z === zones[zones.length - 1] ? 0 : half);
      const lb = out.labels.find((l) => l.id === z.g.id);
      if (lb) lb.x = x0 + 12;
      out.rails.push({ x0, x1, y: y0 + LABEL });
      const box = s ? end - (s.id === 'shoes' ? Math.ceil(s.items.length / 2) * SHOE_ROW * k : ACC_ROW * k + 6) - BOARD : end;
      out.cells.push({ x0, x1, y0: y0 + BOARD, y1: box, led: 1 });
      if (s) stand(out, s, sizeOf, { x0, x1, y: box, k, line: line + 0.5, per: s.id === 'shoes' ? 2 : Math.max(3, s.items.length) });
    }
    if (zones.length > 1) out.posts.push({ x: zones[1].x0 - EDGE / 2, y0: y0 + BOARD, y1: end, inner: true });
  });
  return carcass(out, { x0: left - 12, x1: right + 26, y0: top, floor: y, k, drawer });
}

/**
 * La vue « Portant » de l'onglet Dressing. Tout le dressing : le même meuble que l'animation. Une seule
 * catégorie, ou un très grand dressing : une tringle par rangée, plus grande, avec toutes les pièces.
 * Renvoie la même chose que layoutCloset, et height.
 */
export function layoutRack(groups, sizeOf, { width }) {
  const shown = groups.filter((g) => g.items.length);
  const hung = shown.filter((g) => !g.shelf);
  if (hung.length > 1 && shown.every((g) => g.items.length <= Math.min(g.max, 11))) {
    const one = layoutCloset(shown, sizeOf, { width, height: 4000, top: TOP });
    const placed = new Set(one.slots.map((s) => s.id));
    if (shown.every((g) => g.items.every((i) => placed.has(i.id)))) return { ...one, height: Math.round(one.floor + EDGE + DRAWER + 40) };
  }
  const w = Math.min(width, 620);
  const left = (width - w) / 2 + 28, right = (width + w) / 2 - 42;
  const x0 = left - 12, x1 = right + 26;
  const out = empty();
  out.k = shown.length === 1 ? 0.46 : 0.38;
  let y = TOP;
  shown.forEach((g) => {
    if (g.shelf) {
      const per = w > 500 ? 4 : g.id === 'shoes' ? 2 : 3;
      y = stand(out, g, sizeOf, { x0, x1, y, k: Math.min(out.k * 1.25, (x1 - x0 - 20) / per / POINT[g.id]), line: out.slots.length, per }) + (g === shown[shown.length - 1] ? 0 : 0);
      return;
    }
    const foot = span(Math.max(...g.items.map((i) => sizeOf(i).w)), out.k);
    const per = Math.max(2, Math.floor((right - left - foot) / 22) + 1);
    for (let r = 0; r * per < g.items.length; r++) {
      const part = { ...g, label: r ? '' : g.label, items: g.items.slice(r * per, (r + 1) * per) };
      const [z] = hang(out, [part], sizeOf, { left, right, y, k: out.k, line: out.slots.length, most: 46 });
      out.cells.push({ x0, x1, y0: y + BOARD, y1: z.low + 22, led: 1 });
      y = z.low + 22;
    }
  });
  carcass(out, { x0, x1, y0: TOP, floor: y, k: out.k });
  return { ...out, height: Math.round(y + EDGE + DRAWER + 40) };
}

/** Pièce sous le doigt, en (x, y) dans le dressing. near(slot) → abscisse de son bord le plus proche de toi. */
export function pieceAt(slots, x, y, near = (s) => s.x + s.foot / 2) {
  const inside = (s) => (s.stand ? y > s.y - Math.max(s.h, 40) - 12 && y < s.y + 12 : y > s.y - 16 && y < s.y + s.drop + s.h + 14);
  const row = slots.filter(inside);
  const flat = row.filter((s) => s.stand && Math.abs(x - s.x) < s.foot / 2);
  if (flat.length) return flat[0];
  const hung = row.filter((s) => !s.stand).sort((a, b) => a.row - b.row || a.x - b.x);
  // accrochées, elles se cachent l'une l'autre : on touche la première dont le bord dépasse
  return hung.find((s) => x <= near(s) && x >= near(s) - s.foot * 1.25) || null;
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
