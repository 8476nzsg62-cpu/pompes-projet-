// La chute du tissu : une vraie simulation, en quelques dixièmes de seconde, sur le téléphone.
// Une jambe, une manche ou le bas d'un haut devient un filet de points reliés par des fils : il pèse, il se pose sur ce qu'il
// touche (le corps, la couche du dessous, la chaussure, le sol) et le tissu en trop fait des plis. Le vêtement suit ensuite son filet.
// Module pur (sans DOM), testé par tests/run.mjs. Sert à core/dressup.js.
import { clamp } from './closet.js';

/** Le tombé de chaque étoffe : sa raideur (elle plie peu, à grands plis) ; les autres sont entre les deux. */
const STIFF = { cuir: 0.5, denim: 0.36, laine: 0.34, molleton: 0.26, serge: 0.2, maille: 0.2, cotes: 0.22, oxford: 0.16, nylon: 0.2, pique: 0.12, popeline: 0.1, jersey: 0.09 };
export const stiffness = (kind) => STIFF[kind] ?? 0.2;

/**
 * Le filet d'une partie du vêtement : n points autour × r rangs, chacun à la place moyenne du tissu qui l'entoure.
 * uv : pour chaque point du modèle, [colonne, rang] (NaN : il n'en fait pas partie) ; ring : le tour se referme.
 * use : les points qui comptent ; mesh : { idx, nf }, ses faces. on : 1 là où il y a vraiment du tissu.
 */
export function net(uv, pos, n, r, ring, use = null, mesh = null) {
  const P = new Float32Array(n * r * 3), w = new Float32Array(n * r), on = new Uint8Array(n * r);
  const put = (u, v, X, Y, Z) => {
    if (v < -0.5 || v > r - 0.5) return;
    const a = Math.floor(u), b = Math.floor(v);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const row = b + y; let col = a + x;
      if (row < 0 || row >= r) continue;
      if (ring) col = ((col % n) + n) % n; else if (col < 0 || col >= n) continue;
      const g = (1 - Math.abs(u - a - x)) * (1 - Math.abs(v - row)), k = row * n + col;
      if (g <= 0) continue;
      w[k] += g; P[k * 3] += X * g; P[k * 3 + 1] += Y * g; P[k * 3 + 2] += Z * g;
    }
  };
  const here = (i) => uv[i * 2] === uv[i * 2] && (!use || use[i]);
  for (let i = 0; i < uv.length / 2; i++) if (here(i)) put(uv[i * 2], uv[i * 2 + 1], pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  // une grande face (le flanc d'une jambe) compte aussi par son milieu : le filet n'a pas de trou
  if (mesh) for (let f = 0; f < mesh.nf * 3; f += 3) {
    const t = [mesh.idx[f], mesh.idx[f + 1], mesh.idx[f + 2]];
    if (!here(t[0]) || !here(t[1]) || !here(t[2])) continue;
    const u = t.map((i) => uv[i * 2]), v = t.map((i) => uv[i * 2 + 1]);
    if (ring) for (const k of [1, 2]) u[k] -= Math.round((u[k] - u[0]) / n) * n;
    const big = Math.max(Math.max(...u) - Math.min(...u), Math.max(...v) - Math.min(...v));
    if (big < 0.8 || big > 14) continue;
    const q = Math.min(12, Math.ceil(big * 1.5));
    for (let a = 0; a <= q; a++) for (let b = 0; b <= q - a; b++) { const c = q - a - b; if (a === q || b === q || c === q) continue; const m = (x, y, z) => (x * a + y * b + z * c) / q; put(m(...u), m(...v), ...[0, 1, 2].map((e) => m(pos[t[0] * 3 + e], pos[t[1] * 3 + e], pos[t[2] * 3 + e]))); }
  }
  let empty = 0;
  for (let k = 0; k < n * r; k++) { if (w[k] > 0.15) { on[k] = 1; for (let c = 0; c < 3; c++) P[k * 3 + c] /= w[k]; } else empty++; }
  // un point sans tissu prend la place de ses voisins : il ne compte pas dans le calcul, mais le bord se lit sans à-coup
  const full = Uint8Array.from(on);
  for (let t = 0; empty && t < n + r; t++) {
    const add = [];
    for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (full[k]) continue;
      let m = 0; const s = [0, 0, 0];
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const row = j + y; let col = i + x;
        if (ring) col = (col + n) % n;
        if (row < 0 || row >= r || col < 0 || col >= n || !full[row * n + col]) continue;
        m++; for (let c = 0; c < 3; c++) s[c] += P[(row * n + col) * 3 + c];
      }
      if (m) add.push([k, s.map((v) => v / m)]);
    }
    if (!add.length) break;
    for (const [k, p] of add) { full[k] = 1; P.set(p, k * 3); empty--; }
  }
  return { P, on };
}

