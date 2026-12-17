// Modèles 3D isométriques des vêtements : une silhouette reconstruite (dépliée), épurée,
// extrudée et éclairée doucement, à la manière des illustrations produit d'Apple.
// Tout est dessiné sur l'appareil, sans téléchargement.

import { TYPES } from './taxonomy.js';
import { MESH_OF_TYPE } from './mesh-types.js';

// Vue 3/4 douce (20°) : plus « produit » qu'une isométrie stricte à 30°.
const ANG = (20 * Math.PI) / 180;
const A = Math.cos(ANG);
const B = Math.sin(ANG);

/* ---------------- Couleurs ---------------- */

function rgb(hex) {
  const h = String(hex || '#8e8e93').replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
const css = ([r, g, b], a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
/** Éclaircit (t > 0) ou assombrit (t < 0) une couleur. */
function tone(hex, t, a = 1) {
  const c = rgb(hex);
  const k = Math.abs(t);
  const to = t > 0 ? 255 : 0;
  return css(c.map((v) => v + (to - v) * k), a);
}
const lum = (hex) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** Version du rendu : les modèles plus anciens sont recréés automatiquement. */
export const ISO_VERSION = 5;

/** Modèles 3D de chaussures (refaits entièrement en v5). */
const SHOE_MODELS = new Set(['sneaker', 'runner', 'loafer', 'derby', 'oxford', 'boot', 'chelsea', 'espadrille']);

/** Le modèle enregistré d'une pièce date-t-il d'un rendu plus ancien qui a changé pour elle ? */
export function isoOutdated(item) {
  const v = item?.isoV || 1;
  if (v >= ISO_VERSION) return false;
  if (v < 2) return true;
  const sp = isoSpecFor(item);
  // v3 : nouvelle capuche
  if (v < 3 && sp?.collar === 'hood') return true;
  // v5 : toutes les chaussures refaites (forme, semelle, coutures, laçage, matières)
  if (sp?.kind === 'mesh' && SHOE_MODELS.has(sp.model)) return true;
  if (v >= 4) return false;
  // v4 : manteaux et coupe-vent bien distincts
  return sp?.kind !== 'mesh' && !!TYPE_LOOK[item?.type];
}

/* ---------------- Spécification ---------------- */

const SHAPE_SPEC = {
  tshirt: { kind: 'top', sleeves: 'short', collar: 'crew', length: 500 },
  longsleeve: { kind: 'top', sleeves: 'long', collar: 'crew', length: 520, cuffs: 'rib' },
  polo: { kind: 'top', sleeves: 'short', collar: 'polo', opening: 'placket', buttons: 2, length: 500 },
  shirt: { kind: 'top', sleeves: 'long', collar: 'shirt', opening: 'buttons', cuffs: 'shirt', length: 560 },
  blouse: { kind: 'top', sleeves: 'long', collar: 'shirt', opening: 'buttons', cuffs: 'shirt', length: 540 },
  turtleneck: { kind: 'top', sleeves: 'long', collar: 'turtle', cuffs: 'rib', hem: 'rib', length: 520 },
  sweater: { kind: 'top', sleeves: 'long', collar: 'crew', cuffs: 'rib', hem: 'rib', length: 500 },
  hoodie: { kind: 'top', sleeves: 'long', collar: 'hood', cuffs: 'rib', hem: 'rib', pockets: ['kangaroo'], length: 520, fit: 'boxy' },
  cardigan: { kind: 'top', sleeves: 'long', collar: 'crew', opening: 'buttons', cuffs: 'rib', hem: 'rib', length: 520 },
  jacket: { kind: 'outer', sleeves: 'long', collar: 'jacket', opening: 'zip', cuffs: 'button', pockets: ['slant'], length: 480 },
  bomber: { kind: 'outer', sleeves: 'long', collar: 'crew', opening: 'zip', cuffs: 'rib', hem: 'rib', pockets: ['slant'], length: 470, fit: 'boxy' },
  overshirt: { kind: 'outer', sleeves: 'long', collar: 'shirt', opening: 'buttons', cuffs: 'shirt', pockets: ['chest-flap2'], length: 540 },
  coat: { kind: 'outer', sleeves: 'long', collar: 'jacket', opening: 'buttons', buttons: 4, pockets: ['welt'], length: 740 },
  puffer: { kind: 'outer', sleeves: 'long', collar: 'funnel', opening: 'zip', cuffs: 'elastic', quilted: true, length: 520, fit: 'boxy' },
  parka: { kind: 'outer', sleeves: 'long', collar: 'hood', opening: 'zip', cuffs: 'elastic', pockets: ['flap'], length: 640 },
  raincoat: { kind: 'outer', sleeves: 'long', collar: 'hood', opening: 'zip', cuffs: 'elastic', hem: 'elastic', length: 520, finish: 'nylon' },
  jeans: { kind: 'bottom', waist: 'jeans', leg: 'straight' },
  pants: { kind: 'bottom', waist: 'trouser', leg: 'straight', crease: true },
  widepants: { kind: 'bottom', waist: 'trouser', leg: 'wide' },
  cargo: { kind: 'bottom', waist: 'trouser', leg: 'straight', cargo: true },
  joggers: { kind: 'bottom', waist: 'drawstring', leg: 'tapered', legCuffs: true },
  shorts: { kind: 'bottom', waist: 'trouser', leg: 'straight', length: 520 },
};

/**
 * Caractère propre à un type, appliqué après l'analyse de la photo, pour qu'on reconnaisse la pièce
 * d'un coup d'œil : un manteau est épais et mat, un coupe-vent fin, brillant et resserré.
 */
const TYPE_LOOK = {
  Manteau: (sp) => ({ depth: Math.max(sp.depth || 0, 38), finish: !sp.finish || sp.finish === 'nylon' ? 'matte' : sp.finish, gather: false }),
  Parka: (sp) => ({ depth: Math.max(sp.depth || 0, 34), finish: sp.finish === 'nylon' ? 'matte' : sp.finish }),
  Doudoune: (sp) => ({ depth: Math.max(sp.depth || 0, 40) }),
  'Coupe-vent': (sp) => ({ depth: 12, finish: !sp.finish || sp.finish === 'nylon' ? 'nylon' : sp.finish, crinkle: true, gather: sp.hem !== 'plain', hem: sp.hem === 'plain' ? 'plain' : 'elastic', cuffs: sp.cuffs && sp.cuffs !== 'plain' ? sp.cuffs : 'elastic' }),
};

function refine(item, spec) {
  const look = TYPE_LOOK[item?.type];
  const sp = look ? { ...spec, ...look(spec) } : spec;
  // fermeture sous une patte à pressions (dite dans la fiche ou les notes)
  if (sp.kind === 'outer' && !sp.placket && /patte|pressions?\b|rabat de fermeture/i.test(item?.notes || '')) sp.placket = 'snaps';
  if (sp.placket === 'snaps' && sp.collar === 'hood' && sp.stand !== false) sp.stand = true;
  return sp;
}

/** Spécification du modèle d'une pièce (type + couleurs + réglages enregistrés). Null si non géré. */
export function isoSpecFor(item) {
  const shape = TYPES[item?.type]?.shape;
  const model = item?.mesh?.model || MESH_OF_TYPE[item?.type];
  if (model && !item?.isoSpec) {
    const sp = { kind: 'mesh', model, color: item?.colors?.[0]?.hex || '#8e8e93', color2: item?.colors?.[1]?.hex || null, leather: /Cuir/i.test(item?.material || ''), suede: /Daim/i.test(item?.material || '') };
    // détails d'une référence connue (semelle, lacets, logo…) : la 2e couleur est alors celle du logo
    return item?.mesh ? { ...sp, color2: null, ...item.mesh, model } : sp;
  }
  const base = SHAPE_SPEC[shape];
  if (!base && !item?.isoSpec) return null;
  const colors = item?.colors || [];
  const spec = { color: colors[0]?.hex || '#8e8e93', ...base };
  if (item?.pattern === 'Rayé' && colors[1]) spec.stripes = { color: colors[1].hex };
  if (/Denim/i.test(item?.material || '') || shape === 'jeans') spec.finish = 'denim';
  if (/Cuir/i.test(item?.material || '')) spec.finish = 'leather';
  return refine(item, { ...spec, ...(item?.isoSpec || {}) });
}

/* ---------------- Géométrie ---------------- */

class Shape {
  constructor() {
    this.p = new Path2D();
    this.pts = [];
  }
  m(x, y) { this.p.moveTo(x, y); this.pts.push([x, y]); return this; }
  l(x, y) { this.p.lineTo(x, y); this.pts.push([x, y]); return this; }
  q(cx, cy, x, y) { this.p.quadraticCurveTo(cx, cy, x, y); this.pts.push([cx, cy], [x, y]); return this; }
  c(a, b, c, d, x, y) { this.p.bezierCurveTo(a, b, c, d, x, y); this.pts.push([a, b], [c, d], [x, y]); return this; }
  z() { this.p.closePath(); return this; }
}

const poly = (pts, smooth = 0) => {
  const s = new Shape();
  if (!smooth) {
    pts.forEach(([x, y], i) => (i ? s.l(x, y) : s.m(x, y)));
    return s.z();
  }
  // coins arrondis
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const len0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), len2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const a = lerp(p1, p0, Math.min(0.45, smooth / Math.max(1, len0)));
    const b = lerp(p1, p2, Math.min(0.45, smooth / Math.max(1, len2)));
    if (i === 0) s.m(...a);
    else s.l(...a);
    s.q(p1[0], p1[1], b[0], b[1]);
  }
  void mid;
  return s.z();
};

