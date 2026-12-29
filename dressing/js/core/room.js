// La pièce du dressing, sans écran : quels meubles, où va chaque vêtement, et où regarde la caméra.
// Mesures en mètres : x le long du mur, y vers le fond (0 : la façade des meubles), z depuis le sol.
// Les meubles et leur lumière sont dans room/ (images) et core/room-shapes.js (volumes). Module pur, testé par tests/run.mjs.
import { clamp } from './closet.js';

/** Un module fait 1,50 m ; ses images ont été prises à 2,70 m, à 1,30 m du sol ; plafond à 2,60 m. */
export const ROOM = { bay: 1.5, far: 2.7, eye: 1.3, top: 2.6, deep: 0.58, front: 1.6, side: 0.018 };

/** Les meubles. rows : [bas, haut] de chaque compartiment, le mieux placé d'abord ; most : ce qu'un module peut recevoir. */
export const KINDS = {
  double: { rows: [[1.15, 2.128], [0.116, 1.118]], most: 12 },
  double2: { rows: [[1.15, 2.128], [0.116, 1.118]], most: 12 },
  haute: { rows: [[0.628, 2.128]], most: 9 },
  chaussures: { rows: [[1.06, 1.562], [1.592, 2.094], [0.508, 1.03]], most: 9, zoom: 1.13, mid: 1.3 },
  vitrine: { spots: [[0, 0.26, 1.04], [-0.42, 0.26, 0.92], [0.42, 0.26, 0.92], [-0.21, 0.12, 0.79], [0.21, 0.12, 0.79]], most: 5, zoom: 1.2, mid: 1.33 },
};
const WANT = { bottom: 'haute', dress: 'haute', shoes: 'chaussures', accessory: 'vitrine' };

/** Meuble la pièce : un module par rayon, un de plus quand il déborde. Les penderies alternent leur décor. */
export function furnish(groups) {
  const bays = [];
  let hung = 0;
  for (const g of groups) {
    const kind = WANT[g.id], most = KINDS[kind || 'double'].most, n = Math.max(1, Math.ceil(g.items.length / most)), each = Math.ceil(g.items.length / n);
    for (let i = 0; i < n; i++) bays.push({ kind: kind || (hung++ % 2 ? 'double2' : 'double'), group: g.id, label: g.label, items: g.items.slice(i * each, (i + 1) * each) });
  }
  return bays;
}

/** Une rangée de vêtements, côte à côte, centrée ; ils se recouvrent quand la place manque. Renvoie [{ x, k }]. */
function line(sizes, room, tall, most) {
  const high = Math.max(...sizes.map((s) => s.h));
  // un manteau reste plus long qu'un blouson, un peu moins qu'en vrai
  const ks = sizes.map((s) => Math.min(most, tall / high) * Math.pow(high / s.h, 0.3)), ws = sizes.map((s, i) => s.w * ks[i]);
  const n = sizes.length, sum = ws.reduce((a, w) => a + w, 0), xs = [];
  if (sum + 0.02 * (n - 1) <= room) {
    const gap = n > 1 ? Math.min(0.09, (room - sum) / (n - 1)) : 0;
    let x = -(sum + gap * (n - 1)) / 2;
    for (const w of ws) { xs.push(x + w / 2); x += w + gap; }
  } else {
    const a = -room / 2 + ws[0] / 2, step = (room / 2 - ws[n - 1] / 2 - a) / (n - 1);
    for (let i = 0; i < n; i++) xs.push(a + i * step);
  }
  return xs.map((x, i) => ({ x, k: ks[i] }));
}

/** Combien de paires par étagère, pour que l'ensemble reste équilibré. */
const SHOES = [[], [1, 0, 0], [1, 1, 0], [1, 1, 1], [2, 1, 1], [1, 2, 2], [2, 2, 2], [3, 2, 2], [2, 3, 3], [3, 3, 3]];

/**
 * Range les pièces d'un module. sizes : [{ w, h }] en mètres, comme vues dans la pièce.
 * Renvoie [{ x, y, z, k, row }] : le milieu de chaque pièce, son échelle, et le compartiment ; les premières passent devant.
 */
export function arrange(kind, sizes) {
  const { rows, spots } = KINDS[kind], n = sizes.length;
  if (!n) return [];
  if (kind === 'vitrine') return sizes.map((s, i) => { const [x, y, z] = spots[n === 2 ? i + 1 : i], k = Math.min(0.3 / s.w, 0.27 / s.h); return { x, y, z: z + (s.h * k) / 2, k, row: [z, 1.92] }; });
  if (kind === 'chaussures') {
    const per = SHOES[n], wide = Math.max(...per) > 2 ? 0.4 : 0.54, most = Math.max(...sizes.map((s) => s.w)), out = [];
    let i = 0;
    per.forEach((c, r) => { for (let j = 0; j < c; j++, i++) { const k = wide / most; out.push({ x: (j - (c - 1) / 2) * (c > 2 ? 0.46 : 0.66), y: 0.24, z: rows[r][0] + (sizes[i].h * k) / 2, k, row: rows[r] }); } });
    return out;
  }
  const up = rows.length > 1 ? Math.ceil(n / 2) : n, room = 1.35;
  return rows.flatMap((row, r) => {
    const part = r ? sizes.slice(up) : sizes.slice(0, up);
    if (!part.length) return [];
    const tall = (row[1] - row[0]) * (rows.length > 1 ? 0.83 : 0.8);
    // suspendus à la même ligne : le haut des pièces est aligné sous la lumière
    return line(part, room, tall, 1.3).map((p, i) => ({ ...p, y: 0.2 + i * 0.012, z: row[1] - (row[1] - row[0]) * 0.075 - (part[i].h * p.k) / 2, row }));
  });
}

/** Ce que voit l'écran : s, points par mètre sur la façade ; up, la hauteur (en mètres) qui tombe au milieu de l'écran. */
export function frame(W, H, { top = 0, low = 0 } = {}, kind) {
  const { zoom = 1, mid = 1.22 } = KINDS[kind] || {}, s = Math.max(H / 3.5, Math.min(W / 1.62, H / 3)) * zoom;
  return { s, up: mid + ((top - low) / 2) / s };
}

/** Un point de la pièce sur l'écran : [x, y, points par mètre à cette profondeur], en points depuis le coin en haut à gauche. */
export function project([x, y, z], { s, up, x: cx, far = ROOM.far }, W, H) {
  const t = far / (far + y);
  return [W / 2 + (x - cx) * t * s, H / 2 - (ROOM.eye + (z - ROOM.eye) * t - up) * s, s * t];
}

/** Le module où s'arrête la caméra lâchée en pos à la vitesse v (modules par seconde), partie du module from. */
export function rest(pos, v, from, count) {
  const go = pos + v * 0.14, to = Math.abs(go - from) > 0.18 ? from + Math.sign(go - from) * Math.max(1, Math.round(Math.abs(go - from))) : from;
  return clamp(to, 0, count - 1);
}