/**
 * Laisse tomber un filet. P : sa position de départ (modifiée sur place) ; rest : le même filet, à plat, qui donne la longueur des fils ;
 * hold : 1 tenu (épaule, taille, emmanchure), 0 libre, entre les deux retenu ; push(p, i) : sort un point de ce qu'il traverse, renvoie 1 s'il touche ;
 * stiff : raideur de l'étoffe ; steps : durée.
 */
export function fall({ P, rest, on, n, r, ring, hold, push, stiff = 0.2, steps = 150, weight = 0.00026 }) {
  const P0 = P.slice(), Q = P.slice(), N = n * r, A = [], B = [], L = [], K = [];
  const d = (X, a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  const col = (i) => (ring ? (i + n) % n : i);
  const tie = (a, b, k, slack = 1) => { if (on[a] && on[b] && (hold[a] < 1 || hold[b] < 1)) { A.push(a); B.push(b); L.push(d(rest, a, b) * slack); K.push(k); } };
  for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, next = ring || i < n - 1, next2 = ring || i < n - 2;
    if (j < r - 1) tie(k, k + n, 1);
    if (next) tie(k, j * n + col(i + 1), 0.9);
    if (next && j < r - 1) { tie(k, (j + 1) * n + col(i + 1), 0.3); tie(j * n + col(i + 1), k + n, 0.3); }
    if (j < r - 2) tie(k, k + 2 * n, j > r - 6 ? -Math.max(0.45, stiff) : -stiff); // un fil négatif ne fait que repousser : il déplie
    if (j > r - 8 && j < r - 3) tie(k, k + 3 * n, -0.4); // l'ourlet ne se retourne pas
    if (next2) tie(k, j * n + col(i + 2), -(j > r - 4 ? Math.max(0.5, stiff) : stiff * 0.7)); // l'ourlet, cousu double, plie moins
  }
  // le tissu ne s'étire pas : chaque point reste à portée de celui qui le tient, plus haut dans sa colonne
  const top = new Int32Array(N).fill(-1), far = new Float32Array(N);
  for (let i = 0; i < n; i++) for (let j = 1, t = hold[i] >= 1 ? i : -1, l = 0; j < r; j++) {
    const k = j * n + i;
    if (!on[k] || !on[k - n]) { t = -1; }
    if (hold[k] >= 1) { t = k; l = 0; } else if (t >= 0) { l += d(rest, k, k - n); top[k] = t; far[k] = l * 1.004; }
  }
  const drop = new Float32Array(N); for (let k = n; k < N; k++) drop[k] = Math.max(0, rest[(k - n) * 3 + 2] - rest[k * 3 + 2]) * 0.22;
  const m = A.length, a = Int32Array.from(A), b = Int32Array.from(B), l = Float32Array.from(L), s = Float32Array.from(K), p = [0, 0, 0];
  for (let t = 0; t < steps; t++) {
    const damp = t < steps * 0.7 ? 0.965 : 0.9;
    for (let k = 0; k < N; k++) {
      if (hold[k] >= 1 || !on[k]) continue;
      const o = k * 3, h = hold[k];
      for (let c = 0; c < 3; c++) { const x = P[o + c], v = (x - Q[o + c]) * damp; Q[o + c] = x; P[o + c] = x + v + (h ? (P0[o + c] - x) * h * 0.5 : 0); }
      P[o + 2] -= weight;
    }
    for (let pass = 0; pass < 2; pass++) for (let e = 0; e < m; e++) {
      const f = pass ? m - 1 - e : e, i = a[f] * 3, j = b[f] * 3, soft = s[f] < 0;
      if (soft && pass) continue;
      const x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], q = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      if (soft && q >= l[f]) continue;
      const wi = hold[a[f]] >= 1 ? 0 : 1, wj = hold[b[f]] >= 1 ? 0 : 1, g = ((q - l[f]) / q / (wi + wj)) * (soft ? -s[f] : s[f]);
      if (wi) { P[i] += x * g; P[i + 1] += y * g; P[i + 2] += z * g; }
      if (wj) { P[j] -= x * g; P[j + 1] -= y * g; P[j + 2] -= z * g; }
    }
    for (let k = 0; k < N; k++) {
      if (hold[k] >= 1 || !on[k]) continue;
      const o = k * 3;
      if (top[k] >= 0) { const u = top[k] * 3, x = P[o] - P[u], y = P[o + 1] - P[u + 1], z = P[o + 2] - P[u + 2], q = Math.sqrt(x * x + y * y + z * z); if (q > far[k]) { const g = far[k] / q; P[o] = P[u] + x * g; P[o + 1] = P[u + 1] + y * g; P[o + 2] = P[u + 2] + z * g; } }
      if (k >= n && on[k - n] && P[o + 2] > P[o - 3 * n + 2] - drop[k]) { const e = (P[o + 2] - P[o - 3 * n + 2] + drop[k]) * 0.5; P[o + 2] -= e; if (hold[k - n] < 1) P[o - 3 * n + 2] += e; } // un pli ne repasse pas au-dessus de lui-même
      p[0] = P[o]; p[1] = P[o + 1]; p[2] = P[o + 2];
      if (push(p, k)) { for (let c = 0; c < 3; c++) { P[o + c] = p[c]; Q[o + c] += (p[c] - Q[o + c]) * 0.6; } } // il touche : il freine
    }
  }
  return P;
}

