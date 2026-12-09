// Traitement des photos, entièrement sur l'appareil : redimensionnement, détourage, cadrage,
// retouche douce et détection des couleurs.

import { nearestColor, rgbToHex } from './colors.js';

const BG_AI_URL = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });

export async function loadBitmap(blob) {
  if (globalThis.createImageBitmap) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch (_) {
      /* repli ci-dessous */
    }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw new Error('Image illisible');
  }
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return img;
}

export function drawScaled(src, max) {
  const w0 = src.width || src.naturalWidth;
  const h0 = src.height || src.naturalHeight;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = makeCanvas(w0 * k, h0 * k);
  const g = ctx2d(c);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function toBlob(c, type = 'image/jpeg', quality = 0.88) {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Encodage impossible'))), type, quality));
}

/** Image avec transparence : WebP si le navigateur sait l'encoder, sinon PNG. */
async function encodeAlpha(c) {
  try {
    const webp = await toBlob(c, 'image/webp', 0.9);
    if (webp.type === 'image/webp') return webp;
  } catch (_) {
    /* repli PNG */
  }
  return toBlob(c, 'image/png');
}

export function hasTransparency(c) {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  let n = 0, t = 0;
  for (let i = 3; i < data.length; i += 4 * 9) {
    n++;
    if (data[i] < 200) t++;
  }
  return n > 0 && t / n > 0.03;
}

/* ---------------- Détourage local (fond uni) ---------------- */

function labArrays(data, n) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = lin[data[i]], g = lin[data[i + 1]], b = lin[data[i + 2]];
    const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
    const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
    const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    L[p] = 116 * y - 16;
    A[p] = 500 * (x - y);
    B[p] = 200 * (y - z);
  }
  return { L, A, B };
}

function kmeans(points, k, iters = 10) {
  // points : tableau de [L, a, b] ; initialisation déterministe répartie
  if (points.length <= k) return points.map((p) => ({ c: p.slice(), n: 1 }));
  const centers = [];
  centers.push(points[0].slice());
  while (centers.length < k) {
    let best = null, bd = -1;
    for (let i = 0; i < points.length; i += Math.max(1, Math.floor(points.length / 400))) {
      const p = points[i];
      let d = Infinity;
      for (const c of centers) d = Math.min(d, (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2);
      if (d > bd) { bd = d; best = p; }
    }
    centers.push(best.slice());
  }
  let counts = new Array(k).fill(0);
  for (let it = 0; it < iters; it++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const p of points) {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const c = centers[j];
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      counts[bi]++;
      sums[bi][0] += p[0]; sums[bi][1] += p[1]; sums[bi][2] += p[2];
    }
    for (let j = 0; j < k; j++) if (counts[j]) centers[j] = sums[j].map((v) => v / counts[j]);
  }
  return centers.map((c, j) => ({ c, n: counts[j] }));
}

/**
 * Retire un fond uni (drap, mur, sol) par remplissage depuis les bords.
 * Renvoie un canvas avec transparence, ou null si le fond est trop chargé.
 */
