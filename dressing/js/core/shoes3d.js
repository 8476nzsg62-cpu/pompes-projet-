// Chaussures en 3D, construites comme de vraies chaussures : une forme (embauchoir) asymétrique, une
// tige découpée avec un vrai col ouvert (doublure, première, col rembourré), des empiècements
// superposés aux bords biseautés et surpiqués, une languette, un laçage passé dans des œillets avec
// son nœud, et une semelle propre à chaque style (coque, running, trépointe et talon empilé, crantée,
// crêpe, jute tressé). Le pied droit est le miroir du gauche. Tout est calculé sur l'appareil.

import * as THREE from '../vendor/three.module.min.js';

const PI = Math.PI;
const HALF = PI / 2;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lumOf = (hex) => {
  const c = new THREE.Color(hex);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
};
/** Éclaircit (k > 0) ou assombrit (k < 0) une teinte. */
const tone = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(k > 0 ? '#ffffff' : '#000000'), Math.abs(k)).getStyle();
const hash1 = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Bruit lisse dans [-0,5 ; 0,5]. */
const noise1 = (x) => {
  const i = Math.floor(x), f = x - i;
  return lerp(hash1(i), hash1(i + 1), f * f * (3 - 2 * f)) - 0.5;
};

/** Courbe monotone (Hermite de Fritsch-Carlson) passant par des points [x, y] : douce, sans rebond. */
function spline(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  if (n === 1) return () => ys[0];
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- Textures de matière (calculées une fois) ---------------- */

/** Bruit lissé qui se raccorde sur les bords, valeurs dans [0, 1]. */
function tileNoise(S, seed, r) {
  const R = rng(seed);
  const a = new Float32Array(S * S);
  for (let i = 0; i < a.length; i++) a[i] = R();
  if (r > 0) {
    const b = new Float32Array(S * S);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += a[y * S + ((x + k + S) % S)];
          b[y * S + x] = s / (2 * r + 1);
        }
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += b[((y + k + S) % S) * S + x];
          a[y * S + x] = s / (2 * r + 1);
        }
    }
  }
  let lo = 1, hi = 0;
  for (const v of a) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo || 1);
  return a;
}

const CANVASES = new Map();
function canvasOf(kind) {
  if (CANVASES.has(kind)) return CANVASES.get(kind);
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  let f;
  if (kind === 'grain') {
    // grain du cuir : petits reliefs irréguliers
    const A = tileNoise(S, 3, 1), B = tileNoise(S, 5, 3);
    f = (i) => 0.45 * A[i] + 0.55 * Math.pow(B[i], 1.4);
  } else if (kind === 'nap' || kind === 'napc') {
    // poil du daim : très fin, avec de légères zones plus claires
    const A = tileNoise(S, 11, 0), B = tileNoise(S, 13, 4);
    f = (i) => 0.55 * A[i] + 0.45 * B[i];
  } else if (kind === 'weave') {
    // toile : armure toile
    const A = tileNoise(S, 17, 0);
    f = (i, x, y) => {
      const warp = ((x >> 2) + (y >> 2)) & 1;
      const v = warp ? Math.sin((((y % 4) + 0.5) / 4) * PI) : Math.sin((((x % 4) + 0.5) / 4) * PI);
      return 0.2 + 0.65 * v + 0.15 * A[i];
    };
  } else if (kind === 'mesh' || kind === 'meshc') {
    // mesh technique : petites alvéoles en quinconce
    f = (i, x, y) => {
      const p = 8, row = Math.floor(y / p), ox = ((row & 1) * p) / 2;
      const dx = ((x + ox) % p) - p / 2 + 0.5, dy = (y % p) - p / 2 + 0.5;
      return sstep(1.5, 3.1, Math.hypot(dx * 1.2, dy));
    };
  } else if (kind === 'rib') {
    f = (i, x) => 0.5 + 0.5 * Math.cos((x / 4) * 2 * PI);
  } else f = () => 0.5;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const v = f(i, x, y);
      const k = kind === 'napc' ? 214 + 41 * v : kind === 'meshc' ? 150 + 105 * v : 255 * v;
      d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = k;
      d[4 * i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  CANVASES.set(kind, c);
  return c;
}

function tex(kind, rep, srgb = false) {
  const t = new THREE.CanvasTexture(canvasOf(kind));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------------- Matières ---------------- */

/** Matière d'une partie : cuir (plus ou moins ciré), daim, toile, mesh, tissu, caoutchouc, gomme, métal, élastique. */
function mk(kind, hex, { vc = false, gloss = 0.4 } = {}) {
  const c = new THREE.Color(hex);
  // les blancs purs « brûlent » sous la lumière : on les retient un peu pour garder le relief
  const l = lumOf(hex);
  if (l > 0.82) c.multiplyScalar(1 - 0.1 * (l - 0.82) / 0.18);
  const base = { color: c, vertexColors: vc, side: THREE.DoubleSide };
  switch (kind) {
    case 'leather':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.55 - 0.3 * gloss, clearcoat: 0.15 + gloss, clearcoatRoughness: 0.34 - 0.2 * gloss, bumpMap: tex('grain', 7), bumpScale: 0.35 });
    case 'suede':
      return new THREE.MeshPhysicalMaterial({ ...base, map: tex('napc', 9, true), roughness: 1, sheen: 1, sheenRoughness: 0.8, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.3), bumpMap: tex('nap', 9), bumpScale: 0.6 });
    case 'canvas':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.95, sheen: 0.4, sheenRoughness: 0.8, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.3), bumpMap: tex('weave', 26), bumpScale: 0.7 });
    case 'mesh':
      return new THREE.MeshPhysicalMaterial({ ...base, map: tex('meshc', 22, true), roughness: 0.92, sheen: 0.5, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.25), bumpMap: tex('mesh', 22), bumpScale: 0.8 });
    case 'fabric':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.85, sheen: 0.5, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.3) });
    case 'elastic':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.9, sheen: 0.4, bumpMap: tex('rib', 30), bumpScale: 0.9 });
    case 'metal':
      return new THREE.MeshPhysicalMaterial({ ...base, metalness: 1, roughness: 0.28, clearcoat: 0.3 });
    case 'gum':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.3 });
    case 'wax':
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.45, clearcoat: 0.25 });
    default:
      return new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.62 });
  }
}

const meshOf = (geo, mat, cast = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
};

