// Mise en page d'une tenue « sur un mannequin invisible », à la bonne échelle.
// Toutes les pièces partagent la même unité (celle des modèles 3D dessinés par iso.js) :
// le haut tombe sur le bas, les chaussures sont au bout des jambes, la veste à côté, etc.
// Module pur (sans DOM) : utilisé par l'écran Aujourd'hui et par l'image de la notification.

/** Silhouette (en unités de vêtement) : épaules en 0, taille, longueur de jambe. */
export const BODY = { waist: 345, leg: 900 };

/**
 * Taille réelle d'une pièce dont on ne connaît que l'image (photo, chaussure, accessoire) :
 * hauteur (h) ou largeur (w) de la pièce elle-même, sans les marges de l'image.
 * Les modèles 3D des hauts et des bas donnent leur échelle exacte (voir iso.js › isoFrame).
 */
const TARGET = {
  tshirt: { h: 610 }, tank: { h: 560 }, longsleeve: { h: 640 }, polo: { h: 630 }, shirt: { h: 700 }, blouse: { h: 690 },
  turtleneck: { h: 700 }, sweater: { h: 640 }, hoodie: { h: 760 }, cardigan: { h: 650 }, vest: { h: 560 },
  jacket: { h: 690 }, bomber: { h: 650 }, overshirt: { h: 720 }, blazer: { h: 720 }, coat: { h: 930 }, puffer: { h: 760 }, parka: { h: 900 }, raincoat: { h: 800 },
  jeans: { h: 1035 }, pants: { h: 1035 }, widepants: { h: 1045 }, cargo: { h: 1035 }, joggers: { h: 1035 }, leggings: { h: 1035 },
  shorts: { h: 650 }, skirt: { h: 600 }, longskirt: { h: 900 }, dress: { h: 1050 }, longdress: { h: 1350 }, jumpsuit: { h: 1350 },
  sneaker: { w: 380 }, runner: { w: 380 }, loafer: { w: 370 }, derby: { w: 380 }, boot: { w: 380 }, tallboot: { w: 380 }, flat: { w: 360 }, heel: { w: 360 }, sandal: { w: 370 },
  cap: { w: 300 }, beanie: { w: 250 }, hat: { w: 380 }, scarf: { w: 300 }, gloves: { w: 290 }, sunglasses: { w: 270 }, belt: { w: 330 },
  watch: { w: 190 }, bag: { w: 420 }, backpack: { h: 480 }, tie: { h: 470 }, jewel: { w: 170 },
};
const FALLBACK = { top: { h: 640 }, outer: { h: 720 }, knit: { h: 650 }, bottom: { h: 1035 }, dress: { h: 1100 }, shoes: { w: 380 }, accessory: { w: 260 } };

/** Où se trouve la pièce dans l'image quand on ne la connaît pas encore (fraction de l'image). */
export function guessBox(kind) {
  if (kind === 'photo') return [0, 0, 1, 1];
  if (kind === 'mesh') return [0.17, 0.25, 0.85, 0.75];
  if (kind === 'svg') return [0.08, 0.08, 0.92, 0.92];
  return [0.15, 0.12, 0.85, 0.9];
}

/**
 * Place une pièce : à partir de sa mesure (boîte dans l'image, unité, point d'accroche),
 * renvoie le rectangle de l'image et celui du vêtement, en unités de vêtement.
 *  m = { ar, box: [x0, y0, x1, y1] (fractions), unit?: fraction de largeur d'image par unité, anchor?: [fx, fy] }
 */
function measureOf(m, item, cat) {
  const ar = m?.ar || 1;
  const box = m?.box || guessBox('iso');
  const [bx0, by0, bx1, by1] = box;
  let unit = m?.unit;
  if (!unit) {
    const t = TARGET[item.shape] || FALLBACK[cat] || FALLBACK.top;
    // fractions de la largeur de l'image (la hauteur de l'image vaut ar largeurs)
    unit = t.h ? ((by1 - by0) * ar) / t.h : (bx1 - bx0) / t.w;
  }
  const imgW = 1 / unit; // largeur de l'image en unités de vêtement
  const imgH = imgW * ar;
  const anchor = m?.anchor || null;
  return { imgW, imgH, box, anchor };
}

/** Taille d'une image et boîte du vêtement, en unités de vêtement (pour ranger le dressing à l'échelle). */
export const sizeUnits = (m, shape, cat) => measureOf(m, { shape }, cat);