export function removeBackgroundLocal(src) {
  const work = drawScaled(src, 360);
  const w = work.width, h = work.height, n = w * h;
  const data = ctx2d(work).getImageData(0, 0, w, h).data;
  const { L, A, B } = labArrays(data, n);
  // Échantillon des bords
  const border = [];
  const pushB = (p) => border.push([L[p], A[p], B[p]]);
  for (let x = 0; x < w; x++) { pushB(x); pushB((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { pushB(y * w); pushB(y * w + w - 1); }
  const clusters = kmeans(border, 3).filter((c) => c.n / border.length >= 0.12);
  const coverage = clusters.reduce((a, c) => a + c.n, 0) / border.length;
  if (!clusters.length || coverage < 0.6) return null;
  const T = 13, T2 = 5.5;
  const bgDist = (p) => {
    let d = Infinity;
    for (const { c } of clusters) d = Math.min(d, Math.hypot(L[p] - c[0], A[p] - c[1], B[p] - c[2]));
    return d;
  };
  const isBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;
  const seed = (p) => {
    if (!isBg[p] && bgDist(p) < T * 1.25) { isBg[p] = 1; queue[qt++] = p; }
  };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (qh < qt) {
    const p = queue[qh++];
    const x = p % w, y = (p / w) | 0;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
    for (const q of nb) {
      if (q < 0 || isBg[q]) continue;
      const dg = bgDist(q);
      const dl = Math.hypot(L[q] - L[p], A[q] - A[p], B[q] - B[p]);
      if (dg < T || (dl < T2 && dg < T * 2.2)) { isBg[q] = 1; queue[qt++] = q; }
    }
  }
  // Composantes du premier plan : on garde les grandes (une paire de chaussures = 2 morceaux)
  const label = new Int32Array(n).fill(-1);
  const sizes = [];
  for (let p = 0; p < n; p++) {
    if (isBg[p] || label[p] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    qh = qt = 0;
    queue[qt++] = p;
    label[p] = id;
    while (qh < qt) {
      const u = queue[qh++];
      size++;
      const x = u % w, y = (u / w) | 0;
      const nb = [x > 0 ? u - 1 : -1, x < w - 1 ? u + 1 : -1, y > 0 ? u - w : -1, y < h - 1 ? u + w : -1];
      for (const q of nb) if (q >= 0 && !isBg[q] && label[q] < 0) { label[q] = id; queue[qt++] = q; }
    }
    sizes.push(size);
  }
  const largest = Math.max(0, ...sizes);
  const fgArea = sizes.filter((s) => s >= largest * 0.12).reduce((a, s) => a + s, 0) / n;
  if (fgArea < 0.04 || fgArea > 0.96) return null;
  // Masque flou (bords doux) à basse résolution
  let alpha = new Float32Array(n);
  for (let p = 0; p < n; p++) alpha[p] = !isBg[p] && sizes[label[p]] >= largest * 0.12 ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(n);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            s += alpha[yy * w + xx];
            c++;
          }
        out[y * w + x] = s / c;
      }
    alpha = out;
  }
  // Application à pleine résolution (interpolation bilinéaire du masque)
  const full = drawScaled(src, 1400);
  const W = full.width, H = full.height;
  const g = ctx2d(full);
  const img = g.getImageData(0, 0, W, H);
  const px = img.data;
  const sx = (w - 1) / Math.max(1, W - 1), sy = (h - 1) / Math.max(1, H - 1);
  for (let Y = 0; Y < H; Y++) {
    const fy = Y * sy, y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let X = 0; X < W; X++) {
      const fx = X * sx, x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      const a = alpha[y0 * w + x0] * (1 - tx) * (1 - ty) + alpha[y0 * w + x1] * tx * (1 - ty) + alpha[y1 * w + x0] * (1 - tx) * ty + alpha[y1 * w + x1] * tx * ty;
      // courbe de contraste sur le masque pour des bords nets mais doux
      const v = Math.min(1, Math.max(0, (a - 0.25) / 0.5));
      px[(Y * W + X) * 4 + 3] = Math.round(v * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return full;
}

/** Détourage par un modèle d'IA exécuté dans le navigateur (téléchargé une fois, ~40 Mo). */
export async function removeBackgroundAI(blob, onProgress) {
  const mod = await import(/* @vite-ignore */ BG_AI_URL);
  return mod.removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, cur, total) => onProgress?.(key, total ? cur / total : 0),
  });
}

/* ---------------- Cadrage et retouche ---------------- */