function geometry(pos, idx, { nor = null, uv = null, col = null } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

/** Indices d'une grille (ni lignes × nj colonnes). */
function gridIdx(ni, nj, flip = false, base = 0) {
  const idx = [];
  for (let i = 0; i < ni - 1; i++)
    for (let j = 0; j < nj - 1; j++) {
      const a = base + i * nj + j, b = a + 1, c = a + nj, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  return idx;
}

/** Tube (lacet rond, bourrelet) le long de points, rayon constant ou variable. */
function tube(points, r, mat, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return meshOf(new THREE.TubeGeometry(curve, Math.max(16, points.length * 6), r, 10, closed), mat);
}

/** Bande plate (lacet plat, patte, boucle) : chaque point donne sa position et la normale de la face. */
function strap(path, width, thick, mat, round = 0.6) {
  const pos = [], idx = [];
  const M = 10;
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const p = path[i].p;
    const a = path[Math.max(0, i - 1)].p, b = path[Math.min(n - 1, i + 1)].p;
    const tg = b.clone().sub(a).normalize();
    const up = path[i].n.clone().addScaledVector(tg, -path[i].n.dot(tg)).normalize();
    const side = new THREE.Vector3().crossVectors(tg, up).normalize();
    const w = typeof width === 'function' ? width(i / (n - 1)) : width;
    for (let j = 0; j < M; j++) {
      const t = (j / M) * 2 * PI;
      const c = Math.cos(t), s = Math.sin(t);
      const q = p.clone().addScaledVector(side, (w / 2) * Math.sign(c) * Math.pow(Math.abs(c), round)).addScaledVector(up, (thick / 2) * s);
      pos.push(q.x, q.y, q.z);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + ((j + 1) % M), c = (i + 1) * M + j, d = (i + 1) * M + ((j + 1) % M);
      idx.push(a, c, b, b, c, d);
    }
  // bouts fermés
  for (const [o, f] of [[0, false], [(n - 1) * M, true]]) for (let j = 1; j < M - 1; j++) f ? idx.push(o, o + j, o + j + 1) : idx.push(o, o + j + 1, o + j);
  return meshOf(geometry(pos, idx), mat);
}

/* ---------------- Textes (logos, noms de modèle) ---------------- */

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
  const font = () => {
    x.font = `${weight} ${size}px ${family}`;
    if ('letterSpacing' in x) x.letterSpacing = `${spacing * size}px`;
  };
  font();
  const room = w * (bg ? 0.8 : 0.97);
  const m = x.measureText(text).width;
  if (m > room) {
    size *= room / m;
    font();
  }
  x.fillStyle = color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + size * 0.05);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function textMat(text, { color, bg, aspect, metal = false, serif = false, spacing = 0, weight = 700 }) {
  return new THREE.MeshPhysicalMaterial({
    map: textTexture(text, { color, bg, aspect, serif, spacing, weight }),
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: metal ? 0.3 : 0.6,
    metalness: metal ? 0.6 : 0,
    clearcoat: metal ? 0.4 : 0,
  });
}

/* ---------------- Formes de chaque style ---------------- */

// u : 0 talon → 1 bout (longueur 1). wl / wm : demi-largeurs côté extérieur / intérieur ; T : hauteur du
// dessus au-dessus de la ligne de montage (virtuelle dans le col) ; n : exposant de la section ;
// open : col découpé, E = hauteur du bord du col, g = demi-écart du laçage ; sole : semelle.
const W_SPORT = {
  wl: [[0, 0.118], [0.12, 0.126], [0.3, 0.13], [0.45, 0.146], [0.6, 0.166], [0.72, 0.172], [0.86, 0.164], [1, 0.15]],
  wm: [[0, 0.112], [0.12, 0.118], [0.3, 0.11], [0.45, 0.118], [0.6, 0.15], [0.72, 0.162], [0.86, 0.158], [1, 0.146]],
};
const W_DRESS = {
  wl: [[0, 0.112], [0.12, 0.12], [0.3, 0.122], [0.45, 0.138], [0.6, 0.158], [0.72, 0.163], [0.85, 0.152], [1, 0.134]],
  wm: [[0, 0.106], [0.12, 0.112], [0.3, 0.102], [0.45, 0.108], [0.6, 0.144], [0.72, 0.154], [0.85, 0.148], [1, 0.13]],
};
const N_DRESS = [[0, 2.3], [0.3, 2.7], [0.6, 2.9], [0.85, 2.6], [1, 2.4]];

const STYLE = {
  sneaker: {
    ...W_SPORT, rh: 0.14, ph: 2.1, rt: 0.2, pt: 2, cz: -0.02, tH: 0.1,
    T: [[0, 0.2], [0.05, 0.215], [0.2, 0.25], [0.36, 0.262], [0.46, 0.24], [0.58, 0.195], [0.7, 0.152], [0.82, 0.122], [0.92, 0.104], [1, 0.094]],
    n: [[0, 2.3], [0.3, 2.6], [0.6, 2.8], [0.85, 2.5], [1, 2.3]],
    open: { from: 0.012, to: 0.66, E: [[0.012, 0.21], [0.06, 0.198], [0.15, 0.162], [0.24, 0.142], [0.31, 0.152], [0.36, 0.2], [0.41, 0.27]], g: [[0.32, 0], [0.36, 0.03], [0.5, 0.022], [0.62, 0.013], [0.66, 0]] },
    sole: { kind: 'cup', h: 0.065, fox: 0.012, m: 0.008, spring: 0.026, rt: 0.006, rb: 0.004 },
    th: 0.0045, pad: 0.012,
    tongue: { from: 0.26, thick: 0.012, hw: 0.085, lift: 0.035 },
    laces: { from: 0.385, to: 0.625, count: 6, flat: true, cross: true, w: 0.0105, de: 0.012 },
  },
  runner: {
    wl: [[0, 0.12], [0.12, 0.128], [0.3, 0.132], [0.45, 0.146], [0.6, 0.166], [0.72, 0.17], [0.86, 0.16], [1, 0.145]],
    wm: [[0, 0.114], [0.12, 0.12], [0.3, 0.112], [0.45, 0.118], [0.6, 0.15], [0.72, 0.16], [0.86, 0.155], [1, 0.142]],
    rh: 0.15, ph: 2.1, rt: 0.22, pt: 2, cz: -0.02, tH: 0.11,
    T: [[0, 0.19], [0.05, 0.205], [0.2, 0.245], [0.36, 0.255], [0.46, 0.228], [0.58, 0.182], [0.7, 0.138], [0.82, 0.108], [0.92, 0.088], [1, 0.078]],
    n: [[0, 2.3], [0.3, 2.5], [0.6, 2.7], [0.85, 2.4], [1, 2.2]],
    open: { from: 0.012, to: 0.65, E: [[0.012, 0.2], [0.06, 0.19], [0.15, 0.155], [0.24, 0.135], [0.31, 0.15], [0.36, 0.2], [0.41, 0.26]], g: [[0.32, 0], [0.36, 0.03], [0.5, 0.022], [0.62, 0.012], [0.65, 0]] },
    sole: { kind: 'run', heel: 0.11, fore: 0.07, fox: 0.016, m: 0.012, spring: 0.045, rt: 0.009, rb: 0.005 },
    th: 0.005, pad: 0.016,
    tongue: { from: 0.25, thick: 0.016, hw: 0.088, lift: 0.035 },
    laces: { from: 0.385, to: 0.61, count: 6, flat: true, cross: true, w: 0.0105, de: 0.012 },
  },
  derby: {
    ...W_DRESS, rh: 0.12, ph: 2.2, rt: 0.22, pt: 2.05, cz: -0.024, tH: 0.12,
    T: [[0, 0.155], [0.05, 0.17], [0.2, 0.205], [0.4, 0.21], [0.5, 0.186], [0.62, 0.146], [0.76, 0.106], [0.88, 0.083], [1, 0.07]],
    n: N_DRESS,
    open: { from: 0.012, to: 0.6, E: [[0.012, 0.165], [0.06, 0.152], [0.16, 0.122], [0.27, 0.112], [0.35, 0.128], [0.41, 0.18], [0.45, 0.23]], g: [[0.36, 0], [0.4, 0.022], [0.5, 0.014], [0.58, 0.006], [0.6, 0]] },
    sole: { kind: 'welt', heel: 0.085, fore: 0.024, m: 0.011, spring: 0.03, uHeel: 0.27, rt: 0.0025, rb: 0.002 },
    th: 0.0035, pad: 0, gloss: 0.6,
    tongue: { from: 0.33, thick: 0.005, hw: 0.07, lift: 0.008 },
    laces: { from: 0.415, to: 0.57, count: 5, flat: false, cross: false, w: 0.0062, de: 0.009 },
  },
  oxford: {
    ...W_DRESS, rh: 0.12, ph: 2.2, rt: 0.24, pt: 1.95, cz: -0.024, tH: 0.13,
    T: [[0, 0.15], [0.05, 0.165], [0.2, 0.2], [0.4, 0.2], [0.5, 0.176], [0.62, 0.136], [0.76, 0.098], [0.88, 0.076], [1, 0.064]],
    n: N_DRESS,
    open: { from: 0.012, to: 0.59, E: [[0.012, 0.16], [0.06, 0.148], [0.16, 0.118], [0.27, 0.108], [0.35, 0.124], [0.41, 0.175], [0.45, 0.22]], g: [[0.36, 0], [0.4, 0.012], [0.5, 0.008], [0.57, 0.004], [0.59, 0]] },
    sole: { kind: 'welt', heel: 0.085, fore: 0.022, m: 0.01, spring: 0.03, uHeel: 0.27, rt: 0.0025, rb: 0.002 },
    th: 0.0035, pad: 0, gloss: 0.7,
    tongue: { from: 0.34, thick: 0.004, hw: 0.06, lift: 0.006 },
    laces: { from: 0.425, to: 0.555, count: 5, flat: false, cross: false, w: 0.0055, de: 0.007 },
  },
  loafer: {
    ...W_DRESS, rh: 0.12, ph: 2.2, rt: 0.22, pt: 2, cz: -0.022, tH: 0.12,
    T: [[0, 0.13], [0.05, 0.145], [0.2, 0.172], [0.4, 0.182], [0.5, 0.172], [0.62, 0.142], [0.76, 0.105], [0.88, 0.082], [1, 0.07]],
    n: N_DRESS,
    open: { from: 0.012, to: 0.53, E: [[0.012, 0.135], [0.06, 0.126], [0.18, 0.104], [0.3, 0.098], [0.4, 0.106], [0.45, 0.122], [0.49, 0.155], [0.515, 0.19]], g: [[0.42, 0], [0.43, 0.1], [0.47, 0.08], [0.5, 0.05], [0.525, 0.02], [0.53, 0]] },
    sole: { kind: 'welt', heel: 0.07, fore: 0.022, m: 0.01, spring: 0.028, uHeel: 0.26, rt: 0.0025, rb: 0.002 },
    th: 0.0035, pad: 0, gloss: 0.55,
  },
  boot: {
    wl: [[0, 0.12], [0.12, 0.128], [0.3, 0.13], [0.45, 0.146], [0.6, 0.166], [0.72, 0.172], [0.86, 0.166], [1, 0.154]],
    wm: [[0, 0.114], [0.12, 0.12], [0.3, 0.114], [0.45, 0.12], [0.6, 0.152], [0.72, 0.163], [0.86, 0.16], [1, 0.15]],
    rh: 0.14, ph: 2.1, rt: 0.2, pt: 2.1, cz: -0.018, tH: 0.1,
    T: [[0, 0.4], [0.03, 0.43], [0.08, 0.7], [0.3, 0.72], [0.355, 0.6], [0.39, 0.44], [0.43, 0.33], [0.48, 0.26], [0.56, 0.2], [0.66, 0.162], [0.78, 0.128], [0.9, 0.106], [1, 0.096]],
    n: [[0, 2.4], [0.3, 2.6], [0.6, 2.8], [0.85, 2.5], [1, 2.3]],
    flare: [[0, 0.1], [0.3, 0.12], [0.4, 0.06], [0.5, 0]],
    open: { from: 0.012, to: 0.57, E: [[0.012, 0.42], [0.05, 0.405], [0.2, 0.4], [0.36, 0.405], [0.42, 0.44]], g: [[0.36, 0], [0.4, 0.03], [0.5, 0.02], [0.56, 0.008], [0.57, 0]] },
    sole: { kind: 'lug', heel: 0.1, fore: 0.052, m: 0.013, spring: 0.03, uHeel: 0.28, rt: 0.004, rb: 0.005 },
    th: 0.005, pad: 0.012, gloss: 0.35,
    tongue: { from: 0.39, thick: 0.01, hw: 0.075, lift: 0 },
    laces: { from: 0.405, to: 0.55, count: 6, flat: false, cross: true, w: 0.0066, de: 0.011, metal: true },
  },
  chelsea: {
    ...W_DRESS, rh: 0.13, ph: 2.2, rt: 0.21, pt: 2, cz: -0.02, tH: 0.11,
    T: [[0, 0.36], [0.03, 0.385], [0.08, 0.62], [0.3, 0.64], [0.35, 0.55], [0.39, 0.4], [0.43, 0.3], [0.48, 0.24], [0.56, 0.19], [0.66, 0.152], [0.78, 0.115], [0.9, 0.09], [1, 0.08]],
    n: [[0, 2.4], [0.3, 2.6], [0.6, 2.8], [0.85, 2.5], [1, 2.3]],
    flare: [[0, 0.08], [0.3, 0.1], [0.4, 0.04], [0.5, 0]],
    open: { from: 0.012, to: 0.45, E: [[0.012, 0.375], [0.05, 0.365], [0.2, 0.358], [0.36, 0.362], [0.4, 0.4]] },
    sole: { kind: 'welt', heel: 0.08, fore: 0.024, m: 0.01, spring: 0.028, uHeel: 0.27, rt: 0.0025, rb: 0.002 },
    th: 0.004, pad: 0, gloss: 0.55,
  },
  espadrille: {
    wl: [[0, 0.112], [0.12, 0.12], [0.3, 0.122], [0.45, 0.138], [0.6, 0.156], [0.72, 0.16], [0.86, 0.152], [1, 0.138]],
    wm: [[0, 0.108], [0.12, 0.114], [0.3, 0.106], [0.45, 0.112], [0.6, 0.144], [0.72, 0.154], [0.86, 0.148], [1, 0.134]],
    rh: 0.13, ph: 2.1, rt: 0.22, pt: 2, cz: -0.02, tH: 0.11,
    T: [[0, 0.12], [0.05, 0.135], [0.2, 0.17], [0.4, 0.18], [0.5, 0.168], [0.62, 0.138], [0.76, 0.102], [0.88, 0.08], [1, 0.068]],
    n: [[0, 2.3], [0.3, 2.6], [0.6, 2.7], [0.85, 2.5], [1, 2.3]],
    open: { from: 0.012, to: 0.52, E: [[0.012, 0.125], [0.06, 0.118], [0.18, 0.098], [0.3, 0.094], [0.4, 0.104], [0.45, 0.124], [0.49, 0.158], [0.51, 0.19]], g: [[0.42, 0], [0.43, 0.1], [0.47, 0.075], [0.5, 0.045], [0.515, 0.02], [0.52, 0]] },
    sole: { kind: 'jute', h: 0.055, fox: 0, m: 0.005, spring: 0.016, rt: 0.012, rb: 0.004, bulge: 0.06 },
    th: 0.003, pad: 0,
  },
};

export const SHOE_STYLES = Object.keys(STYLE);
const FORMAL = new Set(['derby', 'oxford', 'loafer', 'boot', 'chelsea']);

/** Semelle : bas, haut et ligne de montage (là où le dessus commence) le long du pied. */
function soleShape(c, sp, style) {
  const S = { ...c.sole };
  if (style === 'boot' && sp.sole === 'gum') Object.assign(S, { kind: 'crepe', h: 0.05, fox: 0, m: 0.011, rt: 0.006, rb: 0.004 });
  const spring = (u) => S.spring * Math.pow(sstep(0.6, 1, u), 1.5);
  if (S.kind === 'cup' || S.kind === 'jute' || S.kind === 'crepe') {
    const h = (S.kind === 'cup' && sp.soleH) || S.h;
    S.bot = spring;
    S.top = (u) => spring(u) + h;
    S.y0 = (u) => spring(u) + h - S.fox;
    S.mFn = () => S.m;
  } else if (S.kind === 'run') {
    const heel = sp.soleH || S.heel, fore = heel * (S.fore / S.heel);
    const th = (u) => lerp(heel, fore, sstep(0.18, 0.78, u));
    S.bot = spring;
    S.top = (u) => spring(u) + th(u);
    S.y0 = (u) => S.top(u) - S.fox;
    S.mFn = (u) => lerp(S.m * 1.35, S.m, sstep(0.1, 0.5, u));
  } else {
    S.y0 = (u) => lerp(S.heel, S.fore + spring(u), sstep(S.uHeel - 0.03, 0.62, u));
    S.top = S.y0;
    S.bot = (u) => sstep(S.uHeel, S.uHeel + 0.012, u) * lerp(S.y0(u) - 0.016, spring(u), sstep(0.5, 0.63, u));
    S.mFn = (u) => lerp(0.004, S.m, sstep(S.uHeel - 0.02, S.uHeel + 0.15, u));
  }
  return S;
}

/* ---------------- La forme : surface du dessus ---------------- */

function makeLast(c, y0) {
  const wl = spline(c.wl), wm = spline(c.wm), Tk = spline(c.T), nk = spline(c.n);
  const flare = c.flare ? spline(c.flare) : null;
  const pinch = (t, p) => (t >= 1 ? 1 : t <= 0 ? 0 : Math.pow(1 - Math.pow(1 - t, p), 1 / p));
  const eW = (u) => pinch(u / c.rh, c.ph || 2) * pinch((1 - u) / c.rt, c.pt || 2);
  const T = (u) => Tk(u) * pinch((1 - u) / c.tH, 2.2);
  const cz = (u) => (c.cz || 0) * sstep(0.45, 1, u);
  const W = (u, lat) => (lat ? wl(u) : wm(u)) * eW(u);
  const o = c.open;
  const E = o?.E ? spline(o.E) : null;
  const G = o?.g ? spline(o.g) : null;
  const L = {
    T, W, cz, y0, n: nk,
    /** Point de la surface : a = 0 bas extérieur, π/2 dessus, π bas intérieur. */
    P(u, a) {
      const ca = Math.cos(a), sa = Math.max(0, Math.sin(a)), n = nk(u);
      const lat = ca >= 0;
      const yr = T(u) * Math.pow(sa, 2 / n);
      let zz = W(u, lat) * Math.pow(Math.abs(ca), 2 / n);
      if (flare) zz *= 1 + flare(u) * sstep(0.06, 0.34, yr);
      return [-0.5 + u, y0(u) + yr, cz(u) + (lat ? zz : -zz)];
    },
    /** Normale extérieure (différences finies). */
    N(u, a) {
      const ue = Math.min(u, 1 - 2e-3), e = 3e-4;
      const u0 = Math.max(0, ue - e), u1 = Math.min(1, ue + e);
      const a0 = Math.max(0, a - e), a1 = Math.min(PI, a + e);
      const p0 = this.P(u0, a), p1 = this.P(u1, a), q0 = this.P(ue, a0), q1 = this.P(ue, a1);
      const du = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], da = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
      const n = [du[1] * da[2] - du[2] * da[1], du[2] * da[0] - du[0] * da[2], du[0] * da[1] - du[1] * da[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      return l < 1e-14 ? [u < 0.5 ? -1 : 1, 0, 0] : [n[0] / l, n[1] / l, n[2] / l];
    },
    /** Angle du bord du col (ou du laçage) à cette position, sur le côté demandé (convention monde). */
    edge(u, lat = true) {
      let a = HALF;
      if (o && u > o.from && u < o.to) {
        const t = T(u), n = nk(u), w = W(u, lat);
        const e = E ? E(u) : 9;
        const aE = e >= t ? HALF : Math.asin(Math.pow(Math.max(0, e / t), n / 2));
        const g = G ? G(u) : 0;
        const ag = g <= 0 || w <= 0 ? HALF : g >= w ? 0 : Math.acos(Math.pow(g / w, n / 2));
        a = Math.min(aE, ag);
      }
      return lat ? a : PI - a;
    },
    /** Le bord vient-il du laçage (et non du col) ? */
    slit(u, lat = true) {
      if (!o || !G || u <= o.from || u >= o.to) return false;
      const t = T(u), n = nk(u), w = W(u, lat);
      const e = E ? E(u) : 9;
      const aE = e >= t ? HALF : Math.asin(Math.pow(Math.max(0, e / t), n / 2));
      const g = G(u);
      const ag = g <= 0 || w <= 0 ? HALF : g >= w ? 0 : Math.acos(Math.pow(g / w, n / 2));
      return ag < aE;
    },
  };
  return L;
}

/* ---------------- Construction d'une chaussure ---------------- */

function sampleU(extra = []) {
  const set = new Set();
  for (let i = 0; i <= 150; i++) set.add(+(0.5 - 0.5 * Math.cos((PI * i) / 150)).toFixed(5));
  for (let i = 0; i <= 100; i++) set.add(+(i / 100).toFixed(5));
  for (const c of extra) for (let k = -8; k <= 8; k++) {
    const u = c + k * 0.0025;
    if (u > 0 && u < 1) set.add(+u.toFixed(5));
  }
  return [...set].sort((a, b) => a - b);
}

function context(sp0, style) {
  const sp = sp0.base ? { ...sp0, color: sp0.base } : { ...sp0 };
  const C = STYLE[style];
  const S = soleShape(C, sp, style);
  const L = makeLast(C, S.y0);
  const o = C.open;
  const ctx = { sp, style, C, S, L, g: new THREE.Group(), stitches: [], lc: lumOf(sp.color), formal: FORMAL.has(style) };
  // fin du col et début du laçage
  let corner = o.to;
  for (let u = o.from + 0.01; u < o.to; u += 0.002)
    if (L.slit(u)) {
      corner = u;
      break;
    }
  ctx.corner = corner;
  ctx.us = sampleU([o.from, corner, o.to]);
  ctx.edgeLat = (u, lat = true) => (lat ? L.edge(u, true) : PI - L.edge(u, false));
  ctx.world = (aL, lat) => (lat ? aL : PI - aL);
  ctx.Pv = (u, aL, lat = true, off = 0) => {
    const a = lat ? aL : PI - aL;
    const p = L.P(u, a);
    if (!off) return V3(p[0], p[1], p[2]);
    const n = L.N(u, a);
    return V3(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off);
  };
  ctx.Nv = (u, aL, lat = true) => {
    const n = L.N(u, lat ? aL : PI - aL);
    return V3(n[0], n[1], n[2]);
  };
  ctx.speed = (u, aL, lat = true) => {
    const e = 2e-3;
    return Math.max(1e-4, ctx.Pv(u, Math.min(HALF, aL + e), lat).distanceTo(ctx.Pv(u, Math.max(0, aL - e), lat)) / (Math.min(HALF, aL + e) - Math.max(0, aL - e)));
  };
  ctx.sideH = (u, lat = true) => L.T(u) * Math.pow(Math.sin(ctx.edgeLat(u, lat)), 2 / L.n(u));
  ctx.hToA = (u, h, lat = true) => Math.min(ctx.edgeLat(u, lat), Math.asin(Math.pow(clamp01(h / Math.max(1e-4, L.T(u))), L.n(u) / 2)));
  ctx.zToA = (u, z, lat = true) => Math.acos(Math.pow(clamp01(z / Math.max(1e-5, L.W(u, lat))), L.n(u) / 2));
  // épaisseur de la tige : rembourrage du col près du bord
  const collarMask = (u) => 1 - sstep(corner - 0.06, corner - 0.005, u);
  ctx.thAt = (u, aL, lat = true) => {
    const pad = C.pad || 0;
    if (!pad) return C.th;
    const p = L.P(u, ctx.world(aL, lat));
    const rel = (p[1] - L.y0(u)) / Math.max(0.02, ctx.sideH(u, lat));
    return C.th + pad * collarMask(u) * sstep(0.45, 1, rel);
  };
  return ctx;
}

/** Matières de la chaussure. */
function materials(ctx) {
  const { sp, style, formal, lc } = ctx;
  const up = sp.color;
  const kind = sp.suede ? (style === 'runner' || sp.layered ? 'mesh' : 'suede') : formal || sp.leather ? 'leather' : style === 'runner' || sp.layered ? 'mesh' : 'canvas';
  const gloss = ctx.C.gloss ?? 0.3;
  ctx.kind = kind;
  const lining = sp.lining || (formal ? (lc < 0.25 ? '#2b2624' : '#cdb594') : style === 'espadrille' ? tone(up, 0.1) : lc > 0.6 ? '#f2f1ec' : tone(up, 0.14));
  const stitchCol = sp.stitch || (kind === 'suede' || kind === 'mesh' ? tone(up, lc > 0.5 ? -0.28 : 0.32) : lc > 0.8 ? tone(up, -0.32) : lc > 0.6 ? tone(up, -0.2) : lc < 0.2 ? tone(up, 0.14) : tone(up, -0.28));
  ctx.stitchColor = stitchCol;
  ctx.mats = {
    kind,
    upper: mk(kind, up, { vc: true, gloss }),
    plain: mk(kind, up, { gloss }),
    lining: mk(formal ? 'leather' : 'fabric', lining, { vc: true, gloss: 0.1 }),
    insole: mk(formal ? 'leather' : 'fabric', formal ? (lc < 0.25 ? '#b79a74' : '#c7ad86') : tone(lining, -0.1), { gloss: 0.1 }),
    panel: (hex, k = kind) => mk(k, hex, { vc: true, gloss }),
    over: (hex) => mk(sp.overlayLeather ? 'leather' : 'suede', hex, { vc: true, gloss: 0.4 }),
  };
}

/** Tige : surface extérieure et doublure (intérieur visible par le col). */
function upper(ctx) {
  const { L, C, g, us, mats } = ctx;
  const NA = 44;
  const build = (inner) => {
    const pos = [], nor = [], uv = [], col = [], idx = [];
    let base = 0;
    const cols = inner ? us.filter((u) => u <= C.open.to + 0.02) : us;
    for (const lat of [true, false]) {
      for (const u of cols) {
        const e = L.edge(u, lat);
        const sh = ctx.sideH(u, lat);
        let arc = 0, prev = null;
        for (let j = 0; j <= NA; j++) {
          const t = j / NA;
          const a = lat ? t * e : PI - t * (PI - e);
          const p = L.P(u, a), n = L.N(u, a);
          let q = p;
          if (inner) {
            const th = ctx.thAt(u, lat ? a : PI - a, lat);
            q = [p[0] - n[0] * th, p[1] - n[1] * th, p[2] - n[2] * th];
          }
          if (prev) arc += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
          prev = q;
          pos.push(q[0], q[1], q[2]);
          if (inner) nor.push(-n[0], -n[1], -n[2]);
          else nor.push(n[0], n[1], n[2]);
          uv.push(p[0] + 0.5, arc);
          const yr = p[1] - L.y0(u);
          const c = inner ? 0.4 + 0.6 * Math.pow(clamp01(yr / Math.max(0.02, sh)), 1.3) : 0.78 + 0.22 * sstep(0, 0.02, yr);
          col.push(c, c, c);
        }
      }
      idx.push(...gridIdx(cols.length, NA + 1, lat === inner, base));
      base += cols.length * (NA + 1);
    }
    return geometry(pos, idx, { nor, uv, col });
  };
  g.add(meshOf(build(false), mats.upper));
  g.add(meshOf(build(true), mats.lining, false));

  // première de propreté
  const cols = us.filter((u) => u <= Math.min(1, C.open.to + 0.04));
  const K = 10, pos = [], idx = [];
  for (const u of cols) {
    const pl = ctx.Pv(u, 0, true, -C.th), pm = ctx.Pv(u, 0, false, -C.th);
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      pos.push(lerp(pm.x, pl.x, t), L.y0(u) + 0.004, lerp(pm.z, pl.z, t));
    }
  }
  idx.push(...gridIdx(cols.length, K + 1));
  g.add(meshOf(geometry(pos, idx), mats.insole, false));
}

/** Bord du col et du laçage : bourrelet roulé (rembourré pour les baskets). */
function collar(ctx) {
  const { L, C, g, sp, mats } = ctx;
  const o = C.open;
  const collarMat = sp.collar ? mk(ctx.formal ? 'leather' : ctx.kind === 'mesh' ? 'suede' : ctx.kind, sp.collar, { gloss: 0.3 }) : mats.plain;
  const edgeMat = ctx.edgeMat || mats.plain;
  const ring = (u, lat) => {
    const aL = ctx.edgeLat(u, lat);
    const a = ctx.world(aL, lat);
    const p = L.P(u, a), n = L.N(u, a);
    const e = 2e-3;
    const pa = L.P(u, Math.min(PI, a + e)), pb = L.P(u, Math.max(0, a - e));
    const b = V3(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]).normalize();
    if (!lat) b.negate();
    const th = ctx.thAt(u, aL, lat);
    const N = V3(n[0], n[1], n[2]);
    return { c: V3(p[0], p[1], p[2]).addScaledVector(N, -th / 2), n: N, b, r: th / 2 + (C.pad ? 0.0032 : 0.0026) };
  };
  const piece = (u0, u1, lat, mat) => {
    const rings = [];
    const S = Math.max(8, Math.round((u1 - u0) * 260));
    for (let i = 0; i <= S; i++) rings.push(ring(lerp(u0, u1, 0.5 - 0.5 * Math.cos((PI * i) / S)), lat));
    const M = 14, pos = [], nor = [], idx = [];
    for (const R of rings)
      for (let j = 0; j <= M; j++) {
        const t = (j / M) * 2 * PI;
        const d = R.n.clone().multiplyScalar(Math.cos(t)).addScaledVector(R.b, Math.sin(t));
        const q = R.c.clone().addScaledVector(d, R.r);
        pos.push(q.x, q.y, q.z);
        nor.push(d.x, d.y, d.z);
      }
    idx.push(...gridIdx(rings.length, M + 1, !lat));
    g.add(meshOf(geometry(pos, idx, { nor }), mat));
    return [rings[0], rings[rings.length - 1]];
  };
  const ends = [];
  for (const lat of [true, false]) {
    ends.push(...piece(o.from, ctx.corner, lat, collarMat));
    if (ctx.corner < o.to - 0.005) ends.push(...piece(ctx.corner, o.to, lat, edgeMat));
  }
  for (const R of ends) {
    const s = meshOf(new THREE.SphereGeometry(R.r, 14, 10), R.r > 0.005 ? collarMat : edgeMat);
    s.position.copy(R.c);
    g.add(s);
  }
}

