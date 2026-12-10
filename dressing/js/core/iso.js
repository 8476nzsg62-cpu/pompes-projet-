// Modèles 3D isométriques des vêtements : une silhouette reconstruite (dépliée), épurée,
// extrudée et éclairée doucement, à la manière des illustrations produit d'Apple.
// Tout est dessiné sur l'appareil, sans téléchargement.

import { TYPES } from './taxonomy.js';
import { SHAPES as PROFILES, ALIAS } from '../ui/garments.js';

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

// Chaussures, accessoires et autres formes : silhouette de profil (repère 100 × 100) extrudée
// avec un volume arrondi. depth = épaisseur, taper = arrondi du dessus, pair = paire.
const PROFILE_SPEC = {
  shoes: { depth: 24, taper: 0.35, pair: true },
  heel: { depth: 22, taper: 0.25, pair: true },
  sandal: { depth: 28, taper: 0.15, pair: true },
  tallboot: { depth: 26, taper: 0.2, pair: true },
  cap: { depth: 46, taper: 0.45 },
  beanie: { depth: 40, taper: 0.45 },
  hat: { depth: 44, taper: 0.35 },
  bag: { depth: 20, taper: 0.12 },
  backpack: { depth: 26, taper: 0.2 },
  watch: { depth: 7, taper: 0.1 },
  belt: { depth: 3, taper: 0 },
  tie: { depth: 2.5, taper: 0 },
  scarf: { depth: 5, taper: 0.1 },
  gloves: { depth: 8, taper: 0.2 },
  sunglasses: { depth: 3, taper: 0 },
  jewel: { depth: 2, taper: 0 },
};

function profileSpec(shape, cat) {
  const name = ALIAS[shape] || shape;
  if (!PROFILES[name]) return null;
  const conf = PROFILE_SPEC[name] || (cat === 'shoes' ? PROFILE_SPEC.shoes : { depth: 3, taper: 0 });
  return { kind: 'profile', shape: name, ...conf };
}