function alphaBBox(c) {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (data[(y * c.width + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Recadre la pièce détourée au centre d'un carré transparent. */
export function frameCutout(c, size = 1024) {
  const bb = alphaBBox(c) || { x: 0, y: 0, w: c.width, h: c.height };
  const side = Math.max(bb.w, bb.h) * 1.12;
  const out = makeCanvas(Math.min(size, side), Math.min(size, side));
  const k = out.width / side;
  const g = ctx2d(out);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, bb.x, bb.y, bb.w, bb.h, (out.width - bb.w * k) / 2, (out.height - bb.h * k) / 2, bb.w * k, bb.h * k);
  return out;
}

export function squareCrop(c, size = 1024) {
  const side = Math.min(c.width, c.height);
  const out = makeCanvas(Math.min(size, side), Math.min(size, side));
  const g = ctx2d(out);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, 0, 0, out.width, out.height);
  return out;
}

/** Retouche douce : niveaux automatiques, un peu de contraste et de saturation. */
export function enhance(c, alphaOnly = false) {
  const g = ctx2d(c);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (alphaOnly && d[i + 3] < 128) continue;
    hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
    count++;
  }
  if (!count) return c;
  const pct = (p) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= count * p) return v;
    }
    return 255;
  };
  // Retouche douce qui garde la luminosité d'origine : un peu de contraste autour de la
  // luminosité moyenne, jamais d'éclaircissement global (un pull marine reste marine).
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  const mean = sum / count;
  const lo = pct(0.01), hi = pct(0.99);
  const gain = hi - lo < 200 ? 1.1 : 1.04;
  const sat = 1.06;
  for (let i = 0; i < d.length; i += 4) {
    if (alphaOnly && d[i + 3] === 0) continue;
    let r = (d[i] - mean) * gain + mean, gg = (d[i + 1] - mean) * gain + mean, b = (d[i + 2] - mean) * gain + mean;
    const y = 0.299 * r + 0.587 * gg + 0.114 * b;
    r = y + (r - y) * sat;
    gg = y + (gg - y) * sat;
    b = y + (b - y) * sat;
    d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    d[i + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg;
    d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * Retouche « studio » : bords nettoyés (plus de liseré du fond), bruit lissé dans les tons
 * foncés, relief du tissu et netteté renforcés. La couleur moyenne ne bouge pas.
 */
export function studio(c) {
  const W = c.width, H = c.height, n = W * H;
  const g = ctx2d(c);
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const A = new Uint8Array(n);
  let transparent = false;
  for (let p = 0; p < n; p++) {
    A[p] = d[p * 4 + 3];
    if (A[p] < 250) transparent = true;
  }
  // 1. Bords : la couleur des pixels semi-transparents est reprise de l'intérieur de la pièce
  if (transparent) {
    const src = new Uint8ClampedArray(d);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        if (A[p] === 0 || A[p] >= 250) continue;
        let r = 0, gg = 0, b = 0, k = 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const q = yy * W + xx;
            if (A[q] < 250) continue;
            r += src[q * 4]; gg += src[q * 4 + 1]; b += src[q * 4 + 2]; k++;
          }
        if (k) { d[p * 4] = r / k; d[p * 4 + 1] = gg / k; d[p * 4 + 2] = b / k; }
      }
  }
  // 2. Exposition : une pièce très sombre est éclaircie en gardant sa teinte (les trois
  //    canaux sont multipliés ensemble : un marine reste marine, juste plus lisible)
  {
    let sum = 0, k = 0;
    for (let p = 0; p < n; p++) if (A[p] >= 128) { sum += 0.299 * d[p * 4] + 0.587 * d[p * 4 + 1] + 0.114 * d[p * 4 + 2]; k++; }
    const mean = k ? sum / k : 128;
    if (mean > 140 && k) {
      // Pièce claire photographiée à l'ombre : on remonte les hautes lumières (un blanc reste blanc)
      const hist = new Uint32Array(256);
      for (let p = 0; p < n; p++) if (A[p] >= 128) hist[Math.min(255, Math.round(0.299 * d[p * 4] + 0.587 * d[p * 4 + 1] + 0.114 * d[p * 4 + 2]))]++;
      let acc = 0, p95 = 255;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= k * 0.95) { p95 = v; break; } }
      const gain = Math.min(1.25, 246 / Math.max(1, p95));
      if (gain > 1.01) for (let p = 0; p < n; p++) if (A[p]) { const i = p * 4; d[i] *= gain; d[i + 1] *= gain; d[i + 2] *= gain; }
    }
    if (mean > 4 && mean < 62) {
      const target = Math.min(64, mean * 1.6 + 6);
      const gamma = Math.log(target / 255) / Math.log(mean / 255);
      for (let p = 0; p < n; p++) {
        if (!A[p]) continue;
        const i = p * 4;
        const l = Math.max(1, 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        const ratio = Math.min(2.6, (Math.pow(l / 255, gamma) * 255) / l);
        d[i] *= ratio; d[i + 1] *= ratio; d[i + 2] *= ratio;
      }
    }
  }
  // 3. Luminance, lissage du bruit (filtre bilatéral léger, préserve les contours et la maille)
  const L = new Float32Array(n);
  for (let p = 0; p < n; p++) L[p] = 0.299 * d[p * 4] + 0.587 * d[p * 4 + 1] + 0.114 * d[p * 4 + 2];
  const den = new Float32Array(n);
  const R = W > 700 ? 2 : 1, sr2 = 2 * 9 * 9;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!A[p]) { den[p] = L[p]; continue; }
      let s = 0, ws = 0;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const q = yy * W + xx;
          if (A[q] < 128) continue;
          const dl = L[q] - L[p];
          const w = Math.exp(-(dl * dl) / sr2 - (dx * dx + dy * dy) / 4.5);
          s += L[q] * w; ws += w;
        }
      den[p] = ws ? s / ws : L[p];
    }
  // 4. Flou large (relief du tissu) et flou fin (netteté), pondérés par l'opacité
  const blur = (arr, r) => {
    const tmp = new Float32Array(n), out = new Float32Array(n), wt = new Float32Array(n), wt2 = new Float32Array(n);
    for (let y = 0; y < H; y++) {
      let s = 0, w = 0;
      for (let x = -r; x < W + r; x++) {
        const xa = x + r, xr = x - r - 1;
        if (xa >= 0 && xa < W) { const q = y * W + xa, a = A[q] / 255; s += arr[q] * a; w += a; }
        if (xr >= 0 && xr < W) { const q = y * W + xr, a = A[q] / 255; s -= arr[q] * a; w -= a; }
        if (x >= 0 && x < W) { tmp[y * W + x] = s; wt[y * W + x] = w; }
      }
    }
    for (let x = 0; x < W; x++) {
      let s = 0, w = 0;
      for (let y = -r; y < H + r; y++) {
        const ya = y + r, yr = y - r - 1;
        if (ya >= 0 && ya < H) { s += tmp[ya * W + x]; w += wt[ya * W + x]; }
        if (yr >= 0 && yr < H) { s -= tmp[yr * W + x]; w -= wt[yr * W + x]; }
        if (y >= 0 && y < H) { out[y * W + x] = s; wt2[y * W + x] = w; }
      }
    }
    for (let p = 0; p < n; p++) out[p] = wt2[p] > 1e-3 ? out[p] / wt2[p] : arr[p];
    return out;
  };
  const big = blur(den, Math.max(6, Math.round(W / 40)));
  const fine = blur(den, 1);
  const wide = blur(den, 3);
  // 5. Peluches : petits points clairs isolés sur un tissu foncé, fondus dans la maille
  for (let p = 0; p < n; p++) {
    if (A[p] < 250 || big[p] > 110) continue;
    if (den[p] - wide[p] > 16 && fine[p] - wide[p] > 6) { den[p] = wide[p]; fine[p] = wide[p]; }
  }
  for (let p = 0; p < n; p++) {
    if (!A[p]) continue;
    const clarity = Math.max(-14, Math.min(14, (den[p] - big[p]) * 0.22));
    const sharp = Math.max(-18, Math.min(18, (den[p] - fine[p]) * 0.7));
    const delta = den[p] - L[p] + clarity + sharp;
    const i = p * 4;
    d[i] = d[i] + delta; d[i + 1] = d[i + 1] + delta; d[i + 2] = d[i + 2] + delta;
  }
  // 6. Contour légèrement resserré pour un détourage net
  if (transparent) for (let p = 0; p < n; p++) if (A[p] && A[p] < 255) d[p * 4 + 3] = Math.max(0, Math.min(255, (A[p] - 30) * 1.15));
  g.putImageData(img, 0, 0);
  return c;
}