/* ---------------- Empiècements, logos, surpiqûres ---------------- */

/**
 * Empiècement posé sur la tige : map(α, β, lat) → [u, s] où s vaut, selon mode, une part de la hauteur
 * jusqu'au bord ('q'), une hauteur au-dessus de la ligne de montage ('h') ou un angle ('a').
 * edges [α=0, α=1, β=0, β=1] : 0 rien, 1 bord franc biseauté, 2 bord fondu (pièce glissée dessous).
 */
function patch(ctx, map, o = {}) {
  const { L } = ctx;
  const { mat, off = 0.0028, bevel = 0.0032, edges = [0, 0, 0, 0], res = [28, 18], both = true, jag = 0, shade = ctx.lc > 0.8 ? 0.66 : 0.78, mode = 'q', stitch = null } = o;
  const sides = both ? [true, false] : [o.lat ?? true];
  for (const lat of sides) {
    const at = (al, be) => {
      const [u0, s] = map(al, be, lat);
      const u = Math.max(0, Math.min(1, u0));
      const aL = mode === 'h' ? ctx.hToA(u, s, lat) : mode === 'a' ? Math.min(s, ctx.edgeLat(u, lat)) : Math.max(0, s) * ctx.edgeLat(u, lat);
      return [u, aL];
    };
    const P = (al, be) => {
      const [u, aL] = at(al, be);
      return ctx.Pv(u, aL, lat);
    };
    const La = Math.max(1e-3, P(0, 0.5).distanceTo(P(0.5, 0.5)) + P(0.5, 0.5).distanceTo(P(1, 0.5)));
    const Lb = Math.max(1e-3, P(0.5, 0).distanceTo(P(0.5, 0.5)) + P(0.5, 0.5).distanceTo(P(0.5, 1)));
    const [NA, NB] = res;
    const pos = [], col = [], uv = [];
    const k = lat ? 1 : 2;
    const nz = (x) => noise1(x) * 2 + noise1(x * 2.7 + 5) * 0.8;
    for (let i = 0; i <= NA; i++)
      for (let j = 0; j <= NB; j++) {
        let al = i / NA, be = j / NB;
        if (jag) {
          if (edges[0]) al += (jag / La) * nz(be * Lb * 130 + 11 * k) * Math.max(0, 1 - (al * La) / 0.012);
          if (edges[1]) al -= (jag / La) * nz(be * Lb * 130 + 23 * k) * Math.max(0, 1 - ((1 - al) * La) / 0.012);
          if (edges[2]) be += (jag / Lb) * nz(al * La * 130 + 37 * k) * Math.max(0, 1 - (be * Lb) / 0.012);
          if (edges[3]) be -= (jag / Lb) * nz(al * La * 130 + 53 * k) * Math.max(0, 1 - ((1 - be) * Lb) / 0.012);
          al = clamp01(al);
          be = clamp01(be);
        }
        const d = [al * La, (1 - al) * La, be * Lb, (1 - be) * Lb];
        let f = 1, crisp = 1;
        for (let e = 0; e < 4; e++) {
          if (edges[e] === 1) {
            const t = sstep(0, bevel, d[e]);
            f = Math.min(f, t);
            crisp = Math.min(crisp, t);
          } else if (edges[e] === 2) f = Math.min(f, sstep(0, (e < 2 ? La : Lb) * 0.85, d[e]));
        }
        const [u, aL] = at(al, be);
        const a = ctx.world(aL, lat);
        const p = L.P(u, a), n = L.N(u, a);
        const h = off * Math.max(0.16, f);
        pos.push(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h);
        const c = shade + (1 - shade) * crisp;
        col.push(c, c, c);
        uv.push(al * La, be * Lb);
      }
    ctx.g.add(meshOf(geometry(pos, gridIdx(NA + 1, NB + 1), { uv, col }), mat, false));
    // surpiqûres le long des bords
    for (const s of stitch || []) {
      const pts = [];
      const N = 80;
      for (let i = 0; i <= N; i++) {
        const t = lerp(s.from ?? 0, s.to ?? 1, i / N);
        const ins = s.inset ?? 0.0045;
        const al = s.edge === 0 ? ins / La : s.edge === 1 ? 1 - ins / La : t;
        const be = s.edge === 2 ? ins / Lb : s.edge === 3 ? 1 - ins / Lb : t;
        const [u, aL] = at(al, be);
        pts.push(ctx.Pv(u, aL, lat, off + 0.0007));
      }
      stitchLine(ctx, pts, s.color, s);
    }
  }
}