function place(entry, ax, ay, mode = 'anchor') {
  // mode 'anchor' : le point d'accroche de la pièce va en (ax, ay)
  // mode 'top' : le milieu du haut du vêtement va en (ax, ay) ; 'center' : son centre
  const { imgW, imgH, box, anchor } = entry.m;
  const [bx0, by0, bx1, by1] = box;
  let fx, fy;
  if (mode === 'anchor' && anchor) [fx, fy] = anchor;
  else if (mode === 'anchor') [fx, fy] = [(bx0 + bx1) / 2, by0 + (by1 - by0) * entry.anchorDrop];
  else if (mode === 'center') [fx, fy] = [(bx0 + bx1) / 2, (by0 + by1) / 2];
  else [fx, fy] = [(bx0 + bx1) / 2, by0];
  const x = ax - fx * imgW;
  const y = ay - fy * imgH;
  entry.img = { x, y, w: imgW, h: imgH };
  entry.content = { x0: x + bx0 * imgW, y0: y + by0 * imgH, x1: x + bx1 * imgW, y1: y + by1 * imgH };
  return entry;
}

const widthOf = (e) => (e.m.box[2] - e.m.box[0]) * e.m.imgW;
const heightOf = (e) => (e.m.box[3] - e.m.box[1]) * e.m.imgH;

/**
 * Compose une tenue. `o` = { slots: { outer, knit, top, bottom, dress, shoes }, accessories, extras }.
 * `metricsOf(item)` renvoie la mesure de son image (voir measureOf) ou null.
 * Résultat : { pieces: [{ item, role, z, img, content }], bounds } en unités de vêtement.
 */
export function composeOutfit(o, metricsOf, shapeOf = (it) => it.shape) {
  const s = o?.slots || {};
  const make = (item, role, cat, anchorDrop) => (item ? { item, role, z: 0, anchorDrop, m: measureOf(metricsOf(item), { shape: shapeOf(item) }, cat) } : null);
  const main = make(s.knit || s.top || s.dress, s.knit ? 'knit' : s.top ? 'top' : 'dress', s.knit ? 'knit' : s.top ? 'top' : 'dress', 0.13);
  const inner = s.knit && s.top ? make(s.top, 'top', 'top', 0.13) : null;
  const outer = make(s.outer, 'outer', 'outer', 0.12);
  const bottom = s.dress && !s.top && !s.knit ? null : make(s.bottom, 'bottom', 'bottom', 0.06);
  const shoes = make(s.shoes, 'shoes', 'shoes', 0);
  const pieces = [];

  const wMain = main ? widthOf(main) : 560;
  if (main) pieces.push(Object.assign(place(main, 0, 0), { z: 4 }));
  if (inner) {
    place(inner, wMain * 0.44, -28);
    // photos (sans point d'accroche) : le bas du haut du dessous ne dépasse pas sous le pull
    const over = inner.m.anchor || main.m.anchor ? 0 : inner.content.y1 - (main.content.y1 - 50);
    if (over > 0) place(inner, wMain * 0.44, -28 - Math.min(over, 90));
    pieces.push(Object.assign(inner, { z: 3 }));
  }
  if (outer) pieces.push(Object.assign(place(outer, -wMain * 0.56, -14), { z: 1 }));
  if (bottom) pieces.push(Object.assign(place(bottom, 0, BODY.waist), { z: 2 }));
  if (shoes) {
    const h = heightOf(shoes);
    pieces.push(Object.assign(place(shoes, 10, BODY.waist + BODY.leg - h * 0.3, 'top'), { z: 5 }));
  }

  // Accessoires et pièces en plus : de part et d'autre des jambes, sous les hauts
  const legHalf = bottom ? widthOf(bottom) / 2 : wMain * 0.35;
  const startR = Math.max(inner ? inner.content.y1 : main ? main.content.y1 : BODY.waist, BODY.waist) + 50;
  const startL = Math.max(outer ? outer.content.y1 : main ? main.content.y1 : BODY.waist, BODY.waist) + 50;
  const cursor = { r: startR, l: startL };
  const side = [...(o?.accessories || []).map((a) => make(a, 'accessory', 'accessory', 0)), ...(o?.extras || []).map((a) => make(a, 'extra', a.category, 0.1))].filter(Boolean);
  side.forEach((e) => {
    const right = cursor.r <= cursor.l;
    const k = right ? 'r' : 'l';
    const w = widthOf(e), h = heightOf(e);
    const cx = (right ? 1 : -1) * (legHalf + 70 + w / 2);
    place(e, cx, cursor[k] + h / 2, 'center');
    e.z = 6;
    cursor[k] += h + 60;
    pieces.push(e);
  });

  return { pieces, bounds: boundsOf(pieces) };
}