/** Ré-encode une image retouchée au même format (transparence gardée si besoin). */
export async function encodeLike(c, type) {
  return /png|webp/.test(type || '') ? encodeAlpha(c) : toBlob(c, 'image/jpeg', 0.9);
}

/** Embellit une image déjà enregistrée : renvoie { display, thumb }. */
export async function studioBlob(blob) {
  const bmp = await loadBitmap(blob);
  const c = drawScaled(bmp, 1024);
  bmp.close?.();
  studio(c);
  return { display: await encodeLike(c, blob.type), thumb: await encodeLike(drawScaled(c, 360), blob.type) };
}

/* ---------------- Couleurs dominantes ---------------- */

export function dominantColors(c, { alphaOnly = false, center = false } = {}) {
  const small = drawScaled(c, 120);
  const { data } = ctx2d(small).getImageData(0, 0, small.width, small.height);
  const pts = [];
  const rgbs = [];
  const w = small.width, h = small.height;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (center && (x < w * 0.22 || x > w * 0.78 || y < h * 0.18 || y > h * 0.82)) continue;
      const i = (y * w + x) * 4;
      if (alphaOnly && data[i + 3] < 200) continue;
      rgbs.push([data[i], data[i + 1], data[i + 2]]);
    }
  if (!rgbs.length) return [];
  const { L, A, B } = labArrays(new Uint8ClampedArray(rgbs.flatMap((p) => [p[0], p[1], p[2], 255])), rgbs.length);
  for (let i = 0; i < rgbs.length; i++) pts.push([L[i], A[i], B[i], i]);
  const cl = kmeans(pts.map((p) => [p[0], p[1], p[2]]), 4, 8);
  // couleur RVB moyenne de chaque groupe
  const groups = cl.map(() => ({ r: 0, g: 0, b: 0, n: 0 }));
  for (let i = 0; i < pts.length; i++) {
    let bi = 0, bd = Infinity;
    for (let j = 0; j < cl.length; j++) {
      const cc = cl[j].c;
      const dd = (pts[i][0] - cc[0]) ** 2 + (pts[i][1] - cc[1]) ** 2 + (pts[i][2] - cc[2]) ** 2;
      if (dd < bd) { bd = dd; bi = j; }
    }
    const gr = groups[bi];
    gr.r += rgbs[i][0]; gr.g += rgbs[i][1]; gr.b += rgbs[i][2]; gr.n++;
  }
  const total = pts.length;
  const byName = new Map();
  for (const gr of groups) {
    if (!gr.n) continue;
    const rgb = { r: gr.r / gr.n, g: gr.g / gr.n, b: gr.b / gr.n };
    let near = nearestColor(rgb);
    // Un marine très foncé photographié en intérieur ressemble à du noir : on regarde la teinte.
    if (near.name === 'Noir' && rgb.b - rgb.r >= 7 && rgb.b - rgb.g >= 3) near = { name: 'Marine', hex: '#1e2a45' };
    const prev = byName.get(near.name);
    if (prev) prev.share += gr.n / total;
    else byName.set(near.name, { name: near.name, hex: rgbToHex(rgb), share: gr.n / total });
  }
  return [...byName.values()].filter((x) => x.share >= 0.1).sort((a, b) => b.share - a.share).slice(0, 3);
}