/**
 * Logo ou bande posé sur le flanc le long d'une ligne médiane : keys [u, hf, demi-largeur], où hf est
 * une part de la hauteur du flanc (o.abs : hauteur absolue). Bords biseautés ; texte lisible des deux côtés.
 */
function decal(ctx, keys, mat, o = {}) {
  const { L } = ctx;
  const { off = 0.0034, both = true, serr = 0, text = false, bevel = 0.0016, N = 56 } = o;
  for (const lat of both ? [true, false] : [true]) {
    const flip = text && !lat;
    let ks = keys.map(([u, hv, w]) => [u, o.abs ? hv : hv * ctx.sideH(u, lat), w]);
    if (flip) ks = ks.slice().reverse();
    const curve = new THREE.CatmullRomCurve3(ks.map(([u, h]) => V3(u, h, 0)), false, 'centripetal');
    const wf = spline(ks.map(([, , w], i) => [i / (ks.length - 1), w]));
    const M = 6;
    const pos = [], uv = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = curve.getPoint(t), tg = curve.getTangent(t);
      const w = wf(t);
      for (let j = 0; j <= M; j++) {
        let f = (j / M) * 2 - 1;
        if (serr && (j === 0 || j === M)) f *= 1 + serr * (i % 2 ? 1 : -1);
        const uu = p.x - tg.y * w * f, hh = p.y + tg.x * w * f;
        const aL = ctx.hToA(uu, hh, lat);
        const a = ctx.world(aL, lat);
        const q = L.P(uu, a), n = L.N(uu, a);
        const ef = text ? 1 : sstep(0, bevel, (1 - Math.min(1, Math.abs(f))) * w + 1e-5);
        const h = off * (0.35 + 0.65 * ef);
        pos.push(q[0] + n[0] * h, q[1] + n[1] * h, q[2] + n[2] * h);
        uv.push(t, flip ? 1 - j / M : j / M);
      }
    }
    const m = meshOf(geometry(pos, gridIdx(N + 1, M + 1), { uv }), mat, false);
    if (text) m.userData.text = true;
    ctx.g.add(m);
  }
}

/** Ligne de surpiqûres (points le long d'une courbe déjà posée sur la surface). */
function stitchLine(ctx, pts, color, o = {}) {
  ctx.stitches.push({ pts, color: color || ctx.stitchColor, step: o.step || 0.0064, len: o.len || 0.0037, r: o.r || 0.00095 });
}

