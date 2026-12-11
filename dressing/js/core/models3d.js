// Vrais modèles 3D (WebGL, three.js) des chaussures, accessoires et bijoux pour homme.
// Formes lisses et arrondies, éclairage studio doux, rendu sur fond transparent.
// Tout est calculé sur l'appareil ; la bibliothèque n'est chargée que lorsqu'un modèle est créé.

import * as THREE from '../vendor/three.module.min.js';
import { RoomEnvironment } from '../vendor/three-room-environment.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lumOf = (hex) => {
  const c = new THREE.Color(hex);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
};

/** Courbe lisse passant par des points [u, valeur] (interpolation douce). */
function smooth(keys) {
  return (u) => {
    if (u <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [u1, v1] = keys[i];
      const [u0, v0] = keys[i - 1];
      if (u <= u1) {
        const t = (u - u0) / (u1 - u0);
        const s = t * t * (3 - 2 * t);
        return v0 + (v1 - v0) * s;
      }
    }
    return keys[keys.length - 1][1];
  };
}

/* ---------------- Matières ---------------- */

function fabric(hex, { rough = 0.8, sheen = 0.5 } = {}) {
  const c = new THREE.Color(hex);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, sheen, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.35) });
}
function leather(hex, gloss = 0.55) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.42, clearcoat: gloss, clearcoatRoughness: 0.28 });
}
function suede(hex) {
  const c = new THREE.Color(hex);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 1, sheen: 1, sheenRoughness: 0.9, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.25) });
}
const rubber = (hex = '#f3f1ec') => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.62 });
const dark = (hex = '#2b2b2e') => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.85 });
function metal(hex) {
  // Couleur de métal : or, argent ou métal foncé selon la couleur de la pièce
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  let base = c;
  if (hsl.s < 0.18 && hsl.l > 0.45) base = new THREE.Color('#d9dbe0'); // argent
  else if (hsl.h > 0.08 && hsl.h < 0.17 && hsl.s > 0.25) base = new THREE.Color('#e2b866'); // or
  return new THREE.MeshPhysicalMaterial({ color: base, metalness: 1, roughness: 0.18, clearcoat: 0.3 });
}
const glass = () => new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#15171a'), roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 });

function mainMat(sp, kind = 'fabric') {
  if (sp.leather) return leather(sp.color);
  if (sp.suede) return suede(sp.color);
  if (kind === 'leather') return leather(sp.color);
  return fabric(sp.color);
}

/* ---------------- Géométries ---------------- */

/**
 * Volume « lofté » le long de x (de -L/2 à +L/2) : section en super-ellipse de demi-largeur w(u),
 * de hauteur h(u) au-dessus de base(u) et bot(u) en dessous. Les extrémités se referment en douceur.
 * carve : creuse une ouverture ovale (col de chaussure) teintée en sombre. tint(u, yRel, z) : teinte.
 */
function loft({ L = 1, w, h, base = () => 0, bot = () => 0.004, n = 2.6, U = 120, V = 64, carve = null, tint = null, endExp = 5 }) {
  const pos = [];
  const col = [];
  const idx = [];
  const ends = (u) => Math.sqrt(clamp01(1 - Math.pow(Math.abs(2 * u - 1), endExp)));
  const W = (u) => w(u) * ends(u);
  const Hh = (u) => h(u) * Math.pow(ends(u), 0.6);
  const surf = (u, z) => {
    const ww = W(u);
    if (ww <= 1e-6) return base(u);
    const k = Math.min(1, Math.abs(z) / ww);
    return base(u) + Hh(u) * Math.pow(Math.max(0, 1 - Math.pow(k, n)), 1 / n);
  };
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const e = ends(u);
    const ww = W(u), hh = Hh(u), bb = bot(u) * e, y0 = base(u);
    for (let j = 0; j < V; j++) {
      const a = (j / V) * Math.PI * 2;
      const cx = Math.cos(a), sy = Math.sin(a);
      const z = ww * Math.sign(cx) * Math.pow(Math.abs(cx), 2 / n);
      let y = sy >= 0 ? y0 + hh * Math.pow(sy, 2 / n) : y0 - bb * Math.pow(-sy, 2 / n);
      let c = 1;
      if (carve && sy > 0) {
        const r2 = Math.pow((u - carve.u) / carve.len, 2) + Math.pow(z / carve.wid, 2);
        if (r2 < 1) {
          y -= carve.depth * Math.sqrt(1 - r2);
          c = r2 > 0.86 ? 1 - (1 - (r2 - 0.86) / 0.14) * (1 - carve.shade) : carve.shade;
        }
      }
      if (tint) c *= tint(u, y - y0, z, sy);
      pos.push(-L / 2 + u * L, y, z);
      col.push(c, c, c);
    }
  }
  for (let i = 0; i < U; i++) {
    for (let j = 0; j < V; j++) {
      const a = i * V + j, b = i * V + ((j + 1) % V), c = (i + 1) * V + j, d = (i + 1) * V + ((j + 1) % V);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.surf = surf;
  g.userData.W = W;
  g.userData.H = Hh;
  return g;
}

/** Ruban (sangle) suivant des points, largeur le long de widthDir, épaisseur perpendiculaire. */
function ribbon(points, widthDir, width, thick, mat) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const N = 64;
  const pos = [];
  const idx = [];
  const wd = widthDir.clone().normalize();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t);
    const nrm = new THREE.Vector3().crossVectors(tg, wd).normalize();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = p.clone().addScaledVector(wd, (a * width) / 2).addScaledVector(nrm, (b * thick) / 2);
      pos.push(q.x, q.y, q.z);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = (i + 1) * 4 + k, d = (i + 1) * 4 + ((k + 1) % 4);
      idx.push(a, b, c, b, d, c);
    }
  }
  // bouts
  idx.push(0, 2, 1, 0, 3, 2);
  const e = N * 4;
  idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(g, mat);
}

/** Forme 2D à coins arrondis. */
function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Plaque extrudée aux bords très arrondis (aspect « galet »). */
function slab(shape, depth, bevel, segs = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: segs, curveSegments: 32 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Boîte arrondie (largeur x, hauteur y, profondeur z). */
function roundedBox(w, h, d, r) {
  const g = slab(roundedRect(w - 2 * r * 0.9, h - 2 * r * 0.9, Math.min(w, h) * 0.12), Math.max(0.001, d - 2 * r), r);
  return g;
}

const mesh = (geo, mat, cast = true) => {
  if (!mat.transparent) mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
};

/** Tube le long de points 3D. */
function tube(points, r, mat, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return mesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), r, 12, closed), mat);
}

/**
 * Bande rembourrée (languette) le long de points : section ovale aplatie, largeur variable,
 * bout arrondi à la fin. widthDir donne le sens de la largeur.
 */
function pad(points, widthDir, width, thick, mat) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const N = 48, M = 24;
  const wf = typeof width === 'function' ? width : () => width;
  const wd = widthDir.clone().normalize();
  const tr = Math.min(0.45, wf(1) / 2 / Math.max(0.01, curve.getLength()));
  const pos = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t);
    const nrm = new THREE.Vector3().crossVectors(tg, wd).normalize();
    const side = new THREE.Vector3().crossVectors(nrm, tg).normalize();
    const k = t > 1 - tr ? (t - (1 - tr)) / tr : 0;
    const e = Math.sqrt(clamp01(1 - k * k));
    const w = (wf(t) / 2) * e, th = (thick / 2) * Math.sqrt(e);
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const q = p.clone().addScaledVector(side, Math.sign(c) * Math.pow(Math.abs(c), 0.5) * w).addScaledVector(nrm, Math.sign(s) * Math.pow(Math.abs(s), 0.8) * th);
      pos.push(q.x, q.y, q.z);
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + ((j + 1) % M), c = (i + 1) * M + j, d = (i + 1) * M + ((j + 1) % M);
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(g, mat);
}