/* ---------------- Chaîne complète ---------------- */

/**
 * Prépare une photo de vêtement.
 * mode : 'local' (fond uni, gratuit), 'ai' (modèle téléchargé), 'none'
 * Renvoie { original, display, thumb, cutout, method, colors }
 */
export async function processPhoto(file, { mode = 'local', onStep } = {}) {
  onStep?.('Lecture de la photo');
  const bmp = await loadBitmap(file);
  const base = drawScaled(bmp, 1600);
  bmp.close?.();
  const original = await toBlob(base, 'image/jpeg', 0.86);
  let cut = null;
  let method = 'none';
  if (hasTransparency(base)) {
    cut = base;
    method = 'native';
  } else if (mode === 'ai') {
    try {
      onStep?.('Détourage intelligent');
      const png = await removeBackgroundAI(original, (k, p) => onStep?.(k.startsWith('fetch') ? `Téléchargement du modèle ${Math.round(p * 100)} %` : 'Détourage intelligent'));
      cut = drawScaled(await loadBitmap(png), 1600);
      method = 'ai';
    } catch (e) {
      console.warn('Détourage IA indisponible', e);
    }
  }
  if (!cut && mode !== 'none') {
    onStep?.('Détourage');
    await new Promise((r) => setTimeout(r, 30));
    cut = removeBackgroundLocal(base);
    if (cut) method = 'local';
  }
  onStep?.('Retouche');
  let display, thumb, colors;
  if (cut) {
    const framed = studio(enhance(frameCutout(cut, 1024), true));
    display = await encodeAlpha(framed);
    thumb = await encodeAlpha(drawScaled(framed, 360));
    colors = dominantColors(framed, { alphaOnly: true });
  } else {
    const sq = studio(enhance(squareCrop(base, 1024), false));
    display = await toBlob(sq, 'image/jpeg', 0.88);
    thumb = await toBlob(drawScaled(sq, 360), 'image/jpeg', 0.84);
    colors = dominantColors(sq, { center: true });
  }
  return { original, display, thumb, cutout: !!cut, method, colors };
}