const FIT = {
  slim: { sh: 400, bw: 360 },
  regular: { sh: 430, bw: 392 },
  boxy: { sh: 470, bw: 440 },
};

function buildTop(sp) {
  const cx = 300;
  const fit = FIT[sp.fit || (sp.kind === 'outer' ? 'boxy' : 'regular')] || FIT.regular;
  const outer = sp.kind === 'outer';
  const sh = fit.sh + (outer ? 16 : 0);
  const bw = fit.bw + (outer ? 16 : 0);
  const L = sp.length || 520;
  const neckW = sp.collar === 'hood' ? 150 : 140;
  const neckD = sp.collar === 'crew' || sp.collar === 'turtle' ? 36 : 54;
  const sy = 30;
  const arm = sp.sleeves === 'short' ? 170 : 196;
  const S = [cx - sh / 2, sy], Ar = [cx - bw / 2, sy + arm];
  const hemIn = sp.hem === 'elastic' || sp.hem === 'rib' ? 10 : 0;
  const parts = [];
  const sleeves = [];
  for (const side of [-1, 1]) {
    const Sx = cx + (side * sh) / 2, Ax = cx + (side * bw) / 2;
    let pts;
    if (sp.sleeves === 'short') {
      const ang = (36 * Math.PI) / 180, len = 160, w = 140;
      const d = [side * Math.sin(ang), Math.cos(ang)];
      const n = [-side * Math.cos(ang), Math.sin(ang)];
      const C1 = [Sx + d[0] * len, sy + d[1] * len];
      const C2 = [C1[0] + n[0] * w, C1[1] + n[1] * w];
      pts = [[Sx, sy], C1, C2, [Ax, sy + arm]];
      sleeves.push({ side, end: [C1, C2], dir: d, n });
    } else {
      const ang = ((outer ? 11 : 9) * Math.PI) / 180, len = L * 0.98 + (outer ? 10 : 0), w = outer ? 104 : 94;
      const d = [side * Math.sin(ang), Math.cos(ang)];
      const n = [-side * Math.cos(ang), Math.sin(ang)];
      const C1 = [Sx + d[0] * len, sy + d[1] * len];
      const C2 = [C1[0] + n[0] * w, C1[1] + n[1] * w];
      if (sp.gather) {
        // manche bouffante resserrée au poignet élastique
        const A2 = [Ax, sy + arm];
        const k = 52 / Math.hypot(A2[0] - C2[0], A2[1] - C2[1]);
        const B1 = [Sx + d[0] * (len - 52) - n[0] * 8, sy + d[1] * (len - 52) - n[1] * 8];
        const B2 = [C2[0] + (A2[0] - C2[0]) * k + n[0] * 8, C2[1] + (A2[1] - C2[1]) * k + n[1] * 8];
        const E1 = [C1[0] + n[0] * w * 0.13, C1[1] + n[1] * w * 0.13], E2 = [C1[0] + n[0] * w * 0.87, C1[1] + n[1] * w * 0.87];
        pts = [[Sx, sy], [Sx + d[0] * 40 + side * 8, sy + 40], B1, E1, E2, B2, A2];
        sleeves.push({ side, end: [E1, E2], dir: d, n });
      } else {
        pts = [[Sx, sy], [Sx + d[0] * 40 + side * 8, sy + 40], C1, C2, [Ax, sy + arm]];
        sleeves.push({ side, end: [C1, C2], dir: d, n });
      }
    }
    parts.push({ role: 'sleeve', side, shape: poly(pts, 18) });
  }
  // blouson : le corps gonfle au-dessus d'un bas élastique resserré
  const hemPts = (side) => (sp.gather ? [[cx + side * (bw / 2 + 8), L - 84], [cx + side * (bw / 2 - 30), L]] : [[cx + side * (bw / 2 - hemIn), L]]);
  const body = poly(
    [
      [cx - neckW / 2, 0],
      [cx - sh / 2, sy],
      [cx - bw / 2, sy + arm],
      ...hemPts(-1),
      ...hemPts(1).reverse(),
      [cx + bw / 2, sy + arm],
      [cx + sh / 2, sy],
      [cx + neckW / 2, 0],
    ],
    sp.gather ? 22 : 14,
  );
  parts.push({ role: 'body', shape: body });
  let hood = null;
  if (sp.collar === 'hood') {
    // capuche baissée : posée derrière la nuque, large et basse, d'une épaule à l'autre
    hood = new Shape()
      .m(cx - neckW / 2 - 58, 40)
      .c(cx - neckW / 2 - 84, -2, cx - 92, -58, cx - 10, -64)
      .q(cx, -65, cx + 10, -64)
      .c(cx + 92, -58, cx + neckW / 2 + 84, -2, cx + neckW / 2 + 58, 40)
      .z();
  }
  return { cx, sh, bw, L, neckW, neckD, sy, arm, parts, sleeves, hood };
}