/** Texte (logo, nom du modèle) dessiné sur une texture transparente, au rapport largeur / hauteur voulu. */
function textTexture(text, { color = '#ffffff', bg = null, aspect = 4, weight = 700, serif = false, spacing = 0 } = {}) {
  const h = 128, w = Math.round(h * aspect);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (bg) {
    x.fillStyle = bg;
    x.beginPath();
    x.roundRect ? x.roundRect(0, 0, w, h, h * 0.18) : x.rect(0, 0, w, h);
    x.fill();
  }
  const family = serif ? 'Georgia, "Times New Roman", serif' : '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';
  let size = h * (bg ? 0.62 : 0.86);
  x.font = `${weight} ${size}px ${family}`;
  if ('letterSpacing' in x) x.letterSpacing = `${spacing * size}px`;
  const m = x.measureText(text).width;
  const room = w * (bg ? 0.8 : 0.97);
  if (m > room) {
    size *= room / m;
    x.font = `${weight} ${size}px ${family}`;
    if ('letterSpacing' in x) x.letterSpacing = `${spacing * size}px`;
  }
  x.fillStyle = color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + size * 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Matière d'un texte posé sur la chaussure (dorure possible). */
function textMat(text, { color, bg, aspect, metal = false, serif = false, spacing = 0, weight = 700 }) {
  return new THREE.MeshPhysicalMaterial({
    map: textTexture(text, { color, bg, aspect, serif, spacing, weight }),
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: metal ? 0.32 : 0.6,
    metalness: metal ? 0.55 : 0,
    clearcoat: metal ? 0.4 : 0,
  });
}

/* ---------------- Chaussures ---------------- */

// Contour du pied vu de dessus (demi-largeur), u = 0 talon → 1 bout.
const FOOT = smooth([[0, 0.135], [0.18, 0.14], [0.38, 0.13], [0.62, 0.163], [0.82, 0.16], [1, 0.14]]);

const SHOE = {
  // hauteur du dessus le long du pied, ouverture [centre u, demi-longueur, demi-largeur, profondeur], semelle
  sneaker: { H: [[0, 0.25], [0.2, 0.265], [0.38, 0.24], [0.55, 0.2], [0.75, 0.14], [0.92, 0.1], [1, 0.08]], open: [0.24, 0.17, 0.092, 0.07], sole: 0.075, laces: [0.43, 0.63, 5] },
  runner: { H: [[0, 0.25], [0.2, 0.255], [0.4, 0.22], [0.58, 0.18], [0.78, 0.12], [1, 0.07]], open: [0.25, 0.16, 0.09, 0.07], sole: 0.11, laces: [0.42, 0.62, 5] },
  loafer: { H: [[0, 0.17], [0.25, 0.165], [0.45, 0.17], [0.62, 0.155], [0.8, 0.11], [1, 0.07]], open: [0.29, 0.22, 0.1, 0.08], sole: 0.035 },
  derby: { H: [[0, 0.2], [0.25, 0.2], [0.45, 0.21], [0.6, 0.17], [0.8, 0.11], [1, 0.07]], open: [0.25, 0.16, 0.092, 0.08], sole: 0.045, laces: [0.42, 0.6, 4] },
  oxford: { H: [[0, 0.2], [0.25, 0.2], [0.45, 0.21], [0.6, 0.165], [0.8, 0.105], [1, 0.065]], open: [0.25, 0.16, 0.092, 0.08], sole: 0.04, laces: [0.42, 0.58, 4] },
  boot: { H: [[0, 0.22], [0.3, 0.24], [0.45, 0.24], [0.6, 0.19], [0.8, 0.12], [1, 0.08]], open: [0.2, 0.14, 0.1, 0.1], sole: 0.075, laces: [0.4, 0.58, 3] },
  chelsea: { H: [[0, 0.22], [0.3, 0.24], [0.45, 0.235], [0.6, 0.18], [0.8, 0.115], [1, 0.075]], open: [0.2, 0.14, 0.1, 0.1], sole: 0.06 },
  espadrille: { H: [[0, 0.15], [0.25, 0.15], [0.45, 0.17], [0.62, 0.16], [0.8, 0.11], [1, 0.07]], open: [0.29, 0.21, 0.1, 0.07], sole: 0.07 },
};

function shoe(sp, style) {
  // dessus en mesh d'une autre teinte que les empiècements (ex. 2002R Protection Pack)
  if (sp.base) sp = { ...sp, color: sp.base };
  const g = new THREE.Group();
  const conf = SHOE[style];
  const formal = ['loafer', 'derby', 'oxford', 'boot', 'chelsea'].includes(style);
  const lc = lumOf(sp.color);
  let up = formal ? (sp.suede ? suede(sp.color) : leather(sp.color)) : style === 'runner' ? fabric(sp.color, { rough: 0.7, sheen: 0.7 }) : mainMat(sp);
  up.vertexColors = true;
  const GUM_HEX = '#93704c';
  const soleCol = sp.sole === 'gum' ? GUM_HEX : sp.sole || (formal ? (lc < 0.25 || style === 'boot' ? '#1d1d1f' : '#3a2a20') : style === 'espadrille' ? '#cdb48a' : lc > 0.85 ? '#ffffff' : '#f3f1ec');
  const soleH = sp.soleH || conf.sole;
  const lift = ['derby', 'oxford', 'boot', 'chelsea'].includes(style) ? 0.035 : 0;

  // semelle
  const gum = (hex) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.45, clearcoat: 0.25 });
  const soleMat = style === 'espadrille' ? fabric(soleCol, { rough: 1, sheen: 0.2 }) : sp.sole === 'gum' ? gum(soleCol) : rubber(soleCol);
  if (style === 'runner' && sp.mid) {
    // semelle intermédiaire épaisse et claire, semelle d'usure fine en dessous
    g.add(mesh(loft({ w: (u) => FOOT(u) * 1.06 + 0.006, h: () => soleH - 0.022, base: () => 0.022, bot: () => 0.002, n: 7, endExp: 7 }), rubber(sp.mid)));
    g.add(mesh(loft({ w: (u) => FOOT(u) * 1.065 + 0.006, h: () => 0.024, bot: () => 0.002, n: 7, endExp: 7 }), soleMat));
  } else g.add(mesh(loft({ w: (u) => FOOT(u) * 1.06 + 0.006, h: () => soleH, bot: () => 0.002, n: 7, endExp: 7 }), soleMat));
  if (style === 'espadrille') {
    for (let k = 1; k < 4; k++) {
      const pts = [];
      for (let a = 0; a <= 64; a++) {
        const u = a / 64;
        pts.push(V3(-0.5 + u, (soleH * k) / 4, FOOT(u) * 1.06 * Math.sqrt(clamp01(1 - Math.pow(Math.abs(2 * u - 1), 7))) + 0.007));
      }
      g.add(tube(pts, 0.004, fabric('#b89a6c', { rough: 1 })));
    }
  }
  if (style === 'runner') {
    g.add(mesh(loft({ w: (u) => FOOT(u) * 1.035, h: () => 0.032, base: () => soleH - 0.012, n: 7, endExp: 7 }), rubber(sp.mid || sp.color2 || '#e6e4df')));
    if (sp.pod) {
      // capsules d'amorti visibles sur le flanc, au talon (une seule, ou une rangée de fenêtres)
      const podMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(sp.pod), roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.12 });
      const segs = sp.pods || 1;
      for (const sd of [-1, 1]) {
        for (let s = 0; s < segs; s++) {
          const u0 = segs > 1 ? 0.02 + s * 0.092 : 0.07, len = segs > 1 ? 0.074 : 0.16;
          const pts = [];
          for (let k = 0; k <= 10; k++) {
            const u = u0 + (k / 10) * len;
            const e = Math.sqrt(clamp01(1 - Math.pow(Math.abs(2 * u - 1), 7)));
            pts.push(V3(-0.5 + u, soleH * (segs > 1 ? 0.44 : 0.5), sd * (FOOT(u) * 1.06 * e + (segs > 1 ? -0.002 : 0.004))));
          }
          g.add(tube(pts, segs > 1 ? 0.016 : 0.014, podMat));
        }
      }
    }
    if (sp.stripe) {
      // fin liseré coloré le long de la semelle
      for (const sd of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const u = 0.3 + (k / 12) * 0.22;
          const e = Math.sqrt(clamp01(1 - Math.pow(Math.abs(2 * u - 1), 7)));
          pts.push(V3(-0.5 + u, soleH * 0.72, sd * (FOOT(u) * 1.06 * e + 0.006)));
        }
        g.add(tube(pts, 0.004, rubber(sp.stripe)));
      }
    }
  }
  if (lift) {
    const heel = loft({ L: 0.27, w: (u) => 0.125 * Math.sqrt(clamp01(1 - Math.pow(2 * u - 1, 8))), h: () => lift + 0.005, base: () => -lift, n: 8 });
    heel.translate(-0.37, 0, 0);
    g.add(mesh(heel, rubber(soleCol)));
  }

  // dessus, avec ouverture creusée
  const Hf = smooth(conf.H);
  const boot = style === 'boot' || style === 'chelsea';
  const upperW = (u) => FOOT(u) * 0.975;
  const [ou, olen, owid, odepth] = conf.open;
  const base = soleH - 0.012;
  const tint = style === 'chelsea'
    ? (u, yr, z, sy) => {
        // élastique latéral en V
        const top = Hf(u);
        const y = yr / Math.max(0.01, top);
        const half = 0.07 * (y - 0.3) / 0.7;
        return Math.abs(sy) < 0.9 && y > 0.32 && Math.abs(u - 0.3) < half ? 0.32 : 1;
      }
    : null;
  const upperGeo = loft({ w: upperW, h: Hf, base: () => base, n: style === 'runner' ? 2.4 : 2.2, carve: boot ? null : { u: ou, len: olen, wid: owid, depth: odepth, shade: lc < 0.25 ? 0.55 : 0.18 }, tint: null, endExp: 6.5 });
  const surf = upperGeo.userData.surf;
  g.add(mesh(upperGeo, up));

  if (boot) addShaft(g, sp, style, up, base, surf, Hf);
  // bourrelet du col
  const rim = [];
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const u = ou + Math.cos(a) * olen * 1.03;
    const z = Math.sin(a) * owid * 1.05;
    rim.push(V3(-0.5 + u, surf(u, z) + 0.002, z));
  }
  const sporty = style === 'sneaker' || style === 'runner';
  const soft = (hex) => (style === 'runner' ? fabric(hex, { rough: 0.75, sheen: 0.6 }) : sp.suede && !sp.lining ? suede(hex) : leather(hex, 0.3));
  const rimMat = sp.collar ? soft(sp.collar) : up.clone();
  rimMat.vertexColors = false;
  if (!boot) g.add(tube(rim, style === 'runner' ? 0.017 : style === 'sneaker' ? 0.014 : 0.011, rimMat, true));
  if (sp.lining && !boot) {
    // doublure visible à l'intérieur du col (ex. blanche sur une Gazelle)
    const pos = [];
    const idx = [];
    const R = 14, T = 56;
    for (let i = 0; i <= R; i++) {
      const r = (i / R) * 0.97;
      for (let j = 0; j < T; j++) {
        const a = (j / T) * Math.PI * 2;
        const u = ou + Math.cos(a) * olen * r, z = Math.sin(a) * owid * r;
        pos.push(-0.5 + u, surf(u, z) - odepth * Math.sqrt(Math.max(0, 1 - r * r)) + 0.003, z);
      }
    }
    for (let i = 0; i < R; i++)
      for (let j = 0; j < T; j++) {
        const a = i * T + j, b = i * T + ((j + 1) % T), c = (i + 1) * T + j, d = (i + 1) * T + ((j + 1) % T);
        idx.push(a, b, c, b, d, c);
      }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setIndex(idx);
    lg.computeVertexNormals();
    g.add(mesh(lg, fabric(sp.lining, { rough: 0.9, sheen: 0.3 }), false));
  }

  const lace = rubber(sp.laces || (lc > 0.75 ? '#d9d8d4' : lc < 0.2 ? '#2c2c2e' : '#f7f6f2'));
  const plain = up.clone();
  plain.vertexColors = false;
  const tongueMat = sp.tongue ? soft(sp.tongue) : plain;
  if (conf.laces) {
    const [from, to, count] = conf.laces;
    // languette
    const tpts = [];
    const tEnd = sporty ? to - 0.005 : to + 0.01;
    for (let k = 0; k <= 12; k++) {
      const u = from - 0.04 + (k / 12) * (tEnd - from + 0.04);
      tpts.push(V3(-0.5 + u, surf(u, 0) + 0.006, 0));
    }
    g.add(ribbon(tpts, V3(0, 0, 1), sporty ? 0.09 : 0.1, 0.012, tongueMat));
    if (sporty) {
      // languette rembourrée qui dépasse du laçage, légèrement penchée vers l'arrière
      const uf = ou + olen;
      const topY = base + Hf(ou) + (style === 'runner' ? 0.04 : 0.03);
      const pts = [V3(-0.5 + uf + 0.07, surf(uf + 0.07, 0) + 0.004, 0), V3(-0.5 + uf + 0.015, surf(uf + 0.015, 0) + 0.008, 0), V3(-0.5 + uf - 0.035, topY - 0.024, 0), V3(-0.5 + uf - 0.065, topY, 0)];
      g.add(pad(pts, V3(0, 0, 1), (t) => 0.112 - 0.018 * t, style === 'runner' ? 0.028 : 0.022, tongueMat));
      if (sp.tongueLabel) {
        // étiquette sur le haut de la languette (ex. « NIKE » sur une Killshot)
        const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const p = c.getPointAt(0.8), tg = c.getTangentAt(0.8);
        const nrm = new THREE.Vector3().crossVectors(V3(0, 0, -1), tg).normalize();
        const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.03), textMat(sp.tongueLabel.text || '', { color: sp.tongueLabel.color || '#ffffff', bg: sp.tongueLabel.bg || null, aspect: 0.062 / 0.03, weight: 800 }));
        const basis = new THREE.Matrix4().makeBasis(V3(0, 0, -1), tg.clone(), nrm);
        lab.quaternion.setFromRotationMatrix(basis);
        lab.position.copy(p).addScaledVector(nrm, (style === 'runner' ? 0.028 : 0.022) / 2 + 0.002);
        g.add(lab);
      }
      sportLaces(g, { from, to, count, upperW, surf, W: upperGeo.userData.W, H: upperGeo.userData.H, base, mat: lace });
    }
    for (let i = 0; i < (sporty ? 0 : count); i++) {
      const u = from + ((i + 0.5) / count) * (to - from);
      const ww = upperW(u) * 0.5;
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const z = -ww + (k / 8) * 2 * ww;
        pts.push(V3(-0.5 + u + (k / 8 - 0.5) * 0.02, surf(u, z) + 0.016, z));
      }
      g.add(tube(pts, 0.0075, lace));
    }
    if (formal) {
      for (const sd of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const u = from - 0.03 + (k / 12) * (to - from + 0.05);
          const z = sd * upperW(u) * (0.6 - 0.15 * (k / 12));
          pts.push(V3(-0.5 + u, surf(u, z) + 0.003, z));
        }
        g.add(tube(pts, 0.006, leather(new THREE.Color(sp.color).multiplyScalar(0.75).getStyle())));
      }
    }
  }
  const seam = (u0, ru, kz) => {
    const pts = [];
    for (let k = 0; k <= 36; k++) {
      const a = -Math.PI / 2 + (k / 36) * Math.PI;
      const u = u0 + Math.cos(a) * ru;
      const z = Math.sin(a) * upperW(u) * kz;
      pts.push(V3(-0.5 + u, surf(u, z) + 0.002, z));
    }
    g.add(tube(pts, 0.0045, leather(new THREE.Color(sp.color).multiplyScalar(0.7).getStyle())));
  };
  if (style === 'oxford') seam(0.8, 0.02, 0.97);
  if (style === 'loafer' || style === 'espadrille') seam(0.68, 0.13, 0.68);
  if (style === 'loafer') {
    const u = 0.46;
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const z = -upperW(u) * 1.0 + (k / 16) * 2 * upperW(u);
      pts.push(V3(-0.5 + u, surf(u, z * 0.99) + 0.004, z * 0.99));
    }
    g.add(ribbon(pts, V3(1, 0, 0), 0.045, 0.008, leather(new THREE.Color(sp.color).multiplyScalar(0.88).getStyle())));
  }
  if (sporty && (sp.accent || sp.overlay || sp.layered || sp.toeCap || sp.heelCap || sp.eyestay || sp.heelTab || sp.text)) {
    decorate(g, sp, upperGeo, base, style === 'runner' ? 2.4 : 2.2, up);
  } else if (style === 'sneaker' || style === 'runner') {
    // liseré à la jonction semelle / dessus
    const pts = [];
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      const u = 0.5 - Math.cos(a) * 0.5 * 0.995;
      const z = Math.sin(a) >= 0 ? 1 : -1;
      const W = upperGeo.userData.W(u) * 1.002;
      pts.push(V3(-0.5 + u, soleH + 0.004, z * W * Math.min(1, Math.abs(Math.sin(a)) * 4)));
    }
    void pts;
    // renfort de talon ton sur ton
    const acc = sp.color2 ? fabric(sp.color2) : fabric(new THREE.Color(sp.color).lerp(new THREE.Color(lc > 0.6 ? '#9a9a9a' : '#ffffff'), lc > 0.6 ? 0.12 : 0.2).getStyle());
    for (const sd of [-1, 1]) {
      const pts2 = [];
      for (let k = 0; k <= 16; k++) {
        const u = 0.14 + (k / 16) * 0.46;
        const yr = Hf(u) * (0.32 + 0.3 * Math.sin((k / 16) * Math.PI));
        const W = upperGeo.userData.W(u);
        const hh = Hf(u);
        const zz = W * Math.pow(Math.max(0, 1 - Math.pow(yr / hh, 2.2)), 1 / 2.2);
        pts2.push(V3(-0.5 + u, base + yr, sd * (zz + 0.004)));
      }
      g.add(tube(pts2, 0.011, acc));
    }
  }
  if (lift) g.position.y = lift;
  return g;
}