/** Fait pivoter une image d'un quart de tour par pas (1 = sens horaire, -1 = antihoraire). Garde la transparence. */
export async function rotateBlob(blob, turns = 1) {
  const q = ((turns % 4) + 4) % 4;
  if (!blob || !q) return blob;
  const bmp = await loadBitmap(blob);
  const w = bmp.width || bmp.naturalWidth;
  const h = bmp.height || bmp.naturalHeight;
  const c = q % 2 ? makeCanvas(h, w) : makeCanvas(w, h);
  const g = ctx2d(c);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((q * Math.PI) / 2);
  g.drawImage(bmp, -w / 2, -h / 2, w, h);
  bmp.close?.();
  return /png|webp/.test(blob.type) ? encodeAlpha(c) : toBlob(c, 'image/jpeg', 0.9);
}

/** Photo d'étiquette : on garde de la définition pour lire le texte. */
export async function processLabel(file) {
  const bmp = await loadBitmap(file);
  const c = drawScaled(bmp, 1500);
  bmp.close?.();
  return toBlob(c, 'image/jpeg', 0.9);
}

/** Image prête pour Claude : JPEG ≤ max px, transparence remplacée par un gris clair. */
export async function toAIImage(blob, max = 1024) {
  const bmp = await loadBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = makeCanvas(bmp.width * k, bmp.height * k);
  const g = ctx2d(c);
  g.fillStyle = '#f1f1f1';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const jpeg = await toBlob(c, 'image/jpeg', 0.85);
  const data = await blobToBase64(jpeg);
  return { mediaType: 'image/jpeg', data };
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