function buildBottom(sp) {
  const cx = 300;
  const L = sp.length || 900;
  const ww = 176, hip = 198, crotch = 310;
  const hemW = sp.leg === 'wide' ? 200 : sp.leg === 'tapered' ? 136 : 166;
  const flare = sp.leg === 'wide' ? 14 : sp.leg === 'tapered' ? -26 : 0;
  const legs = [];
  for (const side of [-1, 1]) {
    const outTop = [cx + side * hip, 220];
    const outHem = [cx + side * (hip + flare), L];
    const inHem = [outHem[0] - side * hemW, L];
    legs.push({ side, outHem, inHem });
  }
  const s = poly(
    [
      [cx - ww, 0],
      [cx - hip, 200],
      legs[0].outHem,
      legs[0].inHem,
      [cx, crotch],
      legs[1].inHem,
      legs[1].outHem,
      [cx + hip, 200],
      [cx + ww, 0],
    ],
    12,
  );
  return { cx, L, ww, hip, crotch, legs, parts: [{ role: 'body', shape: s }] };
}

/* ---------------- Rendu ---------------- */

const line = (g, pts, w, col, dash) => {
  g.save();
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineWidth = w;
  g.strokeStyle = col;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (dash) g.setLineDash(dash);
  g.stroke();
  g.restore();
};
const curve = (g, a, c, b, w, col, dash) => {
  g.save();
  g.beginPath();
  g.moveTo(...a);
  g.quadraticCurveTo(...c, ...b);
  g.lineWidth = w;
  g.strokeStyle = col;
  g.lineCap = 'round';
  if (dash) g.setLineDash(dash);
  g.stroke();
  g.restore();
};
const dot = (g, x, y, r, col, ring) => {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = col;
  g.fill();
  if (ring) {
    g.lineWidth = 1.2;
    g.strokeStyle = ring;
    g.stroke();
  }
  g.restore();
};
const fillShape = (g, shape, fill, stroke, w = 1.6) => {
  g.fillStyle = fill;
  g.fill(shape.p);
  if (stroke) {
    g.lineWidth = w;
    g.strokeStyle = stroke;
    g.lineJoin = 'round';
    g.stroke(shape.p);
  }
};

function button(g, x, y, r, sp) {
  const c = sp.buttonColor || (lum(sp.color) > 0.6 ? '#f4f3ef' : tone(sp.color, -0.35));
  dot(g, x, y, r, c, tone(sp.color, -0.3, 0.5));
  dot(g, x - r * 0.25, y - r * 0.25, r * 0.35, 'rgba(255,255,255,0.35)');
}

function zip(g, x, y0, y1, sp, pull = true) {
  const metal = sp.trim || (lum(sp.color) > 0.45 ? '#b9bcc2' : '#d4d6db');
  line(g, [[x, y0], [x, y1]], 5, tone(sp.color, -0.32));
  line(g, [[x, y0], [x, y1]], 2.2, metal);
  if (pull) {
    g.save();
    g.fillStyle = sp.pullColor || metal;
    g.beginPath();
    g.roundRect(x - 5, y0 + 10, 10, 30, 4);
    g.fill();
    g.restore();
  }
}

/** Bouton-pression : anneau sombre et reflet, sur une patte. */
function snap(g, x, y, sp) {
  dot(g, x, y, 7.5, tone(sp.color, -0.45), tone(sp.color, 0.25, 0.5));
  dot(g, x, y, 3.6, tone(sp.color, 0.18));
  dot(g, x - 2.2, y - 2.2, 1.6, 'rgba(255,255,255,0.45)');
}

/** Patte de boutonnage à pressions qui cache la fermeture éclair (manteau, parka). */
function snapPlacket(g, geo, sp) {
  const { cx, L } = geo;
  const top = sp.stand ? -34 : geo.neckD - 6;
  const x0 = cx - 8, x1 = cx + 42;
  const shp = poly([[x0, top], [x1, top + 6], [x1, L - 2], [x0, L - 2]], 6);
  g.save();
  g.translate(3, 2);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fill(shp.p);
  g.restore();
  fillShape(g, shp, tone(sp.color, 0.035), tone(sp.color, -0.32, 0.6), 1.3);
  const stitch = tone(sp.color, lum(sp.color) < 0.3 ? 0.22 : -0.25, 0.55);
  line(g, [[x1 - 6, top + 14], [x1 - 6, L - 10]], 1, stitch, [5, 4]);
  line(g, [[x0 + 5, top + 14], [x0 + 5, L - 10]], 1, stitch, [5, 4]);
  const n = Math.max(4, Math.round((L - top) / 105));
  for (let i = 0; i < n; i++) snap(g, (x0 + x1) / 2 + 2, top + 30 + ((L - top - 70) * i) / (n - 1), sp);
}