/**
 * Empiècements et logos posés sur les flancs d'une basket, comme des décalcomanies épousant le
 * dessus : virgule, trois bandes, « N », renfort bas (pare-boue), bout, talon et œillets d'une
 * autre matière, patte de talon, et textes (nom du modèle).
 */
function decorate(g, sp, upperGeo, base, n, up) {
  const W = upperGeo.userData.W, H = upperGeo.userData.H;
  const lc = lumOf(sp.color);
  const sidePt = (u, s, sd, off) => {
    s = Math.max(0.005, Math.min(0.94, s));
    const k = Math.pow(Math.max(0, 1 - Math.pow(s, n)), 1 / n);
    // décalage le long de la normale approchée de la section
    const nz = Math.pow(1 - s, 0.5), ny = Math.pow(s, 0.8);
    const l = Math.hypot(nz, ny) || 1;
    return V3(-0.5 + u, base + s * H(u) + (off * ny) / l, sd * (k * W(u) + (off * nz) / l));
  };
  const HS = 0.2; // une unité de hauteur relative ≈ 0,2 de longueur de chaussure
  // keys : [u, s, demi-largeur] le long d'une ligne médiane ; mirror : écriture lisible des deux côtés
  // opts.serr : bords dentelés (bandes Adidas) ; opts.uv : texture (texte) lisible des deux côtés
  const decal = (keys, mat, off, mirror = false, rough = 0, opts = {}) => {
    for (const sd of [-1, 1]) {
      // bruit déterministe pour des bords de daim brut, différent de chaque côté
      const jag = (i, e) => (rough ? 1 + rough * (Math.sin(i * 1.9 + e * 5.1 + sd) * 0.45 + Math.sin(i * 5.3 + e * 1.7) * 0.3 + Math.sin(i * 13.1 + e * 3.3) * 0.25) : 1);
      const flip = opts.uv && sd < 0;
      let ks = mirror && sd < 0 ? keys.map(([u, s2, w]) => [2 * 0.45 - u, s2, w]) : keys;
      if (flip) ks = ks.slice().reverse();
      const curve = new THREE.CatmullRomCurve3(ks.map(([u, s2]) => V3(u, s2 * HS, 0)), false, 'centripetal');
      const wf = smooth(ks.map(([, , w], i) => [i / (ks.length - 1), w]));
      const N = rough ? 110 : opts.serr ? 90 : 40, M = 6;
      const pos = [];
      const uv = [];
      const idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const p = curve.getPoint(t);
        const tg = curve.getTangent(t);
        const w = wf(t);
        for (let j = 0; j <= M; j++) {
          let f = ((j / M) * 2 - 1) * jag(i, j < M / 2 ? 0 : 1);
          if (opts.serr && (j === 0 || j === M)) f *= 1 + opts.serr * (i % 2 ? 1 : -1);
          const q = sidePt(p.x - tg.y * w * f, (p.y + tg.x * w * f) / HS, sd, off);
          pos.push(q.x, q.y, q.z);
          uv.push(t, flip ? 1 - j / M : j / M);
        }
      }
      for (let i = 0; i < N; i++)
        for (let j = 0; j < M; j++) {
          const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (opts.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      g.add(mesh(geo, mat, false));
    }
  };
  const tone = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(k > 0 ? '#ffffff' : '#000000'), Math.abs(k)).getStyle();
  const overlayMat = (hex) => (sp.overlayLeather ? leather(hex, 0.4) : suede(hex));
  if (sp.layered) {
    // daim superposé aux bords bruts : talon, pare-boue, aile centrale, œillets et bout
    const light = suede(sp.overlayColor || tone(sp.color, 0.25));
    const deep = suede(sp.darkColor || tone(sp.color, -0.25));
    decal([[0.0, 0.42, 0.085], [0.12, 0.42, 0.085], [0.22, 0.36, 0.06], [0.3, 0.26, 0.04]], light, 0.0032, false, 0.15);
    decal([[0.05, 0.3, 0.05], [0.28, 0.21, 0.056], [0.58, 0.19, 0.056], [0.86, 0.25, 0.05], [0.985, 0.36, 0.035]], light, 0.0036, false, 0.2);
    decal([[0.1, 0.7, 0.03], [0.24, 0.62, 0.042], [0.4, 0.53, 0.038], [0.52, 0.43, 0.02]], light, 0.0044, false, 0.18);
    decal([[0.36, 0.86, 0.016], [0.5, 0.84, 0.02], [0.66, 0.78, 0.02], [0.74, 0.7, 0.012]], light, 0.0046, false, 0.17);
    decal([[0.04, 0.82, 0.03], [0.12, 0.84, 0.03]], deep, 0.005, false, 0.12);
    decal([[0.62, 0.36, 0.022], [0.74, 0.3, 0.024], [0.82, 0.3, 0.014]], deep, 0.0048, false, 0.15);
  } else if (sp.overlay) {
    const oc = sp.overlayColor || (lc > 0.8 ? '#d6d7d9' : tone(sp.color, lc > 0.35 ? -0.16 : 0.12));
    const om = sp.suede || /runner/.test(sp.model) ? suede(oc) : leather(oc, 0.4);
    decal([[0.07, 0.3, 0.045], [0.25, 0.2, 0.05], [0.55, 0.17, 0.05], [0.85, 0.24, 0.05], [0.97, 0.34, 0.035]], om, 0.0035);
  }
  // pièces d'une autre matière (ex. daim gris clair sur le cuir d'une Killshot)
  if (sp.heelCap) decal([[0.0, 0.42, 0.088], [0.1, 0.42, 0.088], [0.17, 0.36, 0.066], [0.215, 0.26, 0.04]], overlayMat(sp.heelCap), 0.0034);
  if (sp.toeCap) decal([[0.6, 0.15, 0.02], [0.74, 0.17, 0.03], [0.88, 0.21, 0.044], [0.985, 0.3, 0.052]], overlayMat(sp.toeCap), 0.0034);
  if (sp.eyestay) decal([[0.35, 0.87, 0.017], [0.5, 0.855, 0.022], [0.62, 0.82, 0.022], [0.7, 0.76, 0.012]], overlayMat(sp.eyestay), 0.0038);
  if (sp.heelTab) decal([[0.025, 0.04, 0.05], [0.025, 0.5, 0.046], [0.03, 0.96, 0.042]], leather(sp.heelTab, 0.4), 0.0052);
  const ac = sp.accentColor || (sp.accent === 'stripes' ? '#f6f5f1' : sp.accent === 'nlogo' ? (lc > 0.6 ? '#8e9095' : '#e9eaec') : tone(sp.color, lc > 0.6 ? -0.12 : 0.18));
  const am = leather(ac, 0.45);
  const nMark = (L, R, B, T, w, fill, outline, off) => {
    const strokes = [[[L, B], [L, T]], [[L, T], [R, B]], [[R, B], [R, T]]];
    const d = (T - B) * 0.05;
    if (outline) {
      const om = leather(outline, 0.3);
      for (const [a, b] of strokes) decal([[a[0], a[1] - d, w * 1.65], [b[0], b[1] + (b[1] > a[1] ? d : -d), w * 1.65]], om, off - 0.001, true);
    }
    for (const [a, b] of strokes) decal([[a[0], a[1], w], [b[0], b[1], w]], fill, off, true);
  };
  if (sp.accent === 'swoosh') {
    decal([[0.1, 0.7, 0.002], [0.24, 0.55, 0.012], [0.38, 0.4, 0.023], [0.49, 0.31, 0.03], [0.56, 0.285, 0.028], [0.605, 0.33, 0.02], [0.63, 0.43, 0.011], [0.643, 0.53, 0.002]], am, 0.006);
  } else if (sp.accent === 'stripes') {
    for (let k = 0; k < 3; k++) decal([[0.5 + k * 0.058, 0.7, 0.012], [0.33 + k * 0.058, 0.04, 0.012]], am, 0.006, false, 0, { serr: sp.serrated ? 0.22 : 0 });
  } else if (sp.accent === 'nlogo') {
    nMark(0.37, 0.53, 0.2, 0.62, 0.011, am, sp.accentOutline, 0.0076);
  }
  // petit « N » près du bout du laçage
  if (sp.toeLogo) nMark(0.69, 0.725, 0.74, 0.86, 0.0042, leather(sp.toeLogo, 0.3), null, 0.0078);
  // textes : [u début, s début], [u fin, s fin], hauteur (demi-largeur), couleur, dorure
  for (const tx of sp.text || []) {
    const [[u0, s0], [u1, s1]] = tx.at;
    const hw = tx.h || 0.012;
    const len = Math.hypot(u1 - u0, (s1 - s0) * HS);
    decal([[u0, s0, hw], [u1, s1, hw]], textMat(tx.t, { color: tx.color, aspect: len / (2 * hw * 1.25), metal: tx.metal, serif: tx.serif, spacing: tx.spacing || 0, weight: tx.weight || 700 }), 0.0072, false, 0, { uv: true });
  }
  void up;
}