function stitchMeshes(ctx) {
  const groups = new Map();
  for (const s of ctx.stitches) {
    const key = `${s.color}|${s.r}|${s.len}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const up = V3(0, 1, 0);
  for (const [, list] of groups) {
    const items = [];
    for (const s of list) {
      const pts = s.pts;
      const lens = [0];
      for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
      const total = lens[lens.length - 1];
      const n = Math.floor(total / s.step);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const d = (i + 0.5) * s.step;
        while (k < pts.length - 2 && lens[k + 1] < d) k++;
        const t = (d - lens[k]) / Math.max(1e-6, lens[k + 1] - lens[k]);
        const p = pts[k].clone().lerp(pts[k + 1], t);
        const dir = pts[k + 1].clone().sub(pts[k]).normalize();
        items.push([p, dir]);
      }
    }
    if (!items.length) continue;
    const s0 = list[0];
    const geo = new THREE.CapsuleGeometry(s0.r, s0.len, 2, 6);
    const mat = mk('wax', s0.color);
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V3(1, 1, 1);
    items.forEach(([p, dir], i) => {
      q.setFromUnitVectors(up, dir);
      m.compose(p, q, one);
      im.setMatrixAt(i, m);
    });
    im.castShadow = false;
    im.receiveShadow = true;
    ctx.g.add(im);
  }
}

/* ---------------- Languette et laçage ---------------- */

function tongue(ctx) {
  const { L, C, sp, mats } = ctx;
  const Tg = C.tongue;
  const u0 = Tg.from, u1 = C.open.to - 0.004, uc = ctx.corner;
  const NU = 46, NA = 18;
  const mat = sp.tongue ? mk(ctx.kind === 'mesh' ? 'mesh' : ctx.kind, sp.tongue, { gloss: 0.3 }) : mats.plain;
  const r = 0.035;
  const hw = (u) => Tg.hw * (u < u0 + r ? Math.sqrt(clamp01(1 - Math.pow((u0 + r - u) / r, 2))) : 1);
  const lift = (u) => (u < uc ? Tg.lift * Math.pow((uc - u) / Math.max(0.01, uc - u0), 1.6) : 0);
  // la languette passe sous les quartiers : son dessus reste sous la tige, sauf la partie libre qui se relève
  const base = -C.th - 0.0012;
  const surfAt = (u, al, extra) => {
    const z = al * hw(u);
    const lat = z >= 0;
    const aL = ctx.zToA(u, Math.abs(z), lat);
    const a = ctx.world(aL, lat);
    const p = L.P(u, a), n = L.N(u, a);
    const th = Tg.thick * Math.sqrt(clamp01(1 - Math.pow(Math.abs(al), 4))) * (u < u0 + r ? Math.sqrt(clamp01(1 - Math.pow((u0 + r - u) / r, 2))) : 1);
    const free = u < uc ? sstep(uc, uc - 0.05, u) : 0;
    const h = base - 0.002 * al * al + lift(u) + extra(th, free);
    return V3(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h);
  };
  // dessus : sous la tige dans le laçage, bombé (rembourré) là où elle est libre
  const topOff = (th, free) => free * th * 0.6;
  const botOff = (th, free) => -th * (1 - free * 0.4) - 0.0008;
  ctx.tongueTop = (u) => surfAt(u, 0, topOff);
  const pos = [], idx = [];
  const ut = (i) => lerp(u0, u1, Math.pow(i / NU, 1.15));
  for (const [k, extra] of [[0, topOff], [1, botOff]]) {
    for (let i = 0; i <= NU; i++)
      for (let j = 0; j <= NA; j++) {
        const q = surfAt(ut(i), (j / NA) * 2 - 1, extra);
        pos.push(q.x, q.y, q.z);
      }
    idx.push(...gridIdx(NU + 1, NA + 1, k === 1, k * (NU + 1) * (NA + 1)));
  }
  ctx.g.add(meshOf(geometry(pos, idx), mat));
  // étiquette sur le haut de la languette (ex. « NIKE » sur une Killshot)
  if (sp.tongueLabel) {
    const lab = sp.tongueLabel;
    const ua = u0 + 0.016, ub = u0 + 0.048;
    const lp = [], luv = [];
    const NI = 8, NJ = 12;
    for (let i = 0; i <= NI; i++)
      for (let j = 0; j <= NJ; j++) {
        const u = lerp(ua, ub, i / NI), al = lerp(0.46, -0.46, j / NJ);
        const q = surfAt(u, al, (th, free) => topOff(th, free) + 0.0012);
        lp.push(q.x, q.y, q.z);
        luv.push(j / NJ, 1 - i / NI);
      }
    const w = 0.92 * Tg.hw, hgt = ub - ua;
    const m = meshOf(geometry(lp, gridIdx(NI + 1, NJ + 1), { uv: luv }), textMat(lab.text || '', { color: lab.color || '#ffffff', bg: lab.bg || null, aspect: w / hgt, weight: 800 }), false);
    m.userData.text = true;
    ctx.g.add(m);
  }
}

function lacing(ctx) {
  const { L, C, sp } = ctx;
  const K = C.laces;
  const count = sp.eyelets || K.count;
  const us = Array.from({ length: count }, (_, i) => lerp(K.from, K.to, i / (count - 1)));
  const eyeOff = ctx.eyestayOff || 0;
  const eyeA = (u, lat) => {
    const e = ctx.edgeLat(u, lat);
    return Math.max(0.05, e - K.de / ctx.speed(u, e, lat));
  };
  const lc = ctx.lc;
  const laceHex = sp.laces || (ctx.formal ? (lc < 0.3 ? '#1e1e20' : tone(sp.color, -0.45)) : lc > 0.75 ? '#e9e8e3' : lc < 0.2 ? '#2c2c2e' : '#f4f3ef');
  const laceMat = mk(K.flat ? 'fabric' : 'wax', laceHex);
  const surf = (u, aW, lift) => {
    const p = L.P(u, aW), n = L.N(u, aW);
    return { p: V3(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift), n: V3(n[0], n[1], n[2]) };
  };
  const tongueLift = (u) => {
    const t = ctx.tongueTop ? ctx.tongueTop(u) : null;
    if (!t) return 0.004;
    const p = L.P(u, HALF), n = L.N(u, HALF);
    return (t.x - p[0]) * n[0] + (t.y - p[1]) * n[1] + (t.z - p[2]) * n[2];
  };
  const W = K.w;
  const lace = (path) => {
    if (K.flat) ctx.g.add(strap(path, W, 0.0026, laceMat));
    else ctx.g.add(tube(path.map((q) => q.p), W / 2, laceMat));
  };
  // brin entre un œillet extérieur et un œillet intérieur, par-dessus la languette
  const seg = (ua, ub, over) => {
    const a0 = eyeA(ua, true), a1 = PI - eyeA(ub, false);
    const path = [];
    const NS = 18;
    const top = Math.max(0.004, tongueLift((ua + ub) / 2) + W * 0.35 + 0.0015);
    for (let i = 0; i <= NS; i++) {
      const t = i / NS;
      const u = lerp(ua, ub, t), aW = lerp(a0, a1, t);
      const s = Math.sin(PI * t);
      const lift = eyeOff + 0.0022 + (top + over - eyeOff - 0.0022) * Math.pow(s, 0.6);
      path.push(surf(u, aW, lift));
    }
    lace(path);
  };
  const last = count - 1;
  if (K.cross) {
    seg(us[last], us[last], 0);
    for (let i = last; i > 0; i--) {
      seg(us[i], us[i - 1], 0.0022);
      // brin inverse : de l'intérieur vers l'extérieur
      const a0 = PI - eyeA(us[i], false), a1 = eyeA(us[i - 1], true);
      const path = [];
      const top = Math.max(0.004, tongueLift((us[i] + us[i - 1]) / 2) + W * 0.35 + 0.0015);
      for (let k = 0; k <= 18; k++) {
        const t = k / 18;
        const s = Math.sin(PI * t);
        path.push(surf(lerp(us[i], us[i - 1], t), lerp(a0, a1, t), eyeOff + 0.0022 + (top - eyeOff - 0.0022) * Math.pow(s, 0.6)));
      }
      lace(path);
    }
  } else for (let i = last; i >= 0; i--) seg(us[i], us[i], 0);

  // œillets
  const ringMat = K.metal || sp.metalEyelets ? mk('metal', sp.eyeletColor || (lc < 0.3 ? '#3a3a3c' : '#9a8a6a')) : mk(ctx.formal ? 'leather' : 'fabric', tone(ctx.eyestayHex || sp.color, lc > 0.6 ? -0.12 : 0.12));
  const holeMat = mk('fabric', '#151516');
  for (const u of us)
    for (const lat of [true, false]) {
      const aL = eyeA(u, lat);
      const aW = ctx.world(aL, lat);
      const s = surf(u, aW, eyeOff + 0.0006);
      const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), s.n);
      const ro = K.metal ? 0.0058 : ctx.formal ? 0.0036 : 0.0052;
      const ring = meshOf(new THREE.TorusGeometry(ro, K.metal ? 0.0017 : 0.0012, 8, 20), ringMat, false);
      ring.quaternion.copy(q);
      ring.position.copy(s.p);
      ctx.g.add(ring);
      const hole = meshOf(new THREE.CircleGeometry(ro * 0.82, 16), holeMat, false);
      hole.quaternion.copy(q);
      hole.position.copy(s.p).addScaledVector(s.n, 0.0002);
      ctx.g.add(hole);
    }

  // nœud, boucles et bouts qui retombent
  const uK = us[0] - 0.006;
  const kTop = Math.max(0.006, tongueLift(uK) + 0.006);
  const at = (du, z, lift) => {
    const u = uK + du;
    const lat = z >= 0;
    const aL = Math.min(ctx.zToA(u, Math.abs(z), lat), HALF);
    const aW = ctx.world(Math.max(0.02, aL), lat);
    const base = Math.abs(z) < 0.03 ? Math.max(kTop - 0.004, eyeOff) : eyeOff;
    return surf(u, aW, base + lift);
  };
  const S = ctx.formal ? 0.7 : 1;
  // sur une tige montante (boots), le devant est presque vertical : boucles à plat sur les côtés, bouts qui retombent vers l'avant
  const steep = Math.abs(L.T(uK + 0.01) - L.T(uK - 0.01)) / 0.02 > 1.2;
  const D = steep ? -0.3 : 1;
  const knot = at(0, 0, 0.004);
  ctx.g.add(tube([at(0.004, -0.008 * S, 0.003).p, knot.p, at(-0.004, 0.008 * S, 0.003).p], W * 0.75, laceMat));
  for (const sd of [1, -1]) {
    const loop = [[0, 0.004], [0.012, 0.024], [0.026, 0.046], [0.022, 0.064], [0.004, 0.062], [-0.008, 0.042], [-0.004, 0.02], [0, 0.004]];
    lace(loop.map(([du, z], i) => at(du * S * Math.abs(D), sd * z * S, 0.0045 + 0.004 * Math.sin((PI * i) / (loop.length - 1)))));
    // bout : part du nœud et retombe sur le flanc
    const tail = [[0, 0.004, 0.004], [-0.012, 0.026, 0.005], [-0.026 - (sd > 0 ? 0.008 : 0), 0.05, 0.004], [-0.04 - (sd > 0 ? 0.012 : 0), 0.075, 0.003]];
    const pts = tail.map(([du, z, l]) => at(du * S * D, sd * z * S, l));
    // puis vers le bas, le long du flanc
    const uEnd = uK + (-0.05 - (sd > 0 ? 0.015 : 0)) * S * D;
    const latE = sd > 0;
    const aTop = ctx.zToA(uEnd, 0.085 * S, latE);
    for (const k of [0.85, 0.65]) {
      const aL = Math.min(ctx.edgeLat(uEnd, latE), aTop) * k;
      pts.push(surf(uEnd - (1 - k) * 0.02 * D, ctx.world(aL, latE), 0.003));
    }
    lace(pts);
    // ferret
    const e0 = pts[pts.length - 2].p, e1 = pts[pts.length - 1].p;
    const dir = e1.clone().sub(e0).normalize();
    ctx.g.add(tube([e1.clone().addScaledVector(dir, -0.006), e1.clone().addScaledVector(dir, 0.012)], W * 0.42, mk('wax', tone(laceHex, lc > 0.5 ? -0.25 : 0.2))));
  }
}

/* ---------------- Détails par style ---------------- */

/** Contrefort du talon (bord avant franc et surpiqué). */
function heelCounter(ctx, mat, { front = [0.2, 0.125], top = 1, edges = [0, 0, 0, 1], jag = 0, off = 0.0028 } = {}) {
  patch(ctx, (al, be) => [be * lerp(front[0], front[1], Math.pow(al, 1.2)), al * top], { mat, edges, jag, off, stitch: jag ? null : [{ edge: 3, from: 0.08, to: 0.97 }] });
}

/** Renfort des œillets le long du laçage. */
function eyestay(ctx, mat, { width = 0.024, off = 0.003, jag = 0, u0 = null, u1 = null, stitch = true } = {}) {
  const { C } = ctx;
  const a = u0 ?? ctx.corner - 0.012, b = u1 ?? C.open.to + 0.03;
  ctx.eyestayOff = off;
  patch(ctx, (al, be, lat) => {
    const u = lerp(a, b, al);
    const e = ctx.edgeLat(u, lat);
    return [u, e - (be * width) / ctx.speed(u, e, lat)];
  }, { mode: 'a', mat, off, jag, edges: [1, 1, 0, 1], res: [40, 8], stitch: stitch ? [{ edge: 3, from: 0.03, to: 0.97, inset: 0.0045 }, { edge: 1, from: 0.1, to: 0.9, inset: 0.0045 }] : null });
}

/** Bord avant d'une pièce qui en recouvre une autre (quartier de derby, claque de richelieu…). */
function overlapEdge(ctx, mat, { bot, top, dir = -1, width = 0.026, topQ = 1, edgeStitch = true, rows = [0.0045] }) {
  patch(ctx, (al, be, lat) => {
    const t = Math.pow(al, 1.3);
    const u = lerp(bot, top, t) + dir * be * width;
    return [u, al * topQ];
  }, { mat, edges: [0, 0, 1, 2], res: [30, 10], stitch: edgeStitch ? rows.map((inset) => ({ edge: 2, inset, from: 0.04, to: 0.97 })) : null });
}

/** Bout rapporté (bout droit, renfort de bout) : bord arrière franc et surpiqué. */
function toeCap(ctx, mat, { back = [0.72, 0.8], off = 0.0028, rows = [0.0045], jag = 0 } = {}) {
  patch(ctx, (al, be) => {
    const uc = lerp(back[0], back[1], Math.pow(al, 1.6));
    // échantillonnage resserré vers la pointe, là où le bout s'arrondit le plus
    return [lerp(uc, 1, 1 - Math.pow(1 - be, 1.7)), al];
  }, { mat, off, jag, edges: [0, 0, 1, 0], res: [26, 40], stitch: jag ? null : rows.map((inset) => ({ edge: 2, inset, from: 0.06, to: 1 })) });
}

/** Pare-boue : bande basse du talon au bout. */
function mudguard(ctx, mat, { h = [0.032, 0.05], off = 0.003, jag = 0, from = 0.03 } = {}) {
  patch(ctx, (al, be) => {
    const u = lerp(from, 1, al);
    return [u, be * lerp(h[0], h[1], sstep(0.55, 0.92, u))];
  }, { mode: 'h', mat, off, jag, edges: [1, 0, 0, 1], res: [60, 8], stitch: jag ? null : [{ edge: 3, from: 0.02, to: 0.96 }] });
}

/** Surpiqûre du bord du col (dessus du quartier), d'un bout à l'autre. */
function toplineStitch(ctx, { inset = 0.0048, u0 = null, u1 = null, color } = {}) {
  const { C } = ctx;
  const a = u0 ?? C.open.from + 0.015, b = u1 ?? C.open.to - 0.01;
  for (const lat of [true, false]) {
    const pts = [];
    for (let i = 0; i <= 120; i++) {
      const u = lerp(a, b, i / 120);
      const e = ctx.edgeLat(u, lat);
      const aL = Math.max(0, e - (inset + ctx.thAt(u, e, lat) * 0.2) / ctx.speed(u, e, lat));
      pts.push(ctx.Pv(u, aL, lat, 0.0008));
    }
    stitchLine(ctx, pts, color);
  }
}

/** Bande arrière (couture du talon) des chaussures de ville. */
function backStrip(ctx, mat) {
  patch(ctx, (al, be) => [be * 0.016, al], { mat, off: 0.0022, edges: [0, 0, 0, 1], res: [20, 4], stitch: [{ edge: 3, inset: 0.0035, from: 0.06, to: 0.96 }] });
}

/** « N » de New Balance (italique, avec contour). */
function nMark(ctx, { L: l, R, B, T, w, fill, outline, off = 0.0058, slant = 0.018 }) {
  const strokes = [[[l, B], [l + slant, T]], [[l + slant, T], [R, B]], [[R, B], [R + slant, T]]];
  const d = (T - B) * 0.05;
  if (outline) for (const [a, b] of strokes) decal(ctx, [[a[0], a[1] - d, w * 1.7], [b[0], b[1] + (b[1] > a[1] ? d : -d), w * 1.7]], outline, { off: off - 0.0008 });
  for (const [a, b] of strokes) decal(ctx, [[a[0], a[1], w], [b[0], b[1], w]], fill, { off });
}

/** Logos de marque et textes (spécification de la pièce). */
function logos(ctx) {
  const { sp, lc } = ctx;
  const ac = sp.accentColor || (sp.accent === 'stripes' ? '#f6f5f1' : sp.accent === 'nlogo' ? (lc > 0.6 ? '#8e9095' : '#e9eaec') : tone(sp.color, lc > 0.6 ? -0.12 : 0.18));
  const am = mk('leather', ac, { gloss: 0.35 });
  if (sp.accent === 'swoosh') {
    const front = ctx.style === 'runner' ? 0.04 : 0;
    // virgule : queue fine en haut du talon, ventre bas, crochet pointu vers l'avant
    // hauteurs absolues au-dessus de la ligne de montage : la courbe reste tendue même là où le col se creuse
    const k = ctx.style === 'runner' ? 1.15 : 1;
    const sw = [[0.11, 0.132, 0.0015], [0.2, 0.108, 0.0065], [0.3, 0.086, 0.012], [0.4 + front * 0.3, 0.067, 0.017], [0.48 + front * 0.5, 0.052, 0.021], [0.54 + front, 0.045, 0.019], [0.578 + front, 0.053, 0.012], [0.6 + front, 0.07, 0.006], [0.613 + front, 0.088, 0.0012]];
    decal(ctx, sw.map(([u, h, w]) => [u, h * k, w]), am, { off: 0.0055, N: 80, abs: true });
  } else if (sp.accent === 'stripes') {
    for (let k = 0; k < 3; k++) decal(ctx, [[0.5 + k * 0.058, 0.94, 0.0115], [0.345 + k * 0.058, 0.02, 0.0115]], am, { off: 0.0055, serr: sp.serrated ? 0.13 : 0, N: 110 });
  } else if (sp.accent === 'nlogo') {
    nMark(ctx, { L: 0.36, R: 0.5, B: 0.14, T: 0.6, w: 0.0105, fill: am, outline: sp.accentOutline ? mk('leather', sp.accentOutline, { gloss: 0.3 }) : null });
  }
  if (sp.toeLogo) nMark(ctx, { L: 0.665, R: 0.688, B: 0.8, T: 0.91, w: 0.003, fill: mk('leather', sp.toeLogo, { gloss: 0.3 }), outline: null, off: 0.0052, slant: 0.006 });
  for (const tx of sp.text || []) {
    const [[u0, s0], [u1, s1]] = tx.at;
    const hw = tx.h || 0.012;
    const h0 = s0 * ctx.sideH(u0), h1 = s1 * ctx.sideH(u1);
    const len = Math.hypot(u1 - u0, h1 - h0);
    decal(ctx, [[u0, h0, hw], [u1, h1, hw]], textMat(tx.t, { color: tx.color, aspect: len / (2 * hw * 1.25), metal: tx.metal, serif: tx.serif, spacing: tx.spacing || 0, weight: tx.weight || 700 }), { abs: true, text: true, off: 0.0056, N: 12 });
  }
}

function sneakerDetails(ctx) {
  const { sp, mats, lc } = ctx;
  const second = sp.color2 && !sp.accent ? mats.panel(sp.color2) : null;
  const tonal = mats.panel(sp.color);
  if (sp.layered) return layered(ctx);
  // contrefort, renfort des œillets et quartier
  heelCounter(ctx, sp.heelCap ? mats.over(sp.heelCap) : second || tonal, sp.heelCap ? { front: [0.24, 0.14] } : {});
  ctx.eyestayHex = sp.eyestay || sp.color;
  eyestay(ctx, sp.eyestay ? mats.over(sp.eyestay) : second || tonal);
  overlapEdge(ctx, tonal, { bot: 0.53, top: 0.64, topQ: 0.86 });
  if (sp.toeCap) toeCap(ctx, mats.over(sp.toeCap), { back: [0.68, 0.79] });
  else if (sp.accent === 'stripes') toeCap(ctx, tonal, { back: [0.76, 0.82] });
  if (sp.overlay) {
    const oc = sp.overlayColor || (lc > 0.8 ? '#d6d7d9' : tone(sp.color, lc > 0.35 ? -0.16 : 0.12));
    mudguard(ctx, sp.suede ? mats.over(oc) : mk('leather', oc, { vc: true, gloss: 0.4 }));
  }
  if (sp.heelTab) heelTab(ctx, sp.heelTab);
  logos(ctx);
}

/** Patte de talon d'une autre matière, qui dépasse un peu du col (ex. blanche sur une Gazelle). */
function heelTab(ctx, hex) {
  const mat = mk('leather', hex, { vc: true, gloss: 0.4 });
  patch(ctx, (al, be) => [be * lerp(0.05, 0.036, al), al], { mat, off: 0.0036, edges: [0, 0, 0, 1], res: [24, 6], stitch: [{ edge: 3, inset: 0.0035, from: 0.1, to: 0.95 }] });
  // languette de talon arrondie qui dépasse
  const { L } = ctx;
  const top = ctx.Pv(0.006, HALF);
  const n = V3(-1, 0.25, 0).normalize();
  const path = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    path.push({ p: V3(top.x - 0.004 - 0.006 * t * t, top.y - 0.03 + 0.042 * t, L.cz(0)), n });
  }
  ctx.g.add(strap(path, (t) => 0.034 * (t > 0.75 ? Math.sqrt(clamp01(1 - Math.pow((t - 0.75) / 0.25, 2))) * 0.6 + 0.4 : 1), 0.005, mk('leather', hex, { gloss: 0.4 }), 0.5));
}

/** 2002R « Protection Pack » : daim superposé aux bords bruts sur un mesh. */
function layered(ctx) {
  const { sp, mats, lc } = ctx;
  const light = mats.over(sp.overlayColor || tone(sp.color, 0.25));
  const deep = mats.over(sp.darkColor || tone(sp.color, -0.25));
  const J = 0.0024;
  heelCounter(ctx, light, { front: [0.25, 0.15], top: 0.9, edges: [0, 1, 0, 1], jag: J, off: 0.003 });
  mudguard(ctx, light, { h: [0.04, 0.058], off: 0.0036, jag: J, from: 0.05 });
  // aile centrale en diagonale
  patch(ctx, (al, be) => [lerp(0.16, 0.5, al) + be * 0.065, lerp(0.84, 0.05, Math.pow(al, 0.9))], { mat: light, off: 0.0042, jag: J, edges: [1, 0, 1, 1], res: [36, 10] });
  ctx.eyestayHex = sp.overlayColor || tone(sp.color, 0.25);
  eyestay(ctx, light, { width: 0.028, off: 0.0048, jag: J, stitch: false });
  toeCap(ctx, deep, { back: [0.86, 0.9], off: 0.0036, jag: J });
  patch(ctx, (al, be) => [be * 0.075, lerp(0.78, 1, al)], { mat: deep, off: 0.0044, jag: J, edges: [1, 0, 0, 1], res: [10, 12] });
  void lc;
  logos(ctx);
}

function runnerDetails(ctx) {
  const { sp, mats, lc } = ctx;
  if (sp.layered) return layered(ctx);
  const oc = sp.overlayColor || (lc > 0.8 ? '#d6d7d9' : tone(sp.color, lc > 0.35 ? -0.16 : 0.14));
  const om = sp.leather ? mk('leather', oc, { vc: true, gloss: 0.4 }) : mats.over(oc);
  heelCounter(ctx, om, { front: [0.24, 0.13], top: 0.92, edges: [0, 1, 0, 1] });
  mudguard(ctx, om, { h: [0.036, 0.055] });
  ctx.eyestayHex = oc;
  eyestay(ctx, om);
  toeCap(ctx, om, { back: [0.84, 0.88] });
  logos(ctx);
}

function formalDetails(ctx) {
  const { style, sp, mats, C } = ctx;
  const tonal = mats.panel(sp.color, ctx.kind);
  ctx.eyestayHex = sp.color;
  backStrip(ctx, tonal);
  if (style === 'derby' || style === 'boot') {
    // quartiers posés sur la claque, bord avant franc
    const top = C.open.to - 0.03;
    overlapEdge(ctx, tonal, { bot: style === 'boot' ? 0.5 : 0.48, top, rows: [0.005] });
    toplineStitch(ctx);
    if (style === 'boot') pullLoop(ctx, sp.loop || sp.color);
  } else if (style === 'oxford') {
    // claque posée sur les quartiers (laçage fermé), bout droit surpiqué
    patch(ctx, (al, be) => [lerp(0.44, C.open.to - 0.012, Math.pow(al, 1.25)) + be * 0.026, al], { mat: tonal, edges: [0, 0, 1, 2], res: [30, 10], stitch: [{ edge: 2, inset: 0.0045, from: 0.04, to: 0.97 }] });
    toplineStitch(ctx);
    if (!sp.plainToe) toeCap(ctx, tonal, { back: [0.77, 0.81], off: 0.0024, rows: [0.0042, 0.0078] });
  } else if (style === 'loafer') {
    toplineStitch(ctx, { u1: C.open.to - 0.002 });
    loaferDetails(ctx, tonal);
  } else if (style === 'chelsea') {
    toplineStitch(ctx);
    chelseaDetails(ctx);
  }
}

/** Mocassin : plateau surpiqué en U et bride à fente. */
function loaferDetails(ctx, tonal) {
  const { L, sp } = ctx;
  // bourrelet du plateau
  const path = [];
  const u0 = 0.5, uR = 0.83;
  const za = (u) => 0.74 * Math.min(L.W(u, true), L.W(u, false));
  const push = (u, z) => {
    const lat = z >= 0;
    const aL = ctx.zToA(u, Math.abs(z), lat);
    path.push({ u, aL, lat });
  };
  for (let i = 0; i <= 20; i++) push(lerp(u0, uR, i / 20), za(lerp(u0, uR, i / 20)));
  const rz = za(uR);
  for (let i = 1; i < 24; i++) {
    const t = (i / 24) * PI;
    push(uR + rz * 0.62 * Math.sin(t), rz * Math.cos(t));
  }
  for (let i = 20; i >= 0; i--) push(lerp(u0, uR, i / 20), -za(lerp(u0, uR, i / 20)));
  const bead = path.map((q) => ctx.Pv(q.u, q.aL, q.lat, 0.0026));
  ctx.g.add(tube(bead, 0.0045, mk('leather', tone(sp.color, ctx.lc < 0.2 ? 0.04 : -0.04), { gloss: 0.5 })));
  for (const s of [-1, 1]) {
    const pts = path.map((q) => {
      const p = ctx.Pv(q.u, q.aL, q.lat);
      const c = ctx.Pv(lerp(q.u, 0.6, 0.0), HALF);
      void c;
      return { q, p };
    });
    // surpiqûres de part et d'autre du bourrelet (décalées vers l'intérieur / l'extérieur du U)
    const line = pts.map(({ q }) => {
      const z = (q.lat ? 1 : -1) * (L.W(q.u, q.lat) * Math.pow(Math.abs(Math.cos(ctx.world(q.aL, q.lat))), 2 / L.n(q.u)));
      const zz = Math.abs(z) + s * 0.0075;
      const aL = ctx.zToA(q.u, Math.max(0, zz), q.lat);
      return ctx.Pv(q.u + (q.u > uR ? s * 0.005 : 0), aL, q.lat, 0.001);
    });
    stitchLine(ctx, line);
  }
  // bride (saddle) et sa fente
  patch(ctx, (al, be) => [lerp(0.47, 0.555, be) - 0.01 * (1 - al), lerp(ctx.hToA(0.51, 0.035), HALF, al)], { mode: 'a', mat: tonal, off: 0.0038, edges: [1, 0, 1, 1], res: [24, 12], stitch: [{ edge: 2, inset: 0.0042, from: 0.05, to: 1 }, { edge: 3, inset: 0.0042, from: 0.05, to: 1 }] });
  patch(ctx, (al, be) => {
    const z = al * 0.032;
    const half = 0.0085 * Math.sqrt(clamp01(1 - Math.pow(al, 2)));
    return [0.515 + (be * 2 - 1) * half, HALF - (HALF - ctx.zToA(0.515, z))];
  }, { mode: 'a', mat: mk('leather', tone(sp.color, -0.6), { vc: true }), off: 0.0043, edges: [0, 1, 1, 1], res: [12, 8], shade: 0.6 });
}

/** Chelsea : élastiques latéraux et tirette arrière. */
function chelseaDetails(ctx) {
  const { sp, lc } = ctx;
  const el = mk('elastic', sp.elastic || (lc < 0.35 ? '#232325' : tone(sp.color, -0.5)), { vc: true });
  const uc = 0.24;
  patch(ctx, (al, be, lat) => {
    const w = 0.012 + 0.052 * Math.pow(be, 1.1);
    const u = uc + (al * 2 - 1) * w;
    return [u, lerp(ctx.hToA(u, 0.12, lat), ctx.edgeLat(u, lat), be)];
  }, { mode: 'a', mat: el, off: 0.0014, edges: [1, 1, 1, 0], res: [16, 20], shade: 0.65 });
  // surpiqûres autour du V
  for (const lat of [true, false])
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 30; i++) {
        const be = i / 30;
        const w = 0.012 + 0.052 * Math.pow(be, 1.1) + 0.006;
        const u = uc + s * w;
        pts.push(ctx.Pv(u, lerp(ctx.hToA(u, 0.112, lat), ctx.edgeLat(u, lat) - 0.02, be), lat, 0.0008));
      }
      stitchLine(ctx, pts);
    }
  pullLoop(ctx, sp.loop || (lc < 0.35 ? '#2a2a2c' : tone(sp.color, -0.3)), true);
}

/** Tirette ou boucle de talon qui dépasse en haut de la tige. */
function pullLoop(ctx, hex, fabricLoop = false) {
  const top = ctx.Pv(0.004, HALF);
  const z = ctx.L.cz(0);
  const n = V3(-1, 0, 0);
  const pts = [[0.014, -0.04], [0.008, 0.0], [-0.002, 0.03], [-0.014, 0.036], [-0.022, 0.016], [-0.018, -0.02], [-0.012, -0.05]];
  const path = pts.map(([dx, dy]) => ({ p: V3(top.x + dx, top.y + dy, z), n }));
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)].p, b = path[Math.min(path.length - 1, i + 1)].p;
    const tg = b.clone().sub(a).normalize();
    path[i].n = V3(-tg.y, tg.x, 0);
  }
  ctx.g.add(strap(path, 0.026, 0.0035, mk(fabricLoop ? 'elastic' : 'leather', hex, { gloss: 0.3 }), 0.5));
}

function espadrilleDetails(ctx) {
  const { L, sp } = ctx;
  // couture main entre la toile et le jute
  for (const lat of [true, false]) {
    const pts = [];
    for (let i = 0; i <= 160; i++) {
      const u = i / 160;
      pts.push(ctx.Pv(u, ctx.hToA(u, 0.007, lat), lat, 0.0008));
    }
    stitchLine(ctx, pts, sp.thread || '#e4d9c2', { step: 0.009, len: 0.0062, r: 0.0012 });
  }
  void L;
}

/* ---------------- Semelle ---------------- */

function soleTexture(ctx) {
  const { S, sp, lc } = ctx;
  const W = 1024, H = 256, MAXH = 0.16;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const b = document.createElement('canvas');
  b.width = W;
  b.height = H;
  const img = c.getContext('2d').createImageData(W, H), bim = b.getContext('2d').createImageData(W, H);
  const rgb = (hex) => {
    const k = new THREE.Color(hex);
    k.convertLinearToSRGB();
    return [k.r * 255, k.g * 255, k.b * 255];
  };
  const shade = (col, f) => col.map((v) => Math.max(0, Math.min(255, v * f)));
  const lighten = (col, f) => col.map((v) => v + (255 - v) * f);
  const base = rgb(S.color);
  const pick = (hex, fb) => (hex ? rgb(hex) : fb);
  const mid = pick(sp.mid, rgb(lc > 0.6 ? '#f1efea' : '#e8e6e0'));
  const pod = sp.pod ? rgb(sp.pod) : null;
  const stripe = sp.stripe ? rgb(sp.stripe) : null;
  for (let x = 0; x < W; x++) {
    const s = (x + 0.5) / W;
    const u = s <= 0.5 ? s * 2 : (1 - s) * 2;
    const h = S.top(u) - S.bot(u);
    for (let y = 0; y < H; y++) {
      const rel = (1 - (y + 0.5) / H) * MAXH;
      let col = base, bump = 0.5;
      const k = S.kind;
      if (k === 'cup') {
        col = base.map((v) => v * (1 + 0.035 * (hash1(x * 0.37 + y * 0.011) - 0.5)));
        if (rel < 0.0065) col = shade(base, 0.9);
        if (S.ribs && rel > 0.0065 && rel < h * 0.42 && x % 5 < 2) {
          col = shade(base, 0.93);
          bump = 0.25;
        }
        const gr = h * 0.5;
        if (Math.abs(rel - gr) < 0.0008) {
          col = shade(base, 0.76);
          bump = 0.1;
        } else if (rel > gr - 0.0022 && rel < gr - 0.0008) col = lighten(base, 0.12);
      } else if (k === 'run') {
        col = mid;
        const oh = 0.02 + 0.03 * sstep(0.86, 1, u) + 0.008 * (1 - sstep(0, 0.08, u));
        if (rel < oh) col = base;
        if (Math.abs(rel - oh) < 0.0007) {
          col = shade(base, 0.8);
          bump = 0.2;
        }
        if (u < 0.5 && Math.abs(rel - h * 0.64) < 0.0006) {
          col = shade(mid, 0.9);
          bump = 0.25;
        }
        if (stripe && u > 0.28 && u < 0.55 && rel > h * 0.7 && rel < h * 0.78) col = stripe;
        if (pod) {
          const n = sp.pods || 1;
          for (let i = 0; i < n; i++) {
            const cu = n > 1 ? 0.06 + i * 0.085 : 0.13, hu = n > 1 ? 0.034 : 0.07;
            const du = Math.abs(u - cu) / hu, dv = Math.abs(rel - h * 0.44) / (h * 0.17);
            const r = Math.pow(Math.pow(du, 4) + Math.pow(dv, 4), 0.25);
            if (r < 1) {
              col = r > 0.86 ? shade(pod, 0.7) : rel > h * 0.52 ? lighten(pod, 0.22) : pod;
              bump = r > 0.86 ? 0.15 : 0.35;
            }
          }
        }
      } else if (k === 'welt' || k === 'lug') {
        col = base;
        if (rel > h - 0.0042 && rel < h - 0.0028) {
          col = shade(base, 0.7);
          bump = 0.15;
        } else if (rel > h - 0.0016) col = lighten(base, 0.1);
        if (k === 'welt' && u < S.uHeel + 0.004) {
          if (rel < 0.009) col = rgb('#161617');
          else if (Math.abs(rel - 0.009) < 0.0007) col = lighten(base, 0.2);
          else if (rel < h - 0.006 && Math.abs(((rel - 0.009) % 0.0135) - 0.0135) < 0.0005) col = lighten(base, 0.14);
        }
        if (k === 'lug' && rel < h * 0.42) {
          if (x % 20 < 8) {
            col = shade(base, 0.62);
            bump = 0.1;
          }
          if (Math.abs(rel - h * 0.42) < 0.0008) col = shade(base, 0.7);
        }
      } else if (k === 'crepe') {
        const n = hash1(Math.floor(x / 3) * 7.1 + Math.floor(y / 3) * 3.3);
        col = base.map((v) => v * (0.92 + 0.12 * n));
        bump = 0.4 + 0.3 * n;
        if (rel < 0.004) col = shade(base, 0.85);
      } else if (k === 'jute') {
        const jute = rgb(sp.rope || '#cdb48a');
        col = jute;
        if (rel < 0.007) col = rgb(sp.sole && sp.sole !== 'gum' ? sp.sole : '#3a3330');
        else {
          const row = Math.floor((rel - 0.007) / 0.0105);
          const py = (rel - 0.007) % 0.0105;
          const ph = (x + (row % 2 ? 1 : -1) * (py / 0.0105) * 9 + 900) % 9;
          if (ph < 2.2) {
            col = shade(jute, 0.78);
            bump = 0.2;
          } else bump = 0.65;
          if (py < 0.0008) {
            col = shade(jute, 0.7);
            bump = 0.05;
          }
        }
      }
      const i = 4 * (y * W + x);
      img.data[i] = col[0];
      img.data[i + 1] = col[1];
      img.data[i + 2] = col[2];
      img.data[i + 3] = 255;
      bim.data[i] = bim.data[i + 1] = bim.data[i + 2] = bump * 255;
      bim.data[i + 3] = 255;
    }
  }
  c.getContext('2d').putImageData(img, 0, 0);
  b.getContext('2d').putImageData(bim, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b);
  return { map, bump };
}

function sole(ctx) {
  const { L, S, sp, g, lc, formal, style } = ctx;
  const GUM = '#b58c5c';
  S.color = sp.sole === 'gum' ? GUM : sp.sole || (formal ? (lc < 0.25 || style === 'boot' ? '#1d1d1f' : '#3a2a20') : style === 'espadrille' ? '#cdb48a' : lc > 0.85 ? '#f3f1ea' : '#f3f1ec');
  if (S.kind === 'crepe') S.color = sp.sole === 'gum' ? '#c9a26b' : S.color;
  if (S.kind === 'cup' && ctx.sp.accent === 'stripes' && !sp.soleH) S.ribs = true;
  if (S.kind === 'cup' && sp.soleH && sp.soleH < 0.055) S.ribs = true;
  const us = sampleU([S.uHeel || 0.3, 0.5]);
  const pts = [];
  const add = (u, lat) => {
    const p = L.P(u, lat ? 0 : PI);
    pts.push({ u, lat, x: p[0], z: p[2], s: lat ? u / 2 : 1 - u / 2 });
  };
  us.forEach((u) => add(u, true));
  for (let i = us.length - 2; i >= 0; i--) add(us[i], false);
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const pr = pts[i === 0 ? n - 2 : i - 1], nx = pts[i === n - 1 ? 1 : i + 1];
    const tx = nx.x - pr.x, tz = nx.z - pr.z, l = Math.hypot(tx, tz) || 1;
    pts[i].nx = -tz / l;
    pts[i].nz = tx / l;
  }
  const rows = (u) => {
    const yt = S.top(u), yb = S.bot(u), m = S.mFn(u);
    const H = Math.max(0.004, yt - yb);
    const rt = Math.min(S.rt, H * 0.4), rb = Math.min(S.rb, H * 0.3);
    const R = [[-0.02, yt - 0.002], [-0.0015, yt]];
    for (let k = 0; k <= 4; k++) {
      const th = (k / 4) * HALF;
      R.push([m - rt + rt * Math.sin(th), yt - rt + rt * Math.cos(th)]);
    }
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      R.push([m + (S.bulge || 0) * Math.sin(PI * t) * H, lerp(yt - rt, yb + rb, t)]);
    }
    for (let k = 0; k <= 4; k++) {
      const th = (k / 4) * HALF;
      R.push([m - rb + rb * Math.cos(th), yb + rb - rb * Math.sin(th)]);
    }
    return R;
  };
  const pos = [], uv = [];
  let NR = 0;
  for (const pt of pts) {
    const R = rows(pt.u);
    NR = R.length;
    const yb = S.bot(pt.u);
    for (const [d, y] of R) {
      pos.push(pt.x + pt.nx * d, y, pt.z + pt.nz * d);
      uv.push(pt.s, (y - yb) / 0.16);
    }
  }
  const geo = geometry(pos, gridIdx(n, NR), { uv });
  // raccord sans pli à l'arrière du talon
  const nr = geo.attributes.normal;
  for (let j = 0; j < NR; j++) {
    const a = j, b = (n - 1) * NR + j;
    const v = V3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
    nr.setXYZ(a, v.x, v.y, v.z);
    nr.setXYZ(b, v.x, v.y, v.z);
  }
  const { map, bump } = soleTexture(ctx);
  const gum = sp.sole === 'gum' || S.kind === 'crepe';
  const mat = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 1.4, roughness: gum ? 0.48 : S.kind === 'welt' ? 0.38 : 0.62, clearcoat: gum ? 0.3 : S.kind === 'welt' ? 0.45 : 0, clearcoatRoughness: 0.3, side: THREE.DoubleSide });
  g.add(meshOf(geo, mat));
  // dessous
  const len = us.length;
  const K = 8, bp = [], buv = [];
  for (let i = 0; i < len; i++) {
    const a = pts[i], b = i === len - 1 ? pts[i] : pts[2 * len - 2 - i];
    const ra = rows(a.u), m = S.mFn(a.u), rb = Math.min(S.rb, (S.top(a.u) - S.bot(a.u)) * 0.3);
    void ra;
    const yb = S.bot(a.u);
    const A = [a.x + a.nx * (m - rb), a.z + a.nz * (m - rb)], B = [b.x + b.nx * (m - rb), b.z + b.nz * (m - rb)];
    for (let k = 0; k <= K; k++) {
      bp.push(lerp(A[0], B[0], k / K), yb, lerp(A[1], B[1], k / K));
      buv.push(0.25, 0.002);
    }
  }
  g.add(meshOf(geometry(bp, gridIdx(len, K + 1), { uv: buv }), mat));

  // trépointe surpiquée
  if (S.kind === 'welt' || S.kind === 'lug' || sp.weltStitch) {
    // de l'extérieur du talon vers le bout, puis retour côté intérieur
    const line = pts.filter((p) => p.u > 0.27).map((p) => V3(p.x + p.nx * S.mFn(p.u) * 0.55, S.top(p.u) + 0.0011, p.z + p.nz * S.mFn(p.u) * 0.55));
    stitchLine(ctx, line, sp.weltStitch || tone(S.color, lc < 0.3 || S.color === '#1d1d1f' ? 0.22 : -0.2), { step: 0.0055, len: 0.0034, r: 0.0009 });
  }
  if (S.kind === 'cup' && (sp.cupStitch || (!sp.accent && !sp.suede))) {
    const line = pts.map((p) => {
      const h = S.top(p.u) - S.bot(p.u);
      return V3(p.x + p.nx * (S.mFn(p.u) + 0.0009), S.bot(p.u) + h * 0.74, p.z + p.nz * (S.mFn(p.u) + 0.0009));
    });
    stitchLine(ctx, line, sp.cupStitch || tone(S.color, -0.22), { step: 0.0062, len: 0.0036 });
  }
}

/* ---------------- Assemblage ---------------- */

function buildShoe(sp, style) {
  const ctx = context(sp, style);
  materials(ctx);
  upper(ctx);
  if (style === 'sneaker') sneakerDetails(ctx);
  else if (style === 'runner') runnerDetails(ctx);
  else if (style === 'espadrille') espadrilleDetails(ctx);
  else formalDetails(ctx);
  collar(ctx);
  if (ctx.C.laces) {
    tongue(ctx);
    lacing(ctx);
  }
  sole(ctx);
  stitchMeshes(ctx);
  return ctx.g;
}

/** Copie miroir (pied droit) : positions et normales retournées, textes toujours lisibles. */
function mirrored(src) {
  const dst = src.clone(true);
  const S = new THREE.Matrix4().makeScale(1, 1, -1);
  dst.traverse((o) => {
    if (o.isInstancedMesh) {
      o.instanceMatrix = o.instanceMatrix.clone();
      const m = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        m.premultiply(S).multiply(S);
        o.setMatrixAt(i, m);
      }
      return;
    }
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i));
    const nrm = geo.attributes.normal;
    if (nrm) for (let i = 0; i < nrm.count; i++) nrm.setZ(i, -nrm.getZ(i));
    if (geo.index) {
      const a = geo.index.array;
      for (let i = 0; i < a.length; i += 3) {
        const t = a[i + 1];
        a[i + 1] = a[i + 2];
        a[i + 2] = t;
      }
    }
    if (o.userData.text && geo.attributes.uv) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    }
    o.geometry = geo;
    o.updateMatrix();
    const M = o.matrix.clone().premultiply(S).multiply(S);
    M.decompose(o.position, o.quaternion, o.scale);
  });
  return dst;
}

/** Paire de chaussures (gauche devant, droite derrière) prête à être rendue. */
export function shoePair(sp, style) {
  const left = buildShoe(sp, style);
  const right = mirrored(left);
  left.position.z += 0.17;
  right.position.z -= 0.2;
  right.position.x -= 0.16;
  const g = new THREE.Group();
  g.add(left, right);
  return g;
}