function drawTopDetails(g, geo, sp) {
  const { cx, L, neckW, neckD, sy, arm, bw } = geo;
  const seam = tone(sp.color, -0.28, 0.55);
  const soft = tone(sp.color, -0.2, 0.35);
  const NL = [cx - neckW / 2, 0], NR = [cx + neckW / 2, 0];
  // intérieur de l'encolure
  const inside = sp.lining || tone(sp.color, -0.42);
  if (sp.collar !== 'hood' && sp.collar !== 'turtle' && sp.collar !== 'funnel') {
    g.save();
    g.beginPath();
    g.moveTo(...NL);
    g.quadraticCurveTo(cx, 16, ...NR);
    g.quadraticCurveTo(cx, neckD * 2 - 6, ...NL);
    g.fillStyle = inside;
    g.fill();
    if (sp.label) {
      g.fillStyle = sp.label;
      g.beginPath();
      g.roundRect(cx - 14, 14, 28, 16, 3);
      g.fill();
    }
    g.restore();
  }
  // poignets
  for (const s of geo.sleeves) {
    const [C1, C2] = s.end;
    const h = sp.cuffs === 'shirt' ? 48 : sp.cuffs === 'rib' ? 40 : sp.cuffs === 'button' ? 34 : sp.cuffs === 'elastic' ? 26 : sp.cuffs === 'zip' ? 0 : 0;
    if (h) {
      const up = [-s.dir[0] * h, -s.dir[1] * h];
      const a = [C1[0] + up[0], C1[1] + up[1]], b = [C2[0] + up[0], C2[1] + up[1]];
      line(g, [a, b], 1.6, seam);
      if (sp.cuffs === 'button' || sp.cuffs === 'shirt') button(g, (a[0] + C2[0]) / 2 + (C2[0] - C1[0]) * 0.2, (a[1] + C2[1]) / 2, 5.5, sp);
      if (sp.cuffs === 'elastic' || sp.cuffs === 'rib') {
        for (let t = 0.12; t < 0.92; t += sp.gather ? 0.1 : 0.14) {
          const p = [C1[0] + (C2[0] - C1[0]) * t, C1[1] + (C2[1] - C1[1]) * t];
          line(g, [p, [p[0] + up[0] * 0.7, p[1] + up[1] * 0.7]], 1, soft);
        }
      }
    }
    if (sp.cuffs === 'zip') {
      const t = 0.2;
      const p = [C1[0] + (C2[0] - C1[0]) * t, C1[1] + (C2[1] - C1[1]) * t];
      zip(g, p[0], p[1] - 90, p[1] - 4, { ...sp }, false);
    }
  }
  // ourlet
  if (sp.hem === 'rib' || sp.hem === 'elastic' || sp.hem === 'band') {
    const hh = sp.hem === 'band' ? 40 : 36;
    const x0 = cx - bw / 2 + (sp.gather ? 20 : 10), x1 = cx + bw / 2 - (sp.gather ? 20 : 10);
    line(g, [[x0 - 2, L - hh], [x1 + 2, L - hh]], 1.6, seam);
    if (sp.hem !== 'band' && sp.gather) {
      // fronces serrées de l'élastique
      for (let x = x0 + 10; x < x1 - 6; x += 15) {
        const xb = cx + (x - cx) * ((bw / 2 - 34) / (bw / 2 - 20));
        line(g, [[x, L - hh + 5], [xb, L - 5]], 1.1, soft);
      }
    } else if (sp.hem !== 'band')
      for (let x = x0 + 16; x < x1 - 8; x += sp.hem === 'rib' ? 14 : 30) line(g, [[x, L - hh + 6], [x, L - 6]], 1, soft);
    if (sp.hem === 'band') {
      button(g, x0 + 30, L - hh / 2, 6, sp);
      button(g, x1 - 30, L - hh / 2, 6, sp);
    }
  }
  // empiècements
  if (sp.yoke) line(g, [[cx - bw / 2 + 2, sy + 100], [cx + bw / 2 - 2, sy + 100]], 1.6, seam);
  if (sp.trucker) {
    for (const s of [-1, 1]) {
      line(g, [[cx + s * (bw / 2 - 2), 120], [cx + s * 70, 150], [cx + s * 26, 140]], 1.6, seam);
      line(g, [[cx + s * 66, 152], [cx + s * 70, L - 50]], 1.4, seam);
      line(g, [[cx + s * 150, 150], [cx + s * 156, L - 50]], 1.4, seam);
    }
  }
  // poches
  for (const p of sp.pockets || []) {
    if (p === 'chest') {
      const x = cx + 54, y = 150;
      g.save();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 92, y);
      g.lineTo(x + 92, y + 92);
      g.lineTo(x + 46, y + 106);
      g.lineTo(x, y + 92);
      g.closePath();
      g.lineWidth = 1.6;
      g.strokeStyle = seam;
      g.stroke();
      g.restore();
    }
    if (p === 'chest-flap2') {
      for (const s of [-1, 1]) {
        const x0 = cx + s * 40, x1 = cx + s * 150;
        const a = Math.min(x0, x1), b = Math.max(x0, x1);
        g.save();
        g.beginPath();
        g.moveTo(a, 156);
        g.lineTo(b, 156);
        g.lineTo(b, 190);
        g.lineTo((a + b) / 2, 204);
        g.lineTo(a, 190);
        g.closePath();
        g.fillStyle = tone(sp.color, -0.06);
        g.fill();
        g.lineWidth = 1.6;
        g.strokeStyle = seam;
        g.stroke();
        g.restore();
        button(g, (a + b) / 2, 192, 6, sp);
      }
    }
    if (p === 'slant' || p === 'welt' || p === 'flap') {
      for (const s of [-1, 1]) {
        const xo = cx + s * (bw / 2 - 46), xi = cx + s * (bw / 2 - 92);
        if (p === 'slant') line(g, [[xi, L - 210], [xo, L - 110]], 2.2, seam);
        if (p === 'welt') line(g, [[xi - s * 10, L - 220], [xo, L - 236]], 2.6, seam);
        if (p === 'flap') {
          g.save();
          g.beginPath();
          const a = Math.min(xi, xo) - 10, b = Math.max(xi, xo) + 10;
          g.roundRect(a, L - 250, b - a, 40, 6);
          g.fillStyle = tone(sp.color, -0.05);
          g.fill();
          g.lineWidth = 1.4;
          g.strokeStyle = seam;
          g.stroke();
          g.restore();
        }
      }
    }
    if (p === 'kangaroo') {
      g.save();
      g.beginPath();
      g.moveTo(cx - 120, L - 190);
      g.lineTo(cx + 120, L - 190);
      g.lineTo(cx + 150, L - 60);
      g.lineTo(cx - 150, L - 60);
      g.closePath();
      g.lineWidth = 1.6;
      g.strokeStyle = seam;
      g.stroke();
      g.restore();
    }
  }
  // fermetures
  if (sp.opening === 'zip' && sp.placket !== 'snaps') zip(g, cx, neckD - 4, L - 2, sp);
  if (sp.opening === 'zip-quarter') {
    line(g, [[cx, 6], [cx, 190]], 1.6, seam);
    zip(g, cx, 6, 186, sp);
  }
  if (sp.opening === 'buttons' || sp.opening === 'placket') {
    const end = sp.opening === 'placket' ? 170 : L - 20;
    line(g, [[cx - 13, neckD - 6], [cx - 13, end]], 1.4, seam);
    line(g, [[cx + 13, neckD - 6], [cx + 13, end]], 1.4, seam);
    if (sp.opening === 'placket') line(g, [[cx - 13, end], [cx + 13, end]], 1.4, seam);
    const n = sp.buttons || (sp.opening === 'placket' ? 2 : 6);
    for (let i = 0; i < n; i++) {
      const y = neckD + 18 + ((end - neckD - 40) * i) / Math.max(1, n - 1);
      button(g, cx, sp.opening === 'placket' ? neckD + 30 + i * 52 : y, sp.kind === 'outer' ? 7 : 5.5, sp);
    }
  }
  // logo brodé
  if (sp.logo) {
    const x = cx + 96, y = sp.kind === 'outer' ? 150 : 132;
    g.save();
    g.fillStyle = sp.logo;
    g.beginPath();
    g.ellipse(x, y, 7, 9, 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillRect(x - 1.2, y - 16, 2.4, 10);
    g.restore();
  }
  // matelassage
  if (sp.quilted) for (let y = 110; y < L - 20; y += 70) line(g, [[cx - bw / 2 + 4, y], [cx + bw / 2 - 4, y]], 1.6, seam);
}