/** Laçage croisé d'une basket, avec nœud et bouts qui retombent sur les côtés. */
function sportLaces(g, { from, to, count, upperW, surf, W, H, base, mat }) {
  const us = Array.from({ length: count }, (_, i) => from + ((i + 0.5) / count) * (to - from)); // 0 : côté talon
  const eye = (i, sd) => [us[i], sd * upperW(us[i]) * 0.5];
  const P = (u, z, lift) => V3(-0.5 + u, surf(u, z) + lift, z);
  const r = 0.0066;
  const seg = (a, b, hi) => {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push(P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.011 + 0.007 * Math.sin(Math.PI * t) + hi));
    }
    g.add(tube(pts, r, mat));
  };
  const last = count - 1;
  seg(eye(last, -1), eye(last, 1), 0);
  for (let i = last; i > 0; i--) {
    seg(eye(i, -1), eye(i - 1, 1), 0.0035);
    seg(eye(i, 1), eye(i - 1, -1), 0);
  }
  // nœud et boucles posées sur le laçage
  const u0 = us[0] - 0.006;
  const zw = upperW(u0);
  const top = (u, z, lift) => V3(-0.5 + u, surf(u, Math.sign(z) * Math.min(Math.abs(z), zw * 0.62)) + lift, z);
  const knot = top(u0, 0, 0.024);
  g.add(tube([knot.clone().add(V3(0.006, 0, -0.012)), knot, knot.clone().add(V3(-0.006, 0, 0.012))], r * 1.4, mat));
  for (const sd of [-1, 1]) {
    g.add(tube([knot, top(u0 + 0.02, sd * zw * 0.36, 0.026), top(u0 + 0.026, sd * zw * 0.7, 0.016), top(u0 + 0.004, sd * zw * 0.8, 0.014), top(u0 - 0.01, sd * zw * 0.45, 0.022), knot], r, mat));
    // bout qui retombe sur le flanc
    const ue = u0 - 0.02 - (sd > 0 ? 0.012 : 0);
    g.add(tube([knot, top(u0 - 0.012, sd * zw * 0.4, 0.022), top(ue, sd * zw * 0.8, 0.012), V3(-0.5 + ue - 0.006, base + H(ue) * 0.62, sd * (W(ue) * 0.86 + 0.012)), V3(-0.5 + ue - 0.01, base + H(ue) * 0.36, sd * (W(ue) * 0.98 + 0.01))], r, mat));
  }
}