/** Le déplacement du filet (A → B), lu en douceur à n'importe quelle place : (colonne, rang) → [x, y, z]. */
export function pull(A, B, n, r, ring) {
  const D = new Float32Array(A.length), w = (t) => { const s = 1 - t; return [(s * s * s) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * s * s * s - 6 * s * s + 4) / 6, (t * t * t) / 6]; };
  for (let i = 0; i < D.length; i++) D[i] = B[i] - A[i];
  return (u, v, out) => {
    const x = Math.floor(u), y = Math.floor(v), a = w(u - x), b = w(v - y);
    out[0] = out[1] = out[2] = 0;
    for (let j = 0; j < 4; j++) {
      const row = clamp(y + j - 1, 0, r - 1) * n;
      for (let i = 0; i < 4; i++) {
        let c = x + i - 1; c = ring ? ((c % n) + n) % n : clamp(c, 0, n - 1);
        const k = (row + c) * 3, g = a[i] * b[j];
        out[0] += D[k] * g; out[1] += D[k + 1] * g; out[2] += D[k + 2] * g;
      }
    }
    return out;
  };
}

/* ---------- La maille du modèle ---------- */

const FIELDS = [['pos', 3], ['mor', 2], ['uv', 2], ['us', 2], ['nor', 4], ['wei', 4], ['tag', 4]];
/** Ajoute des points à un modèle : chacun sur une arête existante, [a, b, part] ; la nappe et le membre restent ceux de a. */
function grow(m, add, idx) {
  const nv = m.nv + add.length, out = { ...m, nv, nf: idx.length / 3, idx: new Uint16Array(idx) };
  for (const [name, n] of FIELDS) {
    const src = m[name], dst = new src.constructor(nv * n);
    dst.set(src);
    for (let i = 0, k = m.nv * n; i < add.length; i++) { const [a, b, t] = add[i]; for (let c = 0; c < n; c++, k++) { const x = src[a * n + c], y = src[b * n + c]; dst[k] = name === 'tag' && c === 0 ? x : name === 'tag' && c === 3 ? limb(x, y, t) : Math.round(x + (y - x) * t); } }
    out[name] = dst;
  }
  return out;
}
/** Un point entre deux tient au même membre qu'eux, à mi-chemin ; entre le corps et un membre, il reste au plus proche. */
const limb = (a, b, t) => (a && b && a > 127.5 === b > 127.5 ? Math.round(a + (b - a) * t) : t < 0.5 ? a : b);