function drawCollar(g, geo, sp) {
  const { cx, neckW, neckD } = geo;
  const col = sp.collarColor || sp.color;
  const edge = tone(col, -0.3, 0.6);
  if (sp.collar === 'crew') {
    g.save();
    g.beginPath();
    g.moveTo(cx - neckW / 2, 0);
    g.quadraticCurveTo(cx, neckD * 2 - 6, cx + neckW / 2, 0);
    g.lineWidth = 16;
    g.strokeStyle = tone(col, -0.05);
    g.stroke();
    g.lineWidth = 1.3;
    g.strokeStyle = edge;
    g.beginPath();
    g.moveTo(cx - neckW / 2 - 7, 3);
    g.quadraticCurveTo(cx, neckD * 2 + 10, cx + neckW / 2 + 7, 3);
    g.stroke();
    g.restore();
  }
  if (sp.collar === 'funnel' || sp.collar === 'turtle' || sp.collar === 'mock') {
    const h = sp.collar === 'turtle' ? 70 : 52;
    const split = sp.opening === 'zip' || sp.opening === 'zip-quarter';
    for (const s of split ? [-1, 1] : [0]) {
      const shp = split
        ? poly([[cx + s * 3, 26], [cx + s * 2, -h], [cx + s * (neckW / 2 + 4), -h + 6], [cx + s * (neckW / 2 + 12), 14]], 6)
        : poly([[cx - neckW / 2 - 10, 14], [cx - neckW / 2 - 2, -h], [cx + neckW / 2 + 2, -h], [cx + neckW / 2 + 10, 14]], 10);
      fillShape(g, shp, tone(col, 0.04), edge, 1.4);
    }
    line(g, [[cx - neckW / 2 - 4, -h + 16], [cx + neckW / 2 + 4, -h + 16]], 1, tone(col, -0.2, 0.3));
  }
  if (['shirt', 'buttondown', 'polo', 'jacket'].includes(sp.collar)) {
    const big = sp.collar === 'jacket' ? 1.22 : sp.collar === 'polo' ? 1.08 : 1;
    // pied de col
    g.save();
    g.beginPath();
    g.moveTo(cx - neckW / 2 - 4, 4);
    g.quadraticCurveTo(cx, -26, cx + neckW / 2 + 4, 4);
    g.lineTo(cx + neckW / 2 - 6, 14);
    g.quadraticCurveTo(cx, -8, cx - neckW / 2 + 6, 14);
    g.closePath();
    g.fillStyle = tone(col, -0.12);
    g.fill();
    g.restore();
    for (const s of [-1, 1]) {
      const leaf = poly(
        [
          [cx + s * (neckW / 2 + 6), -10],
          [cx + s * (neckW / 2 + 30 * big), 44 * big],
          [cx + s * 40 * big, 104 * big],
          [cx + s * 4, 46],
          [cx + s * 10, 4],
        ],
        10,
      );
      g.save();
      g.translate(s * 2, 5);
      g.fillStyle = tone(sp.color, -0.4, 0.25);
      g.fill(leaf.p);
      g.restore();
      fillShape(g, leaf, tone(col, 0.05), edge, 1.4);
      if (sp.collar === 'buttondown') button(g, cx + s * 44, 92, 4, sp);
    }
  }
  if (sp.collar === 'hood' && sp.stand) {
    // capuche structurée derrière un col montant fermé par une pression (manteau)
    const hoodIn = new Path2D();
    hoodIn.moveTo(cx - 76, 30);
    hoodIn.bezierCurveTo(cx - 92, -2, cx - 60, -48, cx, -50);
    hoodIn.bezierCurveTo(cx + 60, -48, cx + 92, -2, cx + 76, 30);
    hoodIn.closePath();
    g.save();
    g.fillStyle = sp.lining || tone(sp.color, -0.2);
    g.fill(hoodIn);
    const sh = g.createLinearGradient(0, -50, 0, 30);
    sh.addColorStop(0, 'rgba(0,0,0,0.25)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.fill(hoodIn);
    g.lineWidth = 3;
    g.strokeStyle = tone(sp.color, lum(sp.color) < 0.3 ? 0.16 : -0.18);
    g.stroke(hoodIn);
    g.restore();
    // col : intérieur visible en haut, puis le devant du col en bande arrondie
    const w = neckW / 2 + 2, top = -36, ry = 13;
    g.save();
    g.beginPath();
    g.ellipse(cx, top, w - 4, ry, 0, 0, Math.PI * 2);
    g.fillStyle = tone(sp.color, -0.45);
    g.fill();
    g.restore();
    const band = new Path2D();
    band.moveTo(cx - w - 8, 30);
    band.lineTo(cx - w + 4, top);
    band.ellipse(cx, top, w - 4, ry, 0, Math.PI, 0, true);
    band.lineTo(cx + w + 8, 30);
    band.quadraticCurveTo(cx, 50, cx - w - 8, 30);
    band.closePath();
    g.save();
    g.translate(0, 4);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fill(band);
    g.restore();
    const bg = g.createLinearGradient(0, top, 0, 40);
    bg.addColorStop(0, tone(col, 0.16));
    bg.addColorStop(0.5, tone(col, 0.04));
    bg.addColorStop(1, tone(col, -0.06));
    g.fillStyle = bg;
    g.fill(band);
    g.lineWidth = 1.4;
    g.strokeStyle = edge;
    g.stroke(band);
    g.save();
    g.beginPath();
    g.ellipse(cx, top, w - 4, ry, 0, Math.PI, 0, true);
    g.lineWidth = 2.4;
    g.strokeStyle = tone(col, lum(col) < 0.3 ? 0.3 : 0.15);
    g.stroke();
    g.restore();
    line(g, [[cx - w + 2, top + 22], [cx, top + ry + 16], [cx + w - 2, top + 22]], 1, tone(col, lum(col) < 0.3 ? 0.22 : -0.22, 0.5), [5, 4]);
  } else if (sp.collar === 'hood') {
    // intérieur de la capuche (doublure) puis ses deux bords qui se croisent devant
    const lining = sp.lining || tone(sp.color, -0.34);
    g.save();
    g.beginPath();
    g.moveTo(cx - 82, 40);
    g.bezierCurveTo(cx - 100, 4, cx - 66, -40, cx, -42);
    g.bezierCurveTo(cx + 66, -40, cx + 100, 4, cx + 82, 40);
    g.bezierCurveTo(cx + 60, 64, cx + 22, 82, cx, 92);
    g.bezierCurveTo(cx - 22, 82, cx - 60, 64, cx - 82, 40);
    g.closePath();
    g.fillStyle = lining;
    g.fill();
    // ombre douce au fond de la capuche
    const sh = g.createLinearGradient(0, -42, 0, 60);
    sh.addColorStop(0, 'rgba(0,0,0,0.18)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.fill();
    g.restore();
    // bords épais de la capuche, croisés au milieu
    for (const side of [-1, 1]) {
      g.save();
      g.beginPath();
      g.moveTo(cx + side * 84, 38);
      g.bezierCurveTo(cx + side * 70, 66, cx + side * 30, 84, cx - side * 6, 100);
      g.lineWidth = 13;
      g.lineCap = 'round';
      g.strokeStyle = tone(sp.color, side < 0 ? 0.04 : -0.04);
      g.stroke();
      g.lineWidth = 1.2;
      g.strokeStyle = tone(sp.color, -0.3, 0.6);
      g.stroke();
      g.restore();
    }
    g.save();
    g.beginPath();
    g.moveTo(cx - 82, 40);
    g.bezierCurveTo(cx - 100, 4, cx - 66, -40, cx, -42);
    g.bezierCurveTo(cx + 66, -40, cx + 100, 4, cx + 82, 40);
    g.lineWidth = 8;
    g.strokeStyle = tone(sp.color, 0.06);
    g.stroke();
    g.restore();
    if (sp.drawcord) {
      line(g, [[cx - 20, 92], [cx - 26, 170]], 3, sp.drawcord);
      line(g, [[cx + 20, 92], [cx + 26, 170]], 3, sp.drawcord);
    }
  }
}

function drawBottomDetails(g, geo, sp) {
  const { cx, ww, hip, crotch, L, legs } = geo;
  const seam = tone(sp.color, -0.3, 0.55);
  const soft = tone(sp.color, -0.2, 0.3);
  let stitch = sp.stitch || seam;
  if (sp.waist === 'jeans') {
    // surpiqûres toujours visibles (orangées par défaut, sinon éclaircies si trop proches du tissu)
    if (!sp.stitch) stitch = '#c98d4f';
    if (Math.abs(lum(stitch) - lum(sp.color)) < 0.2) stitch = tone(stitch, lum(sp.color) < 0.4 ? 0.45 : -0.45);
  }
  const band = 38;
  line(g, [[cx - ww - 2, band], [cx + ww + 2, band]], 1.6, seam);
  if (sp.waist === 'drawstring') {
    for (let x = cx - ww + 14; x < cx + ww - 8; x += 16) line(g, [[x, 6], [x, band - 6]], 1, soft);
    const cord = sp.drawcord || tone(sp.color, 0.25);
    curve(g, [cx - 10, 22], [cx - 30, 90], [cx - 22, 150], 3, cord);
    curve(g, [cx + 10, 22], [cx + 34, 80], [cx + 30, 140], 3, cord);
    dot(g, cx - 22, 154, 4, '#c9ccd1');
    dot(g, cx + 30, 144, 4, '#c9ccd1');
  } else {
    // passants
    for (const x of [-150, -60, 60, 150]) {
      g.save();
      g.fillStyle = tone(sp.color, sp.waist === 'jeans' ? 0.06 : -0.08);
      g.fillRect(cx + x - 6, -2, 12, band + 6);
      g.lineWidth = 1;
      g.strokeStyle = seam;
      g.strokeRect(cx + x - 6, -2, 12, band + 6);
      g.restore();
    }
    button(g, cx + 2, band / 2, 7, { ...sp, buttonColor: sp.waist === 'jeans' ? '#b98b55' : undefined });
    // braguette
    line(g, [[cx + 2, band], [cx + 2, crotch - 70]], 1.4, seam);
    curve(g, [cx + 30, band], [cx + 36, crotch - 80], [cx + 2, crotch - 54], 1.6, stitch, sp.waist === 'jeans' ? [6, 5] : null);
  }
  if (sp.waist === 'jeans') {
    const rivet = '#c08a52';
    // ceinture surpiquée
    line(g, [[cx - ww, 8], [cx + ww, 8]], 1.6, stitch, [6, 5]);
    line(g, [[cx - ww, band - 6], [cx + ww, band - 6]], 1.6, stitch, [6, 5]);
    for (const s of [-1, 1]) {
      // poches avant en arrondi, double surpiqûre
      g.save();
      g.clip(geo.parts[0].shape.p);
      g.beginPath();
      g.moveTo(cx + s * (ww - 70), band);
      g.quadraticCurveTo(cx + s * (ww - 30), band + 96, cx + s * (hip - 2), band + 104);
      g.lineTo(cx + s * (hip - 2), band);
      g.closePath();
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fill();
      g.restore();
      curve(g, [cx + s * (ww - 70), band], [cx + s * (ww - 30), band + 96], [cx + s * (hip - 2), band + 104], 2.4, tone(sp.color, -0.35, 0.8));
      curve(g, [cx + s * (ww - 60), band], [cx + s * (ww - 24), band + 86], [cx + s * (hip - 2), band + 94], 1.8, stitch, [6, 5]);
      dot(g, cx + s * (ww - 66), band + 4, 4.5, rivet, tone(rivet, -0.35));
      dot(g, cx + s * (hip - 6), band + 100, 4.5, rivet, tone(rivet, -0.35));
      // couture latérale
      line(g, [[cx + s * (hip - 3), band + 110], [cx + s * (hip + 2), L - 30]], 1.6, stitch, [6, 5]);
    }
    // petite poche à monnaie
    g.save();
    g.strokeStyle = stitch;
    g.setLineDash([5, 4]);
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(cx + ww - 108, band + 8);
    g.lineTo(cx + ww - 108, band + 48);
    g.lineTo(cx + ww - 58, band + 52);
    g.lineTo(cx + ww - 56, band + 12);
    g.stroke();
    g.restore();
  } else if (sp.waist === 'trouser') {
    for (const s of [-1, 1]) line(g, [[cx + s * (ww - 30), band], [cx + s * (hip - 4), band + 120]], 2, seam);
  }
  if (sp.pleats) for (const s of [-1, 1]) line(g, [[cx + s * 78, band], [cx + s * 80, band + 140]], 1.6, seam);
  for (const leg of legs) {
    const mx = (leg.outHem[0] + leg.inHem[0]) / 2;
    if (sp.crease) line(g, [[cx + leg.side * 90, band + 140], [mx, L - 6]], 1.4, tone(sp.color, 0.18, 0.35));
    if (sp.legCuffs) line(g, [[leg.outHem[0], L - 50], [leg.inHem[0], L - 50]], 1.6, seam);
    else line(g, [[leg.outHem[0] - leg.side * 2, L - 26], [leg.inHem[0] + leg.side * 2, L - 26]], 1.2, sp.waist === 'jeans' ? stitch : soft, sp.waist === 'jeans' ? [6, 5] : null);
    if (sp.cargo) {
      g.save();
      g.beginPath();
      const x = leg.outHem[0] - leg.side * 4;
      const a = Math.min(x, x - leg.side * 80), w = 80;
      g.roundRect(a, 480, w, 120, 8);
      g.lineWidth = 1.6;
      g.strokeStyle = seam;
      g.stroke();
      g.restore();
    }
  }
}

function finish(g, geo, sp, bbox) {
  const [x0, y0, x1, y1] = bbox;
  if (sp.ribbed) {
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let x = x0; x < x1; x += 9) g.fillRect(x, y0, 2.5, y1 - y0);
  }
  if (sp.finish === 'leather') {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0.18, 'rgba(255,255,255,0)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.13)');
    gr.addColorStop(0.38, 'rgba(255,255,255,0)');
    gr.addColorStop(0.62, 'rgba(255,255,255,0)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.08)');
    gr.addColorStop(0.78, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  if (sp.finish === 'denim') {
    // sergé : fines diagonales, plus délavages (cuisses, genoux) et moustaches sur un jean
    g.save();
    g.lineWidth = 1.2;
    g.strokeStyle = lum(sp.color) < 0.3 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    g.beginPath();
    for (let x = x0 - (y1 - y0); x < x1; x += 7) {
      g.moveTo(x, y1);
      g.lineTo(x + (y1 - y0), y0);
    }
    g.stroke();
    g.restore();
    if (geo.legs) {
      const fade = lum(sp.color) < 0.18 ? 0.1 : 0.2;
      for (const leg of geo.legs) {
        const mx = geo.cx + leg.side * (geo.hip * 0.5);
        for (const [y, ry, a] of [[340, 150, fade], [620, 90, fade * 0.7]]) {
          const gr = g.createRadialGradient(mx, y, 4, mx, y, ry);
          gr.addColorStop(0, `rgba(255,255,255,${a})`);
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.save();
          g.translate(mx, y);
          g.scale(0.55, 1);
          g.translate(-mx, -y);
          g.fillRect(mx - ry * 2, y - ry, ry * 4, ry * 2);
          g.restore();
        }
        // moustaches
        for (let k = 0; k < 4; k++) {
          const y = 250 + k * 16;
          curve(g, [geo.cx + leg.side * 22, y], [geo.cx + leg.side * 70, y - 8], [geo.cx + leg.side * (120 - k * 8), y - 22], 2.2, `rgba(255,255,255,${fade * 0.9})`);
        }
      }
    }
  }
  if (sp.finish === 'nylon') {
    const gr = g.createLinearGradient(x0, y0, x1, y1 * 0.8);
    gr.addColorStop(0.25, 'rgba(255,255,255,0)');
    gr.addColorStop(0.4, `rgba(255,255,255,${sp.crinkle ? 0.13 : 0.09})`);
    gr.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (sp.crinkle) crinkle(g, geo, sp);
  }
  if (sp.finish === 'matte') {
    // toile technique mate et dense : grain très fin, aucun reflet
    g.save();
    g.lineWidth = 1;
    g.strokeStyle = lum(sp.color) < 0.3 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    g.beginPath();
    for (let y = y0; y < y1; y += 5) {
      g.moveTo(x0, y);
      g.lineTo(x1, y);
    }
    g.stroke();
    g.restore();
  }
}

/** Nylon fin et brillant : longs reflets doux et petits plis froissés (coupe-vent). */
function crinkle(g, geo, sp) {
  const { cx, bw, L, sy } = geo;
  const k = Math.abs(g.getTransform().d) || 1;
  const a = lum(sp.color) < 0.3 ? 1 : 0.6;
  const soft = (pts, w, alpha, blur) => {
    g.save();
    g.filter = `blur(${Math.max(1, blur * k)}px)`;
    g.beginPath();
    g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length - 1; i++) {
      const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
      g.quadraticCurveTo(pts[i][0], pts[i][1], ...m);
    }
    g.lineTo(...pts[pts.length - 1]);
    g.lineWidth = w;
    g.lineCap = 'round';
    g.strokeStyle = `rgba(255,255,255,${alpha * a})`;
    g.stroke();
    g.restore();
  };
  // reflets verticaux sur le devant
  soft([[cx - 128, sy + 70], [cx - 140, sy + 220], [cx - 118, L - 120]], 22, 0.12, 7);
  soft([[cx - 70, sy + 110], [cx - 60, sy + 260], [cx - 76, L - 140]], 10, 0.1, 4);
  soft([[cx + 96, sy + 90], [cx + 110, sy + 240], [cx + 92, L - 130]], 14, 0.07, 5);
  // plis froissés au-dessus de l'élastique du bas
  for (let x = cx - bw / 2 + 52; x < cx + bw / 2 - 40; x += 58) {
    const t = (x - cx) / (bw / 2);
    soft([[x, L - 104], [x + 6 - t * 6, L - 74], [x - t * 16, L - 42]], 3.5, 0.11, 1.4);
  }
  // plis en travers des manches, près des poignets
  for (const sl of geo.sleeves) {
    const [E1, E2] = sl.end;
    for (const [back, f0, f1] of [[58, 0.15, 0.6], [96, 0.4, 0.9], [210, 0.1, 0.55]]) {
      const P = (f, b) => [E1[0] + (E2[0] - E1[0]) * f - sl.dir[0] * b, E1[1] + (E2[1] - E1[1]) * f - sl.dir[1] * b];
      soft([P(f0, back), P((f0 + f1) / 2, back + 9), P(f1, back - 6)], 3.5, 0.11, 1.4);
    }
  }
}

/** Modelé arrondi : chaque partie est éclairée comme un volume (centre clair, bords plus sombres). */
function volume(g, part, geo, sp) {
  const dark = lum(sp.color) > 0.7 ? 0.1 : 0.16;
  const stops = (gr) => {
    gr.addColorStop(0, `rgba(0,0,0,${dark * 0.6})`);
    gr.addColorStop(0.32, 'rgba(255,255,255,0.09)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0)');
    gr.addColorStop(1, `rgba(0,0,0,${dark})`);
    return gr;
  };
  g.save();
  g.clip(part.shape.p);
  if (part.role === 'sleeve') {
    const sl = geo.sleeves.find((x) => x.side === part.side);
    const [C1, C2] = sl.end;
    const a = part.side < 0 ? C1 : C2, b = part.side < 0 ? C2 : C1;
    g.fillStyle = stops(g.createLinearGradient(a[0], a[1], b[0], b[1]));
    g.fillRect(-500, -500, 1600, 2200);
  } else if (geo.legs) {
    for (const leg of geo.legs) {
      const x0 = leg.side < 0 ? geo.cx - geo.hip : geo.cx, x1 = leg.side < 0 ? geo.cx : geo.cx + geo.hip;
      g.fillStyle = stops(g.createLinearGradient(x0, 0, x1, 0));
      g.fillRect(x0, -100, x1 - x0, geo.L + 200);
    }
  } else {
    g.fillStyle = stops(g.createLinearGradient(geo.cx - geo.bw / 2, 0, geo.cx + geo.bw / 2, 0));
    g.fillRect(-500, -500, 1600, 2200);
  }
  g.restore();
}

/**
 * Dessine le modèle 3D d'une pièce. Renvoie un canvas carré transparent, ou null si le type
 * n'est pas géré (chaussures, accessoires…).
 */
/** Cadrage d'un modèle dans l'image carrée (même calcul que le rendu). */
function frameOf(sp, size) {
  const geo = sp.kind === 'bottom' ? buildBottom(sp) : buildTop(sp);
  const shapes = [...(geo.hood ? [geo.hood] : []), ...geo.parts.map((p) => p.shape)];
  const pts = shapes.flatMap((s) => s.pts);
  if (sp.collar === 'funnel' || sp.collar === 'turtle') pts.push([geo.cx, -80]);
  if (['shirt', 'buttondown', 'polo', 'jacket'].includes(sp.collar)) pts.push([geo.cx, -30]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const gx0 = Math.min(...xs), gx1 = Math.max(...xs), gy0 = Math.min(...ys), gy1 = Math.max(...ys);
  const depth = sp.depth || (sp.kind === 'outer' ? 22 : sp.kind === 'bottom' ? 18 : 15);
  // boîte projetée (face avant + profondeur)
  const proj = (x, y) => [A * x, B * x + y];
  const corners = [[gx0, gy0], [gx1, gy0], [gx0, gy1], [gx1, gy1]].map(([x, y]) => proj(x, y));
  const px = corners.map((c) => c[0]), py = corners.map((c) => c[1]);
  const bx0 = Math.min(...px), bx1 = Math.max(...px) + A * depth, by0 = Math.min(...py) - B * depth, by1 = Math.max(...py) + 40;
  const margin = size * 0.08;
  const s = Math.min((size - 2 * margin) / (bx1 - bx0), (size - 2 * margin) / (by1 - by0));
  const ox = (size - (bx1 - bx0) * s) / 2 - bx0 * s;
  const oy = (size - (by1 - by0) * s) / 2 - by0 * s;
  return { geo, shapes, gx0, gx1, gy0, gy1, depth, bx0, bx1, by0, by1, s, ox, oy };
}

/**
 * Géométrie d'un modèle déjà rendu, pour composer une tenue à la bonne échelle :
 * unité = pixels par unité de vêtement, boîte du vêtement (sans l'ombre) et point d'accroche
 * (milieu des épaules pour un haut, milieu de la taille pour un bas), en pixels de l'image.
 * Null pour les modèles 3D WebGL (chaussures, accessoires) ou les pièces non gérées.
 */
export function isoFrame(item, size = 1024) {
  const sp = isoSpecFor(item);
  if (!sp || sp.kind === 'mesh' || typeof Path2D === 'undefined') return null;
  const f = frameOf(sp, size);
  const P = (x, y) => [f.ox + f.s * A * x, f.oy + f.s * (B * x + y)];
  const bottom = sp.kind === 'bottom';
  return {
    unit: f.s,
    size,
    kind: sp.kind,
    box: [f.ox + f.bx0 * f.s, f.oy + f.by0 * f.s, f.ox + f.bx1 * f.s, f.oy + (f.by1 - 40) * f.s],
    anchor: P(f.geo.cx, bottom ? 0 : 30),
    hem: bottom ? null : P(f.geo.cx, sp.length || 520),
    length: bottom ? f.geo.L : sp.length || 520,
  };
}

export function renderIso(item, { size = 1024 } = {}) {
  const sp = isoSpecFor(item);
  if (!sp) return null;
  if (sp.kind === 'mesh') return null; // rendu WebGL asynchrone : voir isoBlobs
  const { geo, shapes, gx0, gx1, gy0, gy1, depth, s, ox, oy } = frameOf(sp, size);

  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const front = (dx = 0, dy = 0) => g.setTransform(s * A, s * B, 0, s, ox + dx * s, oy + dy * s);

  // ombre portée douce, au sol sous le vêtement
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = `blur(${Math.round(size * 0.02)}px)`;
  g.fillStyle = 'rgba(0,0,0,0.18)';
  const P = (x, y, d) => [ox + (A * x + A * d) * s, oy + (B * x + y - B * d) * s];
  const f = [P(gx0 + 20, gy1 + 8, -10), P(gx1 - 20, gy1 + 8, -10), P(gx1 - 20, gy1 + 8, depth + 30), P(gx0 + 20, gy1 + 8, depth + 30)];
  g.beginPath();
  f.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  g.restore();

  // épaisseur : la silhouette répétée vers l'arrière
  const sil = document.createElement('canvas');
  sil.width = sil.height = size;
  const sg = sil.getContext('2d');
  sg.setTransform(s * A, s * B, 0, s, ox, oy);
  sg.fillStyle = tone(sp.color, -0.3);
  for (const sh of shapes) sg.fill(sh.p);
  sg.lineWidth = 3;
  sg.strokeStyle = tone(sp.color, -0.3);
  for (const sh of shapes) sg.stroke(sh.p);
  const steps = Math.ceil(depth * s * 0.9);
  for (let i = steps; i >= 1; i--) {
    const d = (depth * i) / steps;
    g.globalAlpha = 1;
    g.drawImage(sil, A * d * s, -B * d * s);
  }
  // léger dégradé sur l'épaisseur (plus sombre vers l'arrière)
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const eg = g.createLinearGradient(0, 0, size, 0);
  eg.addColorStop(0, 'rgba(0,0,0,0)');
  eg.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = eg;
  g.fillRect(0, 0, size, size);
  g.restore();

  // face avant
  front();
  const shade = (role, side) => (role === 'sleeve' ? (side < 0 ? 0.02 : -0.08) : 0);
  if (geo.hood) fillShape(g, geo.hood, tone(sp.color, -0.06), tone(sp.color, -0.25, 0.5), 1.4);
  const order = [...geo.parts].sort((a, b) => (a.role === 'body') - (b.role === 'body'));
  for (const p of order) {
    const sh = shade(p.role, p.side);
    g.fillStyle = sh >= 0 ? tone(sp.color, sh) : tone(sp.color, sh);
    g.fill(p.shape.p);
    if (sp.stripes) {
      g.save();
      g.clip(p.shape.p);
      const w = sp.stripes.width || 7, gap = sp.stripes.gap || 26;
      g.fillStyle = sp.stripes.color;
      for (let x = gx0 - 400; x < gx1 + 400; x += gap) g.fillRect(x, gy0 - 300, w, gy1 - gy0 + 600);
      g.restore();
    }
    volume(g, p, geo, sp);
    g.lineWidth = 1.6;
    g.strokeStyle = tone(sp.color, -0.22, 0.5);
    g.stroke(p.shape.p);
  }
  // liseré lumineux (bord arrondi)
  g.save();
  g.lineWidth = lum(sp.color) < 0.3 ? 4 : 3;
  g.strokeStyle = lum(sp.color) < 0.3 ? `rgba(255,255,255,${sp.finish === 'matte' ? 0.16 : 0.3})` : 'rgba(255,255,255,0.16)';
  for (const sh of shapes) g.stroke(sh.p);
  g.restore();
  // modelé : lumière en haut à gauche, ombre en bas à droite
  g.save();
  const clipPath = new Path2D();
  for (const sh of shapes) clipPath.addPath(sh.p);
  g.clip(clipPath);
  const lg = g.createLinearGradient(gx0, gy0, gx1, gy1);
  lg.addColorStop(0, 'rgba(255,255,255,0.08)');
  lg.addColorStop(0.5, 'rgba(255,255,255,0)');
  lg.addColorStop(1, 'rgba(0,0,0,0.07)');
  g.fillStyle = lg;
  g.fillRect(gx0 - 300, gy0 - 300, gx1 - gx0 + 600, gy1 - gy0 + 600);
  finish(g, geo, sp, [gx0, gy0, gx1, gy1]);
  g.restore();

  if (sp.kind === 'bottom') drawBottomDetails(g, geo, sp);
  else {
    drawTopDetails(g, geo, sp);
    drawCollar(g, geo, sp);
    // patte à pressions par-dessus le col montant
    if (sp.placket === 'snaps') snapPlacket(g, geo, sp);
    // fermeture par-dessus le col
    if (sp.opening === 'zip' && (sp.collar === 'funnel' || sp.collar === 'mock')) zip(g, geo.cx, -50, 40, sp, false);
    if (sp.opening === 'zip-quarter' && (sp.collar === 'funnel' || sp.collar === 'mock' || sp.collar === 'polo')) zip(g, geo.cx, sp.collar === 'polo' ? 20 : -48, 186, sp);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/** Modèle 3D d'une pièce prêt à enregistrer : { display, thumb } en PNG/WebP, ou null. */
export async function isoBlobs(item) {
  const sp = isoSpecFor(item);
  let c = null;
  if (sp?.kind === 'mesh') c = await (await import('./models3d.js')).renderMesh(sp, { size: 1024 });
  else c = renderIso(item, { size: 1024 });
  if (!c) return null;
  const t = document.createElement('canvas');
  t.width = t.height = 360;
  const tg = t.getContext('2d');
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(c, 0, 0, 360, 360);
  const enc = async (cv) => {
    const webp = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.92));
    if (webp && webp.type === 'image/webp') return webp;
    return new Promise((r) => cv.toBlob(r, 'image/png'));
  };
  return { display: await enc(c), thumb: await enc(t) };
}