/** Tige des bottines : un fût ovale ouvert en haut, intérieur sombre. */
function addShaft(g, sp, style, up, base, surf, Hf) {
  const cx = -0.5 + 0.2, rx = 0.165, rz = 0.128, top = 0.52;
  const mat = up.clone();
  mat.vertexColors = false;
  const h = top - base;
  const outer = new THREE.CylinderGeometry(0.97, 1, h, 96, 24, true);
  outer.translate(0, base + h / 2, 0);
  outer.scale(rx, 1, rz);
  // léger galbe vers l'avant en bas
  const p = outer.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), x = p.getX(i);
    const t = 1 - (y - base) / h;
    if (x > 0) p.setX(i, x * (1 + 0.5 * t * t));
  }
  outer.computeVertexNormals();
  const shaft = mesh(outer, mat);
  shaft.position.x = cx;
  g.add(shaft);
  const inner = mesh(new THREE.CylinderGeometry(0.93, 0.93, 0.25, 64, 1, true), dark('#26262a'));
  inner.scale.set(rx, 1, rz);
  inner.position.set(cx, top - 0.125, 0);
  g.add(inner);
  const floor = mesh(new THREE.CircleGeometry(0.93, 64), dark('#1f1f22'));
  floor.rotation.x = -Math.PI / 2;
  floor.scale.set(rx, rz, 1);
  floor.position.set(cx, top - 0.2, 0);
  g.add(floor);
  const rim = mesh(new THREE.TorusGeometry(1, 0.06, 16, 96), mat);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(rx * 0.985, rz * 0.985, 0.2);
  rim.position.set(cx, top, 0);
  g.add(rim);
  const lc = lumOf(sp.color);
  if (style === 'boot') {
    const lace = rubber(lc < 0.2 ? '#2c2c2e' : '#3a2a20');
    for (let k = 0; k < 4; k++) {
      const y = top - 0.05 - k * 0.075;
      const t = 1 - (y - base) / h;
      const xf = cx + rx * (1 + 0.5 * t * t) + 0.004;
      const pts = [V3(xf - 0.03, y - 0.012, -rz * 0.55), V3(xf, y, -rz * 0.2), V3(xf + 0.004, y + 0.004, 0), V3(xf, y, rz * 0.2), V3(xf - 0.03, y - 0.012, rz * 0.55)];
      g.add(tube(pts, 0.0075, lace));
    }
    g.add(ribbon([V3(cx + rx - 0.01, top + 0.03, 0), V3(cx + rx + 0.012, top - 0.1, 0), V3(cx + rx + 0.04, base + 0.12, 0)], V3(0, 0, 1), 0.09, 0.012, mat));
  } else {
    // élastiques latéraux et tirette
    const elastic = fabric('#1f1f21', { rough: 0.9 });
    for (const sd of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(-0.05, 0.2);
      sh.lineTo(0.05, 0.2);
      sh.quadraticCurveTo(0.012, 0.02, 0, 0);
      sh.quadraticCurveTo(-0.012, 0.02, -0.05, 0.2);
      const el = mesh(slab(sh, 0.004, 0.003, 2), elastic);
      el.position.set(cx, top - 0.215, sd * (rz + 0.004));
      g.add(el);
    }
    const tab = mesh(roundedBox(0.012, 0.09, 0.05, 0.005), elastic);
    tab.position.set(cx - rx - 0.004, top + 0.01, 0);
    g.add(tab);
  }
  void surf;
  void Hf;
}

function sandal(sp, slide) {
  const g = new THREE.Group();
  const bedH = slide ? 0.06 : 0.045;
  g.add(mesh(loft({ w: (u) => FOOT(u) * 1.02, h: () => bedH, bot: () => 0.002, n: 8 }), slide ? rubber(lumOf(sp.color) < 0.25 ? '#2a2a2c' : '#efede8') : leather(new THREE.Color(sp.color).lerp(new THREE.Color('#e9dccb'), 0.55).getStyle(), 0.15)));
  const strapMat = slide ? mainMat(sp) : leather(sp.color, 0.3);
  const arch = (u, height, width, wide) => {
    const pts = [];
    const r = FOOT(u) * width;
    for (let k = 0; k <= 24; k++) {
      const a = Math.PI * (k / 24);
      pts.push(V3(-0.5 + u, bedH + Math.sin(a) * height - 0.004, -Math.cos(a) * r));
    }
    g.add(ribbon(pts, V3(1, 0, 0), wide, 0.02, strapMat));
  };
  if (slide) arch(0.6, 0.11, 1.0, 0.28);
  else {
    arch(0.5, 0.1, 1.0, 0.07);
    arch(0.7, 0.085, 1.0, 0.07);
    arch(0.17, 0.12, 0.95, 0.045);
  }
  return g;
}

function pair(make) {
  const g = new THREE.Group();
  const a = make();
  const b = make();
  a.position.z += 0.17;
  b.position.z -= 0.2;
  b.position.x -= 0.16;
  g.add(a, b);
  return g;
}

/* ---------------- Accessoires ---------------- */

function cap(sp) {
  const g = new THREE.Group();
  const m = mainMat(sp);
  const crown = mesh(new THREE.SphereGeometry(0.5, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), m);
  crown.scale.set(1, 0.78, 1);
  g.add(crown);
  const seam = fabric(new THREE.Color(sp.color).multiplyScalar(0.78).getStyle());
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const t = (k / 16) * (Math.PI / 2);
      pts.push(V3(Math.cos(a) * Math.cos(t) * 0.503, Math.sin(t) * 0.39 + 0.002, Math.sin(a) * Math.cos(t) * 0.503));
    }
    g.add(tube(pts, 0.005, seam));
  }
  const btn = mesh(new THREE.SphereGeometry(0.035, 24, 12), m);
  btn.scale.y = 0.5;
  btn.position.y = 0.39;
  g.add(btn);
  // visière
  const visor = new THREE.Shape();
  visor.moveTo(-0.46, 0.18);
  visor.bezierCurveTo(-0.44, 1.05, 0.44, 1.05, 0.46, 0.18);
  visor.bezierCurveTo(0.3, 0.6, -0.3, 0.6, -0.46, 0.18);
  const vg = slab(visor, 0.012, 0.01, 4);
  vg.rotateX(Math.PI / 2);
  const p = vg.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.22 * Math.pow(p.getX(i), 2) - 0.12 * Math.max(0, p.getZ(i) - 0.45));
  vg.computeVertexNormals();
  const vm = mesh(vg, m);
  vm.position.set(0, 0.035, 0);
  vm.rotation.y = Math.PI / 2;
  g.add(vm);
  // bandeau
  const band = mesh(new THREE.TorusGeometry(0.5, 0.014, 12, 96), seam);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.012;
  g.add(band);
  return g;
}