/** Le dessous d'une manche courte n'est sur aucune photo : ses deux bords restent libres. On les coud l'un à l'autre, sur toute la longueur. */
function sew(m) {
  const k = m.E / 32767, X = (i) => [m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k], count = new Map(), idx = [], add = [];
  const key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let f = 0; f < m.nf * 3; f += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { const e = key(m.idx[f + x], m.idx[f + y]); count.set(e, (count.get(e) || 0) + 1); }
  let sign = 0; // le sens dans lequel tournent les faces
  for (let f = 0; f < m.nf * 3; f += 3 * 97) { const [a, b, c] = [0, 1, 2].map((e) => X(m.idx[f + e])), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), i = m.idx[f] * 4; if (m.tag[i] < 2) sign += Math.sign((u[1] * w[2] - u[2] * w[1]) * m.nor[i] + (u[2] * w[0] - u[0] * w[2]) * m.nor[i + 1] + (u[0] * w[1] - u[1] * w[0]) * m.nor[i + 2]); }
  for (const s of [0, 1]) {
    const [p, , q] = m.membres[s], n = Math.hypot(...q.map((v, i) => v - p[i])), d = q.map((v, i) => (v - p[i]) / n), T = (v) => v.reduce((t, c, i) => t + (c - p[i]) * d[i], 0), rim = [new Set(), new Set()];
    const inner = new Map(), bin = (t) => Math.round(t / 0.01); // le côté du buste : le x le plus proche du corps, tranche par tranche
    for (let i = 0; i < m.nv; i++) { const l = m.tag[i * 4 + 3]; if (m.tag[i * 4] < 2 && l && (l > 127.5 ? 1 : 0) === s) { const x = X(i), b = bin(T(x)); for (const e of [b - 1, b, b + 1]) inner.set(e, Math.min(inner.get(e) ?? 9, Math.abs(x[0]))); } }
    const beside = (x) => Math.abs(x[0]) < inner.get(bin(T(x))) + 0.014;
    for (const [e, c] of count) {
      if (c !== 1) continue;
      const i = Math.floor(e / 65536), j = e % 65536, t = m.tag[i * 4], l = m.tag[i * 4 + 3];
      if (t > 1 || t !== m.tag[j * 4] || !l || !m.tag[j * 4 + 3] || (l > 127.5 ? 1 : 0) !== s) continue;
      const a = X(i), b = X(j), L = Math.hypot(...b.map((v, x) => v - a[x]));
      if (Math.abs(T(b) - T(a)) > L * 0.5 && beside(a) && beside(b)) { rim[t].add(i); rim[t].add(j); } // le long de la manche : un côté à coudre ; en travers : l'ourlet
    }
    const [A, B] = rim.map((r) => [...r].map((i) => [T(X(i)), i]).sort((a, b) => a[0] - b[0]));
    if (A.length < 5 || B.length < 5) continue;
    const face = (a, b, c) => { const [x, y, z] = [a, b, c].map((i) => X(i < m.nv ? i : add[i - m.nv][0])), u = y.map((v, i) => v - x[i]), w = z.map((v, i) => v - x[i]), g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], t = T(x), o = x.map((v, i) => (v + y[i] + z[i]) / 3 - p[i] - d[i] * t); if ((g[0] * o[0] + g[1] * o[1] + g[2] * o[2]) * sign > 0) idx.push(a, b, c); else idx.push(a, c, b); };
    // la bande cousue prend la matière du devant, en miroir : chaque point du dos y trouve celle qui est à la même distance du bord
    const near = []; for (let i = 0; i < m.nv; i++) { const l = m.tag[i * 4 + 3]; if (!m.tag[i * 4] && l && (l > 127.5 ? 1 : 0) === s) { const x = X(i); near.push([T(x), i, x]); } }
    for (const b of B) {
      const x = X(b[1]), a = A.reduce((c, e) => (Math.abs(e[0] - b[0]) < Math.abs(c[0] - b[0]) ? e : c)), o = X(a[1]), gap = Math.hypot(...x.map((v, i) => v - o[i]));
      let best = 9, from = a[1];
      for (const [t, i, y] of near) { const e = Math.abs(t - b[0]) * 2; if (e >= best) continue; const q = e + Math.abs(Math.hypot(y[0] - o[0], y[1] - o[1], y[2] - o[2]) - gap); if (q < best) { best = q; from = i; } }
      add.push([b[1], b[1], 0, from]); b[1] = m.nv + add.length - 1; b[2] = x;
    }
    for (let i = 0, j = 0; i < A.length - 1 || j < B.length - 1;) if (j >= B.length - 1 || (i < A.length - 1 && A[i + 1][0] <= B[j + 1][0])) { face(A[i][1], A[i + 1][1], B[j][1]); i++; } else { face(A[i][1], B[j][1], B[j + 1][1]); j++; }
  }
  if (!idx.length) return m;
  const out = grow(m, add, [...m.idx, ...idx]);
  add.forEach(([, , , from], i) => { for (const [name, n] of [['uv', 2], ['us', 2]]) for (let c = 0; c < n; c++) out[name][(m.nv + i) * n + c] = m[name][from * n + c]; out.tag[(m.nv + i) * 4] = 0; });
  return out;
}