/** Spécification du modèle d'une pièce (type + couleurs + réglages enregistrés). Null si non géré. */
export function isoSpecFor(item) {
  const shape = TYPES[item?.type]?.shape;
  const base = SHAPE_SPEC[shape] || profileSpec(shape, TYPES[item?.type]?.cat);
  if (!base && !item?.isoSpec) return null;
  const colors = item?.colors || [];
  const spec = { color: colors[0]?.hex || '#8e8e93', ...base };
  if (item?.pattern === 'Rayé' && colors[1]) spec.stripes = { color: colors[1].hex };
  if (/Denim/i.test(item?.material || '') && spec.kind !== 'bottom') spec.finish = 'denim';
  if (/Cuir/i.test(item?.material || '')) spec.finish = 'leather';
  return { ...spec, ...(item?.isoSpec || {}) };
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
      pts = [[Sx, sy], [Sx + d[0] * 40 + side * 8, sy + 40], C1, C2, [Ax, sy + arm]];
      sleeves.push({ side, end: [C1, C2], dir: d, n });
    }
    parts.push({ role: 'sleeve', side, shape: poly(pts, 18) });
  }
  const body = poly(
    [
      [cx - neckW / 2, 0],
      [cx - sh / 2, sy],
      [cx - bw / 2, sy + arm],
      [cx - bw / 2 + hemIn, L],
      [cx + bw / 2 - hemIn, L],
      [cx + bw / 2, sy + arm],
      [cx + sh / 2, sy],
      [cx + neckW / 2, 0],
    ],
    14,
  );
  parts.push({ role: 'body', shape: body });
  let hood = null;
  if (sp.collar === 'hood') {
    hood = new Shape()
      .m(cx - neckW / 2 - 64, 36)
      .c(cx - 150, -30, cx - 80, -104, cx - 8, -112)
      .q(cx, -114, cx + 8, -112)
      .c(cx + 80, -104, cx + 150, -30, cx + neckW / 2 + 64, 36)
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
        for (let t = 0.15; t < 0.9; t += 0.14) {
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
    const x0 = cx - bw / 2 + 10, x1 = cx + bw / 2 - 10;
    line(g, [[x0 - 2, L - hh], [x1 + 2, L - hh]], 1.6, seam);
    if (sp.hem !== 'band')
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
  if (sp.opening === 'zip') zip(g, cx, neckD - 4, L - 2, sp);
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
  if (sp.collar === 'hood') {
    g.save();
    g.beginPath();
    g.moveTo(cx - 70, 40);
    g.bezierCurveTo(cx - 100, 0, cx - 56, -72, cx, -76);
    g.bezierCurveTo(cx + 56, -72, cx + 100, 0, cx + 70, 40);
    g.closePath();
    g.fillStyle = sp.lining || tone(sp.color, -0.4);
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = tone(sp.color, 0.05);
    g.stroke();
    g.lineWidth = 1.2;
    g.strokeStyle = tone(sp.color, -0.3, 0.6);
    g.stroke();
    g.restore();
    if (sp.drawcord) {
      line(g, [[cx - 24, 30], [cx - 28, 130]], 3, sp.drawcord);
      line(g, [[cx + 24, 30], [cx + 28, 130]], 3, sp.drawcord);
    }
  }
}

function drawBottomDetails(g, geo, sp) {
  const { cx, ww, hip, crotch, L, legs } = geo;
  const seam = tone(sp.color, -0.3, 0.55);
  const soft = tone(sp.color, -0.2, 0.3);
  const stitch = sp.stitch || seam;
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
      g.fillStyle = tone(sp.color, -0.08);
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
    for (const s of [-1, 1]) {
      curve(g, [cx + s * (ww - 42), band], [cx + s * (ww - 6), band + 40], [cx + s * (hip - 4), band + 90], 1.8, stitch, [6, 5]);
      dot(g, cx + s * (hip - 8), band + 86, 3.5, '#b98b55');
    }
    g.save();
    g.strokeStyle = stitch;
    g.setLineDash([5, 4]);
    g.lineWidth = 1.4;
    g.strokeRect(cx + 70, band + 8, 50, 34);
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
  if (sp.finish === 'nylon') {
    const gr = g.createLinearGradient(x0, y0, x1, y1 * 0.8);
    gr.addColorStop(0.25, 'rgba(255,255,255,0)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.09)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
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
export function renderIso(item, { size = 1024 } = {}) {
  const sp = isoSpecFor(item);
  if (!sp) return null;
  if (sp.kind === 'profile') return renderProfile(sp, size);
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
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.16)';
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
    // fermeture par-dessus le col
    if (sp.opening === 'zip' && (sp.collar === 'funnel' || sp.collar === 'mock')) zip(g, geo.cx, -50, 40, sp, false);
    if (sp.opening === 'zip-quarter' && (sp.collar === 'funnel' || sp.collar === 'mock' || sp.collar === 'polo')) zip(g, geo.cx, sp.collar === 'polo' ? 20 : -48, 186, sp);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/* ---------------- Chaussures & accessoires ---------------- */

function renderProfile(sp, size) {
  const def = PROFILES[sp.shape];
  const hex = sp.color;
  const l = lum(hex);
  const P = (list) => (list || []).map((d) => new Path2D(d));
  const layers = {
    line: P(def.line),
    s: P(def.s),
    b: P(def.b),
    w: P(def.w),
    k: P(def.k),
    d: P(def.d),
  };
  const ty = def.t ? Number((def.t.match(/translate\(\s*[-\d.]+\s+([-\d.]+)/) || [])[1] || 0) : 0;
  const solid = [...layers.s, ...layers.b, ...layers.w, ...layers.k];
  const sole = sp.soleColor || (l > 0.86 ? '#e4e2dc' : '#f4f2ed');
  const dark = sp.darkColor || (l < 0.2 ? '#3c3c42' : tone(hex, -0.5));

  // Boîte englobante approximative : on rend la silhouette une fois hors champ pour la mesurer.
  const probe = document.createElement('canvas');
  probe.width = probe.height = 200;
  const pg = probe.getContext('2d', { willReadFrequently: true });
  pg.translate(50, 50 + ty);
  pg.fillStyle = '#000';
  for (const p of solid) pg.fill(p);
  pg.lineWidth = 3.2;
  for (const p of layers.line) pg.stroke(p);
  const data = pg.getImageData(0, 0, 200, 200).data;
  let x0 = 200, y0 = 200, x1 = 0, y1 = 0;
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (data[(y * 200 + x) * 4 + 3] > 20) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  x0 -= 50; x1 -= 50; y0 -= 50; y1 -= 50;
  if (x1 < x0) { x0 = 0; x1 = 100; y0 = 0; y1 = 100; }

  const depth = sp.depth;
  const gap = sp.pair ? depth * 0.35 : 0;
  const shift = sp.pair ? -(x1 - x0) * 0.1 : 0; // la chaussure arrière est un peu en retrait
  const total = sp.pair ? depth * 2 + gap : depth;
  const proj = (x, y, d) => [A * x + A * d, B * x + y - B * d];
  const pts = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    pts.push(proj(x, y, 0), proj(x, y, total), proj(x + shift, y, total));
  }
  const px = pts.map((p) => p[0]), py = pts.map((p) => p[1]);
  const bx0 = Math.min(...px), bx1 = Math.max(...px), by0 = Math.min(...py), by1 = Math.max(...py) + 6;
  const margin = size * 0.1;
  const s = Math.min((size - 2 * margin) / (bx1 - bx0), (size - 2 * margin) / (by1 - by0));
  const ox = (size - (bx1 - bx0) * s) / 2 - bx0 * s;
  const oy = (size - (by1 - by0) * s) / 2 - by0 * s;

  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  // Repère d'un plan situé à la profondeur d, silhouette resserrée vers le haut (volume arrondi).
  const plane = (d, dx, t) => {
    const k = 1 - sp.taper * t * t; // hauteur relative
    const kx = 1 - 0.05 * t * t;
    const cx = (x0 + x1) / 2;
    g.setTransform(s * A * kx, s * B * kx, 0, s * k, ox + (A * (d + cx * (1 - kx) + dx)) * s, oy + (B * (cx * (1 - kx) + dx) - B * d + y1 * (1 - k)) * s);
    g.translate(0, ty * 1);
  };

  // ombre au sol
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = `blur(${Math.round(size * 0.022)}px)`;
  g.fillStyle = 'rgba(0,0,0,0.2)';
  const F = (x, d) => { const [a, b] = proj(x, y1 + 1.5, d); return [ox + a * s, oy + b * s]; };
  const fp = [F(x0 + 4, -2), F(x1 - 2, -2), F(x1 - 2 + shift, total + 2), F(x0 + 4 + shift, total + 2)];
  g.beginPath();
  fp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  g.restore();

  const drawOne = (d0, dx) => {
    // épaisseur : plans successifs de l'arrière vers l'avant
    const steps = Math.max(2, Math.ceil(depth * s * 0.8));
    for (let i = steps; i >= 1; i--) {
      const d = (depth * i) / steps;
      plane(d0 + d, dx, d / depth);
      const sh = -0.22 - 0.12 * (d / depth);
      g.fillStyle = tone(sole, -0.12 - 0.06 * (d / depth));
      for (const p of layers.s) g.fill(p);
      g.fillStyle = tone(hex, sh);
      for (const p of layers.b) g.fill(p);
      g.fillStyle = tone(sole, sh * 0.4);
      for (const p of layers.w) g.fill(p);
      g.fillStyle = dark;
      for (const p of layers.k) g.fill(p);
      if (layers.line.length) {
        g.lineWidth = 3.2;
        g.strokeStyle = tone(hex, sh);
        for (const p of layers.line) g.stroke(p);
      }
    }
    // face visible (côté extérieur)
    plane(d0, dx, 0);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    if (layers.line.length) {
      g.lineWidth = 3.2;
      g.strokeStyle = hex;
      for (const p of layers.line) g.stroke(p);
    }
    for (const p of layers.s) {
      g.fillStyle = sole;
      g.fill(p);
      g.lineWidth = 0.6;
      g.strokeStyle = tone(sole, -0.18);
      g.stroke(p);
    }
    for (const p of layers.b) {
      g.fillStyle = hex;
      g.fill(p);
      g.save();
      g.clip(p);
      const gr = g.createLinearGradient(x0, y0, x1 * 0.7, y1);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0)');
      gr.addColorStop(1, `rgba(0,0,0,${l > 0.7 ? 0.1 : 0.18})`);
      g.fillStyle = gr;
      g.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
      if (sp.finish === 'leather') {
        const sh = g.createLinearGradient(x0, y0, x1, y1);
        sh.addColorStop(0.25, 'rgba(255,255,255,0)');
        sh.addColorStop(0.35, 'rgba(255,255,255,0.16)');
        sh.addColorStop(0.45, 'rgba(255,255,255,0)');
        g.fillStyle = sh;
        g.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
      }
      g.restore();
      g.lineWidth = 0.7;
      g.strokeStyle = tone(hex, -0.25, 0.6);
      g.stroke(p);
    }
    for (const p of layers.w) {
      g.fillStyle = '#f6f6f3';
      g.fill(p);
      g.lineWidth = 0.6;
      g.strokeStyle = tone(hex, -0.25, 0.5);
      g.stroke(p);
    }
    for (const p of layers.k) {
      g.fillStyle = dark;
      g.fill(p);
    }
    g.lineWidth = 0.9;
    g.strokeStyle = l < 0.28 ? 'rgba(255,255,255,0.28)' : l > 0.86 ? 'rgba(0,0,0,0.2)' : tone(hex, -0.38, 0.8);
    for (const p of layers.d) g.stroke(p);
    // liseré lumineux
    g.lineWidth = 1.2;
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    for (const p of layers.b) g.stroke(p);
  };

  if (sp.pair) drawOne(depth + gap, shift);
  drawOne(0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/** Modèle 3D d'une pièce prêt à enregistrer : { display, thumb } en PNG/WebP, ou null. */
export async function isoBlobs(item) {
  const c = renderIso(item, { size: 1024 });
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