function ribbed(geo, amp, freq) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + amp * Math.cos(a * freq);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

function beanie(sp) {
  const g = new THREE.Group();
  const m = fabric(sp.color, { rough: 0.95, sheen: 0.8 });
  const prof = [];
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    const a = t * (Math.PI / 2);
    prof.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.47), 0.2 + Math.sin(a) * 0.52));
  }
  prof.unshift(new THREE.Vector2(0.47, 0.18));
  const crown = mesh(ribbed(new THREE.LatheGeometry(prof, 160), 0.012, 64), m);
  g.add(crown);
  const cuffProf = [new THREE.Vector2(0.47, 0), new THREE.Vector2(0.5, 0.005), new THREE.Vector2(0.515, 0.04), new THREE.Vector2(0.515, 0.2), new THREE.Vector2(0.5, 0.235), new THREE.Vector2(0.47, 0.24)];
  const cuff = mesh(ribbed(new THREE.LatheGeometry(cuffProf, 160), 0.018, 80), m);
  g.add(cuff);
  return g;
}

function hat(sp) {
  const g = new THREE.Group();
  const m = suede(sp.color);
  const prof = [new THREE.Vector2(0.001, 0.36), new THREE.Vector2(0.18, 0.37), new THREE.Vector2(0.27, 0.35), new THREE.Vector2(0.3, 0.3), new THREE.Vector2(0.31, 0.04), new THREE.Vector2(0.31, 0)];
  const cg = new THREE.LatheGeometry(prof, 128);
  const p = cg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > 0.2) {
      // creux central et pincement avant
      const dent = 0.1 * Math.exp(-((x * x) / 0.02 + (z * z) / 0.004)) * ((y - 0.2) / 0.17);
      const pinch = 1 - 0.3 * Math.max(0, x / 0.3) * ((y - 0.2) / 0.17);
      p.setY(i, y - dent);
      p.setZ(i, z * pinch);
    }
    p.setX(i, x * 1.12);
  }
  cg.computeVertexNormals();
  g.add(mesh(cg, m));
  const bprof = [new THREE.Vector2(0.3, 0.012), new THREE.Vector2(0.62, 0.006), new THREE.Vector2(0.66, 0.0), new THREE.Vector2(0.62, -0.006), new THREE.Vector2(0.3, -0.008)];
  const bg = new THREE.LatheGeometry(bprof, 160);
  const bp = bg.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), z = bp.getZ(i);
    const r = Math.hypot(x, z);
    bp.setX(i, x * 1.1);
    bp.setY(i, bp.getY(i) + Math.max(0, r - 0.4) * 0.22 * (0.15 + 0.85 * (1 / (1 + Math.exp(x / 0.08)))) * (1 + Math.abs(z) * 0.5));
  }
  bg.computeVertexNormals();
  g.add(mesh(bg, m));
  const band = mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.06, 128, 1, true), dark(sp.color2 || '#1e1e20'));
  band.material.side = THREE.DoubleSide;
  band.scale.x = 1.12;
  band.position.y = 0.04;
  g.add(band);
  return g;
}

function scarf(sp) {
  const g = new THREE.Group();
  const m = fabric(sp.color, { rough: 0.95, sheen: 0.9 });
  const fold = (w, d, y, x) => {
    const b = mesh(roundedBox(w, 0.06, d, 0.028), m);
    b.position.set(x, y, 0);
    return b;
  };
  for (let i = 0; i < 4; i++) g.add(fold(0.9, 0.5, 0.03 + i * 0.055, i * 0.012));
  // franges
  const fr = fabric(new THREE.Color(sp.color).multiplyScalar(0.92).getStyle(), { rough: 1 });
  for (let k = 0; k < 22; k++) {
    const z = -0.22 + (k / 21) * 0.44;
    g.add(tube([V3(0.47, 0.03, z), V3(0.53, 0.02, z + 0.004), V3(0.58, 0.012, z)], 0.006, fr));
  }
  if (sp.color2) {
    const st = fabric(sp.color2, { rough: 0.95 });
    for (const x of [0.2, 0.32]) {
      const s = mesh(roundedBox(0.04, 0.062, 0.502, 0.01), st);
      s.position.set(x + 0.036, 0.03 + 3 * 0.055, 0);
      g.add(s);
    }
  }
  return g;
}

function handShape() {
  const s = new THREE.Shape();
  // contour d'une main à plat (paume vers le bas), doigts vers +y
  s.moveTo(-0.17, -0.42);
  s.lineTo(-0.18, -0.05);
  s.quadraticCurveTo(-0.32, 0.06, -0.33, 0.16); // pouce
  s.quadraticCurveTo(-0.33, 0.22, -0.28, 0.2);
  s.quadraticCurveTo(-0.22, 0.12, -0.15, 0.1);
  const fingers = [[-0.12, 0.42], [-0.03, 0.5], [0.06, 0.47], [0.145, 0.36]];
  let x = -0.15;
  for (const [fx, top] of fingers) {
    s.lineTo(fx - 0.04, top - 0.05);
    s.quadraticCurveTo(fx, top + 0.04, fx + 0.04, top - 0.05);
    x = fx + 0.045;
    s.lineTo(x, 0.16);
  }
  s.lineTo(0.18, 0.12);
  s.lineTo(0.18, -0.42);
  s.quadraticCurveTo(0, -0.45, -0.17, -0.42);
  return s;
}

function gloves(sp) {
  const g = new THREE.Group();
  const m = sp.leather || !sp.suede ? leather(sp.color, 0.35) : suede(sp.color);
  for (const [dx, dz, rot, flip] of [[0.12, 0.05, -0.25, 1], [-0.12, -0.1, 0.2, -1]]) {
    const geo = slab(handShape(), 0.035, 0.03, 5);
    const h = mesh(geo, m);
    h.rotation.x = -Math.PI / 2;
    h.rotation.z = rot;
    h.scale.set(flip, 1, 1);
    h.position.set(dx, 0.035 + (flip < 0 ? 0.075 : 0), dz);
    g.add(h);
    const cuff = mesh(roundedBox(0.37, 0.07, 0.08, 0.03), m);
    cuff.position.set(0, 0, 0);
    h.add(cuff);
    cuff.position.set(0.005, -0.42, 0);
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1, 1, 1);
  }
  return g;
}

function sunglasses(sp) {
  const g = new THREE.Group();
  const frameMat = lumOf(sp.color) > 0.55 || /^#(c|d|e)/i.test(sp.color) ? metal(sp.color) : leather(sp.color, 1);
  const lensShape = () => {
    const s = new THREE.Shape();
    s.moveTo(-0.2, 0.09);
    s.quadraticCurveTo(0, 0.12, 0.2, 0.1);
    s.quadraticCurveTo(0.24, 0.0, 0.17, -0.1);
    s.quadraticCurveTo(0.08, -0.17, -0.1, -0.15);
    s.quadraticCurveTo(-0.23, -0.1, -0.2, 0.09);
    return s;
  };
  for (const side of [-1, 1]) {
    const lens = mesh(slab(lensShape(), 0.012, 0.008, 3), glass());
    lens.scale.set(-side, 1, 1);
    lens.position.set(side * 0.25, 0, 0);
    g.add(lens);
    const rimS = lensShape();
    const pts = rimS.getSpacedPoints(80).map((p) => V3(side * 0.25 - side * p.x * 1.0, p.y, 0.0));
    g.add(tube(pts, 0.016, frameMat, true));
    // branche
    g.add(tube([V3(side * 0.47, 0.06, -0.005), V3(side * 0.49, 0.06, -0.15), V3(side * 0.49, 0.055, -0.55), V3(side * 0.48, 0.0, -0.66)], 0.012, frameMat));
  }
  g.add(tube([V3(-0.06, 0.06, 0), V3(0, 0.085, 0.008), V3(0.06, 0.06, 0)], 0.012, frameMat));
  g.rotation.x = -0.15;
  g.position.y = 0.16;
  return g;
}