const FINE = new WeakMap();
/** Coupe en deux les arêtes trop longues (le flanc d'une jambe, d'une manche) : sans cela, le tissu ne pourrait pas y faire de pli. */
export function refine(m, max = 0.013) {
  let out = FINE.get(m);
  if (out) return out;
  out = m.court && m.membres ? sew(m) : m;
  for (let round = 0; round < 3; round++) {
    const k = out.E / 32767, P = out.pos, mid = new Map(), add = [], idx = [], wide = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) * k > max;
    const cut = (a, b) => { const key = a < b ? a * 65536 + b : b * 65536 + a; let i = mid.get(key); if (i == null) { mid.set(key, (i = out.nv + add.length)); add.push(a < b ? [a, b, 0.5] : [b, a, 0.5]); } return i; };
    for (let f = 0; f < out.nf * 3; f += 3) {
      const [a, b, c] = [out.idx[f], out.idx[f + 1], out.idx[f + 2]], t = out.tag;
      if (t[a * 4] > 1 || t[b * 4] > 1 || t[c * 4] > 1) { idx.push(a, b, c); continue; }
      const x = wide(a, b) ? cut(a, b) : -1, y = wide(b, c) ? cut(b, c) : -1, z = wide(c, a) ? cut(c, a) : -1, n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) idx.push(a, b, c);
      else if (n === 3) idx.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (n === 1) { if (x >= 0) idx.push(a, x, c, x, b, c); else if (y >= 0) idx.push(b, y, a, y, c, a); else idx.push(c, z, b, z, a, b); } else if (x < 0) idx.push(c, z, y, z, a, b, z, b, y);
      else if (y < 0) idx.push(a, x, z, x, b, c, x, c, z); else idx.push(b, y, x, y, c, a, y, a, x);
    }
    if (!add.length || out.nv + add.length > 60000) break;
    out = grow(out, add, idx);
  }
  FINE.set(m, out); FINE.set(out, out);
  return out;
}