/** Rectangle qui contient toutes les pièces posées. */
const boundsOf = (pieces) =>
  pieces.reduce(
    (b, p) => ({ x0: Math.min(b.x0, p.content.x0), y0: Math.min(b.y0, p.content.y0), x1: Math.max(b.x1, p.content.x1), y1: Math.max(b.y1, p.content.y1) }),
    { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
  );

/**
 * La tenue en rang, pour un widget large : veste, pull, haut, bas puis chaussures côte à côte, à la
 * même échelle et sans se cacher. Les accessoires se rangent au-dessus des chaussures.
 */
export function composeLineup(o, metricsOf, shapeOf = (it) => it.shape) {
  const s = o?.slots || {};
  const GAP = 46;
  const make = (item, role, cat) => (item ? { item, role, z: 0, anchorDrop: 0, m: measureOf(metricsOf(item), { shape: shapeOf(item) }, cat) } : null);
  const row = [make(s.outer, 'outer', 'outer'), make(s.knit, 'knit', 'knit'), make(s.top, 'top', 'top'), make(s.dress, 'dress', 'dress'), make(s.bottom, 'bottom', 'bottom')].filter(Boolean);
  const last = [...(o?.accessories || []).map((a) => make(a, 'accessory', 'accessory')), make(s.shoes, 'shoes', 'shoes')].filter(Boolean);
  // posées à part, les chaussures sont un peu agrandies : à l'échelle, elles seraient trop petites dans un widget
  for (const e of last) if (e.role === 'shoes') e.m = { ...e.m, imgW: e.m.imgW * 1.22, imgH: e.m.imgH * 1.22 };
  const tall = Math.max(0, ...row.map(heightOf));
  const pieces = [];
  let x = 0;
  for (const e of row) {
    const w = widthOf(e);
    pieces.push(place(e, x + w / 2, 0, 'center'));
    x += w + GAP;
  }
  if (last.length) {
    // en bas, au niveau de l'ourlet ; seules, au milieu
    const w = Math.max(...last.map(widthOf));
    const h = last.reduce((a, e) => a + heightOf(e), 0) + GAP * (last.length - 1);
    let y = row.length && last.length === 1 ? Math.max(tall / 2 - h, -h / 2) : -h / 2;
    for (const e of last) {
      pieces.push(place(e, x + w / 2, y + heightOf(e) / 2, 'center'));
      y += heightOf(e) + GAP;
    }
  }
  pieces.forEach((p, i) => (p.z = i));
  return { pieces, bounds: boundsOf(pieces) };
}

/** Cadre de la silhouette étroite : débord de la veste et demi-largeur (unités de vêtement). */
const FIGURE = { peek: 105, half: 385 };

/**
 * La tenue en silhouette étroite, pour les petites colonnes de la semaine : la veste derrière, le
 * haut visible, le bas et les chaussures. Le cadre est fixe : tous les jours sont à la même échelle.
 */
export function composeFigure(o, metricsOf, shapeOf = (it) => it.shape) {
  const s = o?.slots || {};
  const slim = { slots: { knit: s.knit, top: s.knit ? null : s.top, dress: s.dress, bottom: s.bottom, shoes: s.shoes, outer: s.outer } };
  const comp = composeOutfit(slim, metricsOf, shapeOf);
  const outer = comp.pieces.find((p) => p.role === 'outer');
  const main = comp.pieces.find((p) => ['knit', 'top', 'dress'].includes(p.role));
  if (outer && main) {
    // la veste dépasse seulement d'un côté, juste assez pour qu'on la reconnaisse
    const dx = main.content.x0 - FIGURE.peek - outer.content.x0;
    outer.img.x += dx;
    outer.content.x0 += dx;
    outer.content.x1 += dx;
  }
  const b = comp.pieces.length ? boundsOf(comp.pieces) : { x0: 0, x1: 0 };
  const mid = (b.x0 + b.x1) / 2;
  return { pieces: comp.pieces, bounds: { x0: mid - FIGURE.half, x1: mid + FIGURE.half, y0: -110, y1: 1330 } };
}

/**
 * Cadre la composition dans un rectangle W × H (pixels, ou 100 × 100·H/W pour des %),
 * avec une marge. Renvoie les pièces avec { left, top, width, height } de leur image.
 */
export function fitComposition(comp, W, H, { pad = 0.07, padBottom } = {}) {
  const { bounds: b, pieces } = comp;
  if (!pieces.length || !isFinite(b.x0)) return [];
  const px = W * pad, pt = W * pad, pb = W * (padBottom ?? pad);
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const k = Math.min((W - 2 * px) / bw, (H - pt - pb) / bh);
  const ox = (W - bw * k) / 2 - b.x0 * k;
  const oy = pt + (H - pt - pb - bh * k) / 2 - b.y0 * k;
  return pieces.map((p) => ({ ...p, left: ox + p.img.x * k, top: oy + p.img.y * k, width: p.img.w * k, height: p.img.h * k, scale: k }));
}