function belt(sp) {
  const g = new THREE.Group();
  const m = leather(sp.color, 0.45);
  const strapW = 0.11, th = 0.016;
  for (let i = 0; i < 3; i++) {
    const r = 0.27 + i * 0.022;
    const prof = [new THREE.Vector2(r, 0), new THREE.Vector2(r + th, 0), new THREE.Vector2(r + th, strapW), new THREE.Vector2(r, strapW), new THREE.Vector2(r, 0)];
    const ring = mesh(new THREE.LatheGeometry(prof, 128), m);
    g.add(ring);
  }
  // extrémité qui sort de l'enroulement + boucle
  const rOut = 0.27 + 2 * 0.022 + th;
  const tail = mesh(roundedBox(0.26, strapW, th, 0.006), m);
  tail.position.set(0.13, strapW / 2, rOut);
  g.add(tail);
  const buckleShape = roundedRect(0.1, 0.15, 0.025);
  const hole = roundedRect(0.06, 0.11, 0.015);
  buckleShape.holes.push(hole);
  const buckle = mesh(slab(buckleShape, 0.012, 0.008, 4), metal(sp.color2 || '#d9dbe0'));
  buckle.position.set(0.27, strapW / 2, rOut + 0.012);
  g.add(buckle);
  const prong = mesh(roundedBox(0.075, 0.012, 0.012, 0.005), metal(sp.color2 || '#d9dbe0'));
  prong.position.set(0.25, strapW / 2, rOut + 0.022);
  g.add(prong);
  return g;
}

function watch(sp) {
  const g = new THREE.Group();
  const caseMat = metal(sp.leather ? '#d9dbe0' : sp.color);
  const strapMat = leather(sp.leather ? sp.color : '#1f1f21', 0.25);
  const prof = [new THREE.Vector2(0.001, 0.07), new THREE.Vector2(0.17, 0.07), new THREE.Vector2(0.2, 0.06), new THREE.Vector2(0.215, 0.035), new THREE.Vector2(0.205, 0.005), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.001, 0)];
  g.add(mesh(new THREE.LatheGeometry(prof, 96), caseMat));
  const dial = mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.004, 96), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(sp.color2 || (lumOf(sp.color) < 0.3 ? '#1a1c22' : '#f4f4f2')), roughness: 0.4, clearcoat: 1 }));
  dial.position.y = 0.072;
  g.add(dial);
  const handMat = metal('#d9dbe0');
  const tick = lumOf(sp.color2 || '#f4f4f2') > 0.5 ? dark('#2a2a2e') : handMat;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const t = mesh(new THREE.BoxGeometry(k % 3 ? 0.008 : 0.012, 0.004, k % 3 ? 0.022 : 0.034), tick, false);
    t.position.set(Math.sin(a) * 0.14, 0.076, Math.cos(a) * 0.14);
    t.rotation.y = a;
    g.add(t);
  }
  const hand = (len, w, a) => {
    const h = mesh(new THREE.BoxGeometry(w, 0.004, len), tick, false);
    h.geometry.translate(0, 0, len / 2);
    h.rotation.y = a;
    h.position.y = 0.08;
    g.add(h);
  };
  hand(0.1, 0.012, 2.1);
  hand(0.14, 0.008, -0.6);
  const crown = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.035, 24), caseMat);
  crown.rotation.z = Math.PI / 2;
  crown.position.set(0.225, 0.035, 0);
  g.add(crown);
  const cover = mesh(new THREE.SphereGeometry(0.17, 64, 16, 0, Math.PI * 2, 0, 0.35), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0, thickness: 0.01, transparent: true, opacity: 0.25 }), false);
  cover.scale.y = 0.25;
  cover.position.y = 0.06;
  g.add(cover);
  // bracelet : deux pans qui retombent
  for (const s of [-1, 1]) {
    const pts = [V3(0, 0.035, s * 0.17), V3(0, 0.03, s * 0.32), V3(0, -0.02, s * 0.48), V3(0, -0.1, s * 0.6)];
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 48, 1, 24, false);
    // section aplatie (large et fine)
    const p = geo.attributes.position;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 25) / 48;
      const c = curve.getPointAt(Math.min(1, t));
      tmp.set(p.getX(i) - c.x, p.getY(i) - c.y, p.getZ(i) - c.z);
      p.setXYZ(i, c.x + tmp.x * 0.13, c.y + tmp.y * 0.018, c.z + tmp.z * 0.018);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, strapMat));
  }
  g.position.y = 0.1;
  return g;
}

function bag(sp, backpack) {
  const g = new THREE.Group();
  const m = sp.leather ? leather(sp.color, 0.4) : sp.suede ? suede(sp.color) : backpack ? fabric(sp.color, { rough: 0.85 }) : leather(sp.color, 0.4);
  const trim = backpack ? fabric(new THREE.Color(sp.color).multiplyScalar(0.75).getStyle()) : leather(new THREE.Color(sp.color).multiplyScalar(0.8).getStyle(), 0.4);
  if (backpack) {
    const body = mesh(slab(roundedRect(0.62, 0.86, 0.16), 0.2, 0.06, 6), m);
    body.position.y = 0.49;
    g.add(body);
    const pocket = mesh(slab(roundedRect(0.48, 0.32, 0.08), 0.06, 0.03, 5), m);
    pocket.position.set(0, 0.3, 0.14);
    g.add(pocket);
    g.add(tube([V3(-0.19, 0.48, 0.17), V3(0, 0.49, 0.175), V3(0.19, 0.48, 0.17)], 0.008, dark('#1f1f21')));
    // fermeture éclair arrondie du haut
    const z = [];
    for (let k = 0; k <= 30; k++) {
      const a = Math.PI * (k / 30);
      z.push(V3(-Math.cos(a) * 0.3, 0.6 + Math.sin(a) * 0.29, 0.131));
    }
    g.add(tube(z, 0.007, dark('#1f1f21')));
    g.add(tube([V3(-0.08, 0.93, 0), V3(-0.05, 1.0, 0), V3(0.05, 1.0, 0), V3(0.08, 0.93, 0)], 0.018, trim));
    for (const s of [-1, 1]) g.add(tube([V3(s * 0.18, 0.9, -0.14), V3(s * 0.25, 0.7, -0.2), V3(s * 0.26, 0.35, -0.2), V3(s * 0.2, 0.12, -0.14)], 0.03, trim));
    g.scale.setScalar(0.95);
  } else {
    const body = mesh(slab(roundedRect(0.78, 0.56, 0.08), 0.18, 0.05, 6), m);
    body.position.y = 0.33;
    g.add(body);
    const flapS = new THREE.Shape();
    flapS.moveTo(-0.39, 0.06);
    flapS.lineTo(0.39, 0.06);
    flapS.lineTo(0.39, -0.2);
    flapS.quadraticCurveTo(0.39, -0.3, 0.29, -0.3);
    flapS.lineTo(-0.29, -0.3);
    flapS.quadraticCurveTo(-0.39, -0.3, -0.39, -0.2);
    flapS.lineTo(-0.39, 0.06);
    const flap = mesh(slab(flapS, 0.012, 0.01, 4), m);
    flap.position.set(0, 0.6, 0.15);
    g.add(flap);
    const clasp = mesh(roundedBox(0.08, 0.05, 0.02, 0.008), metal('#d9dbe0'));
    clasp.position.set(0, 0.32, 0.17);
    g.add(clasp);
    // bandoulière
    g.add(tube([V3(-0.4, 0.55, 0), V3(-0.42, 0.85, 0.02), V3(-0.2, 1.08, 0.03), V3(0.2, 1.08, 0.03), V3(0.42, 0.85, 0.02), V3(0.4, 0.55, 0)], 0.016, trim));
  }
  return g;
}

function tie(sp, bow) {
  const g = new THREE.Group();
  const tex = sp.color2 ? stripes(sp.color, sp.color2) : null;
  const m = new THREE.MeshPhysicalMaterial({ color: tex ? 0xffffff : new THREE.Color(sp.color), map: tex, roughness: 0.38, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.4 });
  if (bow) {
    const lobe = new THREE.Shape();
    lobe.moveTo(0, 0.04);
    lobe.quadraticCurveTo(0.12, 0.08, 0.26, 0.13);
    lobe.quadraticCurveTo(0.31, 0, 0.26, -0.13);
    lobe.quadraticCurveTo(0.12, -0.08, 0, -0.04);
    for (const s of [-1, 1]) {
      const l = mesh(slab(lobe, 0.04, 0.03, 5), m);
      l.scale.set(s, 1, 1);
      g.add(l);
    }
    const knot = mesh(roundedBox(0.08, 0.12, 0.09, 0.03), m);
    g.add(knot);
    g.rotation.x = -Math.PI / 2 + 0.5;
    g.position.y = 0.12;
  } else {
    const s = new THREE.Shape();
    s.moveTo(-0.05, 0.5);
    s.lineTo(0.05, 0.5);
    s.lineTo(0.035, 0.39);
    s.lineTo(0.1, -0.38);
    s.lineTo(0, -0.5);
    s.lineTo(-0.1, -0.38);
    s.lineTo(-0.035, 0.39);
    s.lineTo(-0.05, 0.5);
    const geo = slab(s, 0.012, 0.012, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.08 * Math.sin((p.getY(i) + 0.5) * Math.PI * 1.2));
    geo.computeVertexNormals();
    const t = mesh(geo, m);
    t.rotation.x = -Math.PI / 2;
    t.rotation.z = 0.5;
    t.position.y = 0.03;
    g.add(t);
    const knot = mesh(slab((() => { const k = new THREE.Shape(); k.moveTo(-0.06, 0.06); k.lineTo(0.06, 0.06); k.lineTo(0.035, -0.06); k.lineTo(-0.035, -0.06); k.lineTo(-0.06, 0.06); return k; })(), 0.04, 0.02, 4), m);
    knot.rotation.x = -Math.PI / 2;
    knot.rotation.z = 0.5;
    knot.position.set(-0.23, 0.06, -0.42);
    g.add(knot);
  }
  return g;
}