/* ---------- La fente de devant ---------- */

const CUT = new WeakMap();
/**
 * Coupe le devant d'un modèle le long de sa fermeture (x = 0), au-dessus de la hauteur from (mètres, repère du modèle).
 * m : le modèle fendu ; wide : le même, prêt à s'ouvrir ; side : pour chaque point, le pan auquel il tient (−1 gauche, 1 droite). Le tissu n'est pas changé : il peut seulement s'ouvrir.
 */
export function slit(m, from) {
  const had = CUT.get(m);
  if (had && had.from === from) return had;
  const k = m.E / 32767, X = (i) => m.pos[i * 3], add = [], side = [], idx = [], made = new Map();
  const front = (i) => m.tag[i * 4] === 0 && !m.tag[i * 4 + 3];
  const mix = (a, b, s) => { // un point neuf sur la fermeture, un pour chaque pan
    const key = `${Math.min(a, b)},${Math.max(a, b)},${s}`;
    if (!made.has(key)) { const t = X(a) / (X(a) - X(b)); made.set(key, m.nv + add.length); add.push([a, b, t]); side.push(s); }
    return made.get(key);
  };
  for (let f = 0; f < m.nf * 3; f += 3) {
    const t = [m.idx[f], m.idx[f + 1], m.idx[f + 2]], s = t.map((i) => (X(i) < 0 ? -1 : 1));
    if (s[0] === s[1] && s[1] === s[2] || !t.every(front) || Math.max(...t.map((i) => m.pos[i * 3 + 2] * k)) < from) { idx.push(...t); continue; }
    const o = s[0] === s[1] ? 2 : s[1] === s[2] ? 0 : 1, a = t[o], b = t[(o + 1) % 3], c = t[(o + 2) % 3], g = s[o]; // a est seul de son côté
    const p = mix(a, b, g), q = mix(a, c, g), P = mix(a, b, -g), Q = mix(a, c, -g);
    idx.push(a, p, q, P, b, c, P, c, Q);
  }
  const out = grow(m, add, idx), nv = out.nv;
  for (let i = m.nv; i < nv; i++) out.pos[i * 3] = 0;
  const all = new Int8Array(nv);
  for (let i = 0; i < nv; i++) all[i] = i >= m.nv ? side[i - m.nv] : X(i) < 0 ? -1 : 1;
  // ouverte, la fine bande entre la fente et un col déjà entrouvert ne tient plus à rien : elle s'efface
  const C = 0.008, reach = new Map(), bin = (i) => `${all[i]},${Math.floor((out.pos[i * 3 + 2] * k) / C)}`, tag = out.tag.slice(), face = (i) => !m.plein && out.tag[i * 4] === 0 && !out.tag[i * 4 + 3];
  let top = -9; for (let i = 0; i < nv; i++) if (face(i) && out.tag[i * 4 + 2] > 125 && Math.abs(out.pos[i * 3] * k) < 0.03) top = Math.max(top, out.pos[i * 3 + 2] * k);
  const split = (i) => face(i) && out.tag[i * 4 + 2] < 126 && Math.abs(out.pos[i * 3] * k) < 0.05 && out.pos[i * 3 + 2] * k < top - 0.016; // un col montant, lui, tient jusqu'en haut
  let vee = false; for (let i = 0; i < nv && !vee; i++) vee = split(i);
  if (vee) for (let i = 0; i < nv; i++) if (face(i) && out.tag[i * 4 + 2] < 126) reach.set(bin(i), Math.max(reach.get(bin(i)) || 0, Math.abs(out.pos[i * 3] * k)));
  for (let i = 0; i < nv; i++) if (face(i) && Math.abs(out.pos[i * 3] * k) < Math.min(0.05, reach.get(bin(i)) || 0)) tag[i * 4 + 2] = Math.min(tag[i * 4 + 2], 90);
  const r = { m: out, wide: { ...out, tag }, side: all, from };
  CUT.set(m, r);
  return r;
}