function stripes(a, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = b;
  g.lineWidth = 22;
  for (let x = -256; x < 512; x += 80) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 256, 256);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

/* ---------------- Bijoux ---------------- */

/** Chaîne gourmette posée en boucle. */
function chainLoop(sp, { rx, rz, links, linkR, wire }) {
  const g = new THREE.Group();
  const m = metal(sp.color);
  const geo = new THREE.TorusGeometry(linkR, wire, 12, 32);
  geo.scale(1.45, 1, 1);
  const curve = new THREE.EllipseCurve(0, 0, rx, rz);
  for (let i = 0; i < links; i++) {
    const t = i / links;
    const p = curve.getPoint(t);
    const q = curve.getTangent(t);
    const l = mesh(geo, m);
    l.position.set(p.x, wire + linkR * (i % 2 ? 0.25 : 0.6), p.y);
    l.rotation.y = -Math.atan2(q.y, q.x);
    l.rotateX(i % 2 ? Math.PI / 2 - 0.35 : 0.35);
    g.add(l);
  }
  return g;
}

function ring(sp, signet) {
  const g = new THREE.Group();
  const m = metal(sp.color);
  const prof = [];
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    prof.push(new THREE.Vector2(0.27 + 0.045 + Math.cos(a) * 0.045, Math.sin(a) * (signet ? 0.07 : 0.09)));
  }
  const band = mesh(new THREE.LatheGeometry(prof, 128), m);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  if (signet) {
    const top = mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.09, 64), m);
    top.scale.z = 0.85;
    top.position.y = 0.33;
    g.add(top);
    if (sp.color2) {
      const stone = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 64), glass());
      stone.scale.z = 0.85;
      stone.position.y = 0.38;
      g.add(stone);
    } else {
      const eng = mesh(new THREE.TorusGeometry(0.12, 0.006, 8, 64), m);
      eng.rotation.x = Math.PI / 2;
      eng.scale.y = 0.85;
      eng.position.y = 0.377;
      g.add(eng);
    }
  }
  g.rotation.y = -0.6;
  g.rotation.z = 0.12;
  g.position.y = 0.36;
  return g;
}

function earrings(sp) {
  const g = new THREE.Group();
  const m = metal(sp.color);
  for (const [x, z] of [[-0.14, 0.04], [0.14, -0.05]]) {
    const hoop = mesh(new THREE.TorusGeometry(0.16, 0.022, 24, 96), m);
    hoop.position.set(x, 0.19, z);
    hoop.rotation.y = -0.5;
    g.add(hoop);
  }
  return g;
}

/* ---------------- Scène et rendu ---------------- */

const BUILD = {
  sneaker: (sp) => pair(() => shoe(sp, 'sneaker')),
  runner: (sp) => pair(() => shoe(sp, 'runner')),
  loafer: (sp) => pair(() => shoe(sp, 'loafer')),
  derby: (sp) => pair(() => shoe(sp, 'derby')),
  oxford: (sp) => pair(() => shoe(sp, 'oxford')),
  boot: (sp) => pair(() => shoe(sp, 'boot')),
  chelsea: (sp) => pair(() => shoe(sp, 'chelsea')),
  espadrille: (sp) => pair(() => shoe(sp, 'espadrille')),
  sandal: (sp) => pair(() => sandal(sp, false)),
  slide: (sp) => pair(() => sandal(sp, true)),
  cap,
  beanie,
  hat,
  scarf,
  gloves,
  sunglasses,
  belt,
  watch,
  bag: (sp) => bag(sp, false),
  backpack: (sp) => bag(sp, true),
  tie: (sp) => tie(sp, false),
  bowtie: (sp) => tie(sp, true),
  chain: (sp) => chainLoop(sp, { rx: 0.42, rz: 0.3, links: 64, linkR: 0.028, wire: 0.009 }),
  bracelet: (sp) => chainLoop(sp, { rx: 0.3, rz: 0.24, links: 30, linkR: 0.042, wire: 0.014 }),
  ring: (sp) => ring(sp, false),
  signet: (sp) => ring(sp, true),
  earrings,
};

// Angle de vue par modèle : [azimut, élévation] en degrés
const VIEW = { default: [38, 24], chain: [30, 42], bracelet: [30, 38], belt: [30, 30], tie: [25, 48], scarf: [34, 30], gloves: [25, 42], watch: [30, 32], cap: [55, 22], sunglasses: [28, 14] };

let shared = null;
function getRenderer(size) {
  if (!shared) {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    renderer.setClearColor(0x000000, 0);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    shared = { renderer, env };
  }
  shared.renderer.setPixelRatio(1);
  shared.renderer.setSize(size, size, false);
  return shared;
}

/** Rendu d'un modèle 3D : renvoie un canvas 2D carré à fond transparent. */
export function renderMesh(sp, { size = 1024 } = {}) {
  const build = BUILD[sp.model];
  if (!build) return null;
  const { renderer, env } = getRenderer(size);
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.9;

  const obj = build(sp);
  scene.add(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  obj.position.y -= box.min.y;
  box.setFromObject(obj);
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  // sol qui ne reçoit que l'ombre
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // ombre de contact douce
  const blob = document.createElement('canvas');
  blob.width = blob.height = 128;
  const bg = blob.getContext('2d');
  const gr = bg.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.22)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = gr;
  bg.fillRect(0, 0, 128, 128);
  const bt = new THREE.CanvasTexture(blob);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.001;
  const sz = box.getSize(new THREE.Vector3());
  contact.scale.set(sz.x * 1.15, sz.z * 1.25, 1);
  scene.add(contact);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-1.2, 3, 1.6).multiplyScalar(sphere.radius * 2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 10;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0004;
  const r = sphere.radius * 2;
  Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.01, far: r * 8 });
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe8e6e1, 0.5));

  const [az, el] = VIEW[sp.model] || VIEW.default;
  const fov = 24;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 100);
  const dist = (sphere.radius / Math.sin(((fov / 2) * Math.PI) / 180)) * 1.02;
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const target = sphere.center.clone();
  camera.position.set(target.x + Math.sin(a) * Math.cos(e) * dist, target.y + Math.sin(e) * dist, target.z + Math.cos(a) * Math.cos(e) * dist);
  camera.lookAt(target);
  camera.updateMatrixWorld();

  // recadrage serré : projette la boîte englobante et ajuste le champ
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(V3(x, y, z).project(camera));
  const ext = Math.max(...corners.map((c) => Math.max(Math.abs(c.x), Math.abs(c.y))));
  camera.zoom = 0.94 / ext;
  const cx = (Math.min(...corners.map((c) => c.x)) + Math.max(...corners.map((c) => c.x))) / 2;
  const cy = (Math.min(...corners.map((c) => c.y)) + Math.max(...corners.map((c) => c.y))) / 2;
  camera.setViewOffset(size, size, (cx * size) / 2 * (0.86 / ext) * 0, 0, size, size);
  camera.clearViewOffset();
  camera.updateProjectionMatrix();
  // recentrage vertical
  camera.updateMatrixWorld();
  const c2 = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) c2.push(V3(x, y, z).project(camera));
  const minX = Math.min(...c2.map((c) => c.x)), maxX = Math.max(...c2.map((c) => c.x));
  const minY = Math.min(...c2.map((c) => c.y)), maxY = Math.max(...c2.map((c) => c.y));
  const off = { x: ((minX + maxX) / 2) * (size / 2), y: -((minY + maxY) / 2) * (size / 2) };
  camera.setViewOffset(size, size, off.x, off.y, size, size);
  void cx;
  void cy;

  renderer.render(scene, camera);
  const out = document.createElement('canvas');
  out.width = out.height = size;
  out.getContext('2d').drawImage(renderer.domElement, 0, 0, size, size);

  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      for (const mm of [].concat(o.material)) {
        if (mm.map) mm.map.dispose();
        mm.dispose();
      }
    }
  });
  return out;
}

export const MESH_MODELS = Object.keys(BUILD);
