// Le col d'une chemise ou d'un polo sous un pull : il dépasse de l'encolure, ou il se rabat par-dessus.
// Le rabat est découpé dans la vraie pièce (son tissu, ses boutons, ses surpiqûres), puis plié sur l'encolure du pull et posé dessus.
// Module pur (sans DOM), testé par tests/run.mjs. Il est appelé par core/dressup.js.
import { clamp, lerp, smooth } from './closet.js';

const S = 32767, TAU = Math.PI * 2, A = 72, F = 66, T0 = -0.12, CELL = 0.004, K = Math.SQRT1_2;
const step = (a, b, x) => smooth(clamp((x - a) / (b - a || 1e-9)));

/** Cette pièce a-t-elle un col à rabat ? */
export function collared(item) {
  const t = `${item?.type || ''} ${item?.name || ''}`.toLowerCase();
  return item?.category === 'top' && /chemise|polo\b|flanelle|oxford/.test(t) && !/sous-chemise|col (mao|officier|roul)|t-shirt|tee-shirt/.test(t);
}

// Le contour du rabat, vu de face et de dos : (x, hauteur sous le point le plus haut), en mètres. Les deux pointes ne sont pas jumelles : sur un vrai col non plus.
const CUTS = {
  chemise: {
    front: [[[0.044, -0.1055], [0.0915, -0.1345], [0.0965, -0.089], [0.1015, -0.051], [0.1035, 0.05], [0.0, 0.05], [0.02, -0.07]], [[-0.03, -0.104], [-0.0815, -0.1265], [-0.09, -0.092], [-0.1, -0.051], [-0.1035, 0.05], [0.0, 0.05], [-0.01, -0.07]]],
    back: [[[0.1035, 0.05], [0.1015, -0.051], [0.085, -0.0475], [0.05, -0.0455], [0, -0.0455], [-0.05, -0.0455], [-0.085, -0.0475], [-0.1, -0.051], [-0.1035, 0.05]]],
  },
  polo: {
    front: [[[0.03, -0.1215], [0.1025, -0.139], [0.129, -0.074], [0.1345, -0.043], [0.1365, 0.05], [0.0, 0.05], [0.015, -0.09]], [[-0.019, -0.118], [-0.0875, -0.1385], [-0.129, -0.074], [-0.1345, -0.043], [-0.1365, 0.05], [0.0, 0.05], [-0.01, -0.09]]],
    back: [[[0.1365, 0.05], [0.1345, -0.045], [0.107, -0.06], [0.06, -0.07], [0, -0.075], [-0.06, -0.0735], [-0.107, -0.062], [-0.1345, -0.045], [-0.1365, 0.05]]],
  },
};
/** Distance au bord d'un contour : positive dedans, négative dehors. */
function inside(poly, x, y) {
  let d = 9, on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], u = bx - ax, v = by - ay, t = clamp(((x - ax) * u + (y - ay) * v) / (u * u + v * v));
    d = Math.min(d, Math.hypot(x - ax - u * t, y - ay - v * t));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on ? d : -d;
}

// Autour du cou, tout se lit en diagonale : t descend en s'écartant (le long de l'épaule comme de la poitrine), n sort du corps.
const slant = (x, y, z, yc, foot) => { const v = y - yc(z), r = Math.hypot(x, v), h = z - foot; return [Math.atan2(v, x), (r - h) * K, (r + h) * K]; };
const upright = (a, t, n, yc, foot, out) => { const r = (n + t) * K, z = foot + (n - t) * K; out[0] = r * Math.cos(a); out[1] = yc(z) + r * Math.sin(a); out[2] = z; return out; };
/** Une surface autour du cou : (direction, t) → n. C'est le tissu le plus à l'extérieur qui compte. */
function dome(yc, foot, ...layers) {
  const G = new Float32Array(A * F).fill(-9), lay = (x, y, z) => {
    const [a, t, n] = slant(x, y, z, yc, foot), f = Math.floor((t - T0) / CELL);
    if (f < 0 || f >= F) return;
    const g = (Math.floor((a / TAU + 1) * A) % A) * F + f; G[g] = Math.max(G[g], n);
  };
  for (const [m, P] of layers) for (let f = 0; f < m.nf * 3; f += 3) {
    const a = m.idx[f], b = m.idx[f + 1], c = m.idx[f + 2];
    if (P[a * 3 + 2] < foot - 0.16 || [a, b, c].some((i) => m.tag[i * 4] > 1 || m.tag[i * 4 + 2] < 126)) continue;
    const at = (u, v, w) => lay(P[a * 3] * u + P[b * 3] * v + P[c * 3] * w, P[a * 3 + 1] * u + P[b * 3 + 1] * v + P[c * 3 + 1] * w, P[a * 3 + 2] * u + P[b * 3 + 2] * v + P[c * 3 + 2] * w);
    at(1, 0, 0); at(0, 1, 0); at(0, 0, 1); at(1 / 3, 1 / 3, 1 / 3); at(0.5, 0.5, 0); at(0, 0.5, 0.5); at(0.5, 0, 0.5);
  }
  for (let a = 0; a < A; a++) { // entre deux mesures, on relie ; au-delà du bord de l'encolure, rien ne dépasse
    let last = -1;
    for (let f = 0; f < F; f++) if (G[a * F + f] > -8) { if (last < 0) for (let k = 0; k < f; k++) G[a * F + k] = G[a * F + f] - (f - k) * CELL; else for (let k = last + 1; k < f; k++) G[a * F + k] = lerp(G[a * F + last], G[a * F + f], (k - last) / (f - last)); last = f; }
    if (last >= 0) for (let f = last + 1; f < F; f++) G[a * F + f] = G[a * F + last];
  }
  const raw = G.slice();
  for (let n = 0; n < 3; n++) { const c = G.slice(); for (let a = 0; a < A; a++) for (let f = 0; f < F; f++) { const p = c[((a + A - 1) % A) * F + f], q = c[((a + 1) % A) * F + f], u = c[a * F + Math.max(0, f - 1)], v = c[a * F + Math.min(F - 1, f + 1)], o = c[a * F + f]; if (o > -8 && p > -8 && q > -8) G[a * F + f] = Math.max(raw[a * F + f] + (n ? 0 : 0.0005), (2 * o + p + q + u + v) / 6); } }
  return (a, t) => { const u = (a / TAU + 1) * A - 0.5, i = Math.floor(u), k = u - i, s = clamp((t - T0) / CELL - 0.5, 0, F - 1.001), j = Math.floor(s), w = s - j, p = (i % A) * F + j, q = ((i + 1) % A) * F + j; return lerp(lerp(G[p], G[p + 1], w), lerp(G[q], G[q + 1], w), k); };
}
const round = (list, a) => { const u = (a / TAU + 1) * A - 0.5, i = Math.floor(u); return lerp(list[i % A], list[(i + 1) % A], u - i); };
const calm = (list, n) => { let c = list; for (let k = 0; k < n; k++) c = c.map((v, a) => (c[(a + A - 1) % A] + 2 * v + c[(a + 1) % A]) / 4); return c; };

/** Le bord d'une encolure, direction par direction : sa hauteur et son rayon, en courbes douces. */
export function neckline(m, P, yc, n = 4) {
  let Z = Array(A).fill(-9), R = Array(A).fill(0);
  for (let f = 0; f < m.nf * 3; f += 3) for (let e = 0; e < 3; e++) {
    const i = m.idx[f + e], j = m.idx[f + ((e + 1) % 3)], a = m.tag[i * 4 + 2] - 128, b = m.tag[j * 4 + 2] - 128;
    if (a >= 0 === b >= 0 || m.tag[i * 4] > 1 || m.tag[j * 4] > 1) continue;
    const t = a / (a - b), [x, y, z] = [0, 1, 2].map((c) => lerp(P[i * 3 + c], P[j * 3 + c], t)), v = y - yc(z), k = Math.floor((Math.atan2(v, x) / TAU + 1) * A) % A;
    if (z > Z[k]) { Z[k] = z; R[k] = Math.hypot(x, v); }
  }
  if (!Z.some((z) => z > -8)) return null;
  for (let k = 0; k < A; k++) { const was = Z.slice(), r = R.slice(); let holes = 0; for (let a = 0; a < A; a++) if (was[a] < -8) { const p = (a + A - 1) % A, q = (a + 1) % A, l = [p, q].filter((i) => was[i] > -8); if (l.length) { Z[a] = l.reduce((s, i) => s + was[i], 0) / l.length; R[a] = l.reduce((s, i) => s + r[i], 0) / l.length; } else holes++; } if (!holes) break; }
  Z = calm(Z, n); R = calm(R, n);
  return { z: (a) => round(Z, a), r: (a) => round(R, a) };
}

/** Remonte le col d'une chemise pour qu'il dépasse du pull : own et cover, les deux encolures ; show, ce qui dépasse (m). Plus bas, sous le pull, le tissu s'étire sans se voir. */
export function raise(m, P, yc, own, cover, show) {
  const up = calm(Array.from({ length: A }, (_, a) => { const t = ((a + 0.5) / A) * TAU; return clamp(cover.z(t) + show(t) - own.z(t), -0.02, 0.05); }), 3);
  for (let i = 0; i < m.nv; i++) {
    if (m.tag[i * 4 + 3]) continue;
    const z = P[i * 3 + 2], a = Math.atan2(P[i * 3 + 1] - yc(z), P[i * 3]), w = 1 - step(0.035, 0.13, own.z(a) - z);
    if (w) P[i * 3 + 2] += round(up, a) * w;
  }
}

/** Le rabat est coupé dans une étoffe : il ne s'étire pas. Il part du pli, tombe et se pose, à sa vraie longueur. */
function settle(m, rest, P, D, hold) {
  const pairs = new Map(), near = new Map(), add = (p, q, soft) => { const k = p < q ? p * 65536 + q : q * 65536 + p; if (!pairs.has(k)) pairs.set(k, [p, q, Math.hypot(rest[p * 3] - rest[q * 3], rest[p * 3 + 1] - rest[q * 3 + 1], rest[p * 3 + 2] - rest[q * 3 + 2]), soft]); };
  const free = (i) => step(0.002, 0.009, D[i]);
  for (let f = 0; f < m.nf * 3; f += 3) for (let e = 0; e < 3; e++) {
    const p = m.idx[f + e], q = m.idx[f + ((e + 1) % 3)], r = m.idx[f + ((e + 2) % 3)], k = p < q ? p * 65536 + q : q * 65536 + p;
    add(p, q, 1); if (near.has(k)) add(near.get(k), r, 0.35); else near.set(k, r);
  }
  const list = [...pairs.values()], W = Float32Array.from({ length: m.nv }, (_, i) => free(i)), out = [0, 0, 0];
  // plié plus serré que porté seul, le pli est plus court : près de lui, le tissu a déjà cette largeur-là
  for (const l of list) { const [p, q, d] = l, now = Math.hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2]); l[2] = lerp(now, d, step(0, 0.03, (D[p] + D[q]) / 2)); }
  for (let n = 0; n < 90; n++) {
    if (n < 70) for (let i = 0; i < m.nv; i++) P[i * 3 + 2] -= 0.00035 * W[i];
    for (const [p, q, d, soft] of list) {
      const x = P[q * 3] - P[p * 3], y = P[q * 3 + 1] - P[p * 3 + 1], z = P[q * 3 + 2] - P[p * 3 + 2], l = Math.hypot(x, y, z) || 1e-9, w = W[p] + W[q];
      if (!w) continue;
      const g = ((l - d) / l / w) * soft * 0.8; P[p * 3] += x * g * W[p]; P[p * 3 + 1] += y * g * W[p]; P[p * 3 + 2] += z * g * W[p]; P[q * 3] -= x * g * W[q]; P[q * 3 + 1] -= y * g * W[q]; P[q * 3 + 2] -= z * g * W[q];
    }
    for (let i = 0; i < m.nv; i++) if (W[i]) { hold(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], out); for (let c = 0; c < 3; c++) P[i * 3 + c] = lerp(P[i * 3 + c], out[c], W[i]); }
  }
}

/**
 * Le rabat, sorti et posé sur le pull. m : la chemise ; rest : ses points, portée seule ; P : ses points sous le pull ; over, O : le pull et ses points ; cap : ce qui le couvre encore (une veste).
 * Renvoie { m, P, up, shade: { m, P } } : une pièce de plus, avec les images de la chemise ; up : le même col relevé, d'où il se plie ; shade : son ombre sur le pull.
 */
export function turnOut({ item, m, rest, P }, over, O, yc, foot, cap = null) {
  const cut = CUTS[/polo/i.test(`${item.type || ''} ${item.name || ''}`) ? 'polo' : 'chemise'], k = m.E / S, top = m.hi[2], edge = new Float32Array(m.nv).fill(-9);
  for (let i = 0; i < m.nv; i++) {
    const t = m.tag[i * 4], z = m.pos[i * 3 + 2] * k - top;
    if (t > 1 || m.tag[i * 4 + 3] || z < -0.17) continue;
    edge[i] = Math.max(...cut[t ? 'back' : 'front'].map((c) => inside(c, m.pos[i * 3] * k, z)));
  }
  if (!neckline(m, P, yc) || !neckline(m, rest, yc)) return null; // un modèle sans encolure dessinée
  // les triangles du rabat, et un peu autour : le bord se découpe ensuite au pixel près
  const at = new Int32Array(m.nv).fill(-1), from = []; let idx = [];
  for (let f = 0; f < m.nf * 3; f += 3) {
    const t = [m.idx[f], m.idx[f + 1], m.idx[f + 2]];
    if (t.some((i) => edge[i] === -9) || t.every((i) => edge[i] < -0.014)) continue;
    for (const i of t) { if (at[i] < 0) { at[i] = from.length; from.push([i, i]); } idx.push(at[i]); }
  }
  if (!idx.length) return null;
  { // deux fois plus fins : la pointe reste nette et le pli est rond
    const mid = new Map(), half = (p, q) => { const key = p < q ? p * 65536 + q : q * 65536 + p; if (!mid.has(key)) { mid.set(key, from.length); from.push([from[p][0], from[q][0]]); } return mid.get(key); }, fine = [];
    for (let f = 0; f < idx.length; f += 3) { const [p, q, r] = idx.slice(f, f + 3), x = half(p, q), y = half(q, r), z = half(r, p); fine.push(p, x, z, x, q, y, z, y, r, x, y, z); }
    idx = fine;
  }
  const both = (list, n) => { const out = new Float32Array(from.length * n); from.forEach(([i, j], v) => { for (let c = 0; c < n; c++) out[v * n + c] = (list[i * n + c] + list[j * n + c]) / 2; }); return out; };
  // sur la chemise seule : à quelle distance du pli est chaque point ; sur le pull : où mène cette distance
  const bare = dome(yc, foot, [m, rest]), wool = dome(yc, foot, [over, O], [m, P]) /* un zip ouvert laisse voir la chemise : le rabat s'y pose aussi */, fold = neckline(m, P, yc, 3), start = neckline(m, rest, yc, 2), N = 44, D = 0.003;
  const roll = Array.from({ length: A }, (_, a) => {
    const t = ((a + 0.5) / A) * TAU, seat = (e) => slant(e.r(t) * Math.cos(t), yc(e.z(t)) + e.r(t) * Math.sin(t), e.z(t), yc, foot), [, from] = seat(start), way = [0];
    for (let n = 1; n < 90; n++) way.push(way[n - 1] + Math.hypot(0.002, bare(t, from + n * 0.002) - bare(t, from + (n - 1) * 0.002)));
    // du pli à la laine, le tissu est tendu ; ensuite il épouse ce qu'il y a dessous
    const [, g, high] = seat(fold); let line = [[g, high + 0.001]];
    for (let p = g + 0.003; p < T0 + F * CELL; p += 0.003) line.push([p, wool(t, p) + 0.0042]);
    let end = 1, run = 0; while (end < line.length - 1 && run < 0.05) { run += Math.hypot(line[end][0] - line[end - 1][0], line[end][1] - line[end - 1][1]); end++; }
    const hull = []; for (const q of line.slice(0, end)) { while (hull.length > 1) { const [u, v] = hull.slice(-2); if ((v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0]) < 0) break; hull.pop(); } hull.push(q); }
    line = hull.concat(line.slice(end));
    const out = [line[0]]; let i = 1, last = line[0], left = D;
    while (out.length < N && i < line.length) { const q = line[i], l = Math.hypot(q[0] - last[0], q[1] - last[1]); if (l < left) { left -= l; last = q; i++; } else { last = [lerp(last[0], q[0], left / l), lerp(last[1], q[1], left / l)]; out.push(last); left = D; } }
    while (out.length < N) out.push(out[out.length - 1]);
    return { from, way, out };
  });
  for (let n = 0; n < 4; n++) { const c = roll.map((r) => r.out); roll.forEach((r, a) => { const p = c[(a + A - 1) % A], q = c[(a + 1) % A]; r.out = c[a].map((v, j) => [(p[j][0] + 2 * v[0] + q[j][0]) / 4, (p[j][1] + 2 * v[1] + q[j][1]) / 4]); }); }
  const pick = (list, u) => { const t = clamp(u, 0, list.length - 1.001), j = Math.floor(t), w = t - j, p = list[j], q = list[j + 1]; return Array.isArray(p) ? [lerp(p[0], q[0], w), lerp(p[1], q[1], w)] : lerp(p, q, w); };
  const nv = from.length, L = { ...m, nv, nf: idx.length / 3, idx: new Uint16Array(idx), membres: null, capuche: null }, R0 = both(rest, 3), P0 = both(P, 3), Q = new Float32Array(nv * 3), D0 = new Float32Array(nv), far = new Float32Array(nv);
  for (const [name, n, T] of [['pos', 3, Int16Array], ['mor', 2, Int16Array], ['uv', 2, Uint16Array], ['us', 2, Uint16Array], ['nor', 4, Int8Array], ['wei', 4, Uint8Array], ['tag', 4, Uint8Array]]) L[name] = T.from(both(m[name], n), Math.round);
  for (let j = 0; j < nv; j++) {
    const e = Math.max(...cut[L.tag[j * 4] ? 'back' : 'front'].map((c) => inside(c, L.pos[j * 3] * k, L.pos[j * 3 + 2] * k - top)));
    far[j] = e; L.tag[j * 4 + 2] = clamp(128 + e * 5000, 0, Math.max(L.tag[j * 4 + 2], 1)); // un cran : 0,2 mm, comme au bord du col
    const [a, t] = slant(R0[j * 3], R0[j * 3 + 1], R0[j * 3 + 2], yc, foot), u = (a / TAU + 1) * A - 0.5, c = Math.floor(u), w = u - c, two = [roll[c % A], roll[(c + 1) % A]];
    const d = lerp(...two.map((r) => pick(r.way, (t - r.from) / 0.002)), w), q = upright(a, ...[0, 1].map((n) => lerp(pick(two[0].out, d / D)[n], pick(two[1].out, d / D)[n], w)), yc, foot, []), s = step(0, 0.006, d); // au pli, il tient encore au pied du col
    D0[j] = d;
    for (let n = 0; n < 3; n++) Q[j * 3 + n] = lerp(P0[j * 3 + n], q[n], s);
  }
  settle(L, R0, Q, D0, (x, y, z, out) => { // jamais dans le pull, ni hors de la veste
    if (cap) { const c = yc(z), r = Math.hypot(x, y - c), most = cap(z, Math.atan2(y - c, x)); if (r > most) { x *= most / r; y = c + (y - c) * (most / r); } }
    const [a, t, n] = slant(x, y, z, yc, foot); upright(a, t, Math.max(n, wool(a, t) + 0.0036), yc, foot, out);
  });
  // son ombre : la même forme, à plat sur la laine, un peu plus bas et un peu plus large
  const brim = neckline(over, O, yc, 3), dark = L.tag.slice(), Z = new Float32Array(nv * 3), up = new Float32Array(nv * 3), out = [0, 0, 0];
  for (let j = 0; j < nv; j++) {
    const [a, t] = slant(Q[j * 3], Q[j * 3 + 1], Q[j * 3 + 2], yc, foot), s = t + 0.003; upright(a, s, wool(a, s) + 0.0012, yc, foot, out);
    for (let c = 0; c < 3; c++) Z[j * 3 + c] = out[c];
    dark[j * 4] = 0; dark[j * 4 + 2] = clamp(128 + Math.min(far[j] + 0.006, brim ? brim.z(a) + 0.002 - out[2] : 9) * 5000, 0, 255);
    const z = fold.z(a) + D0[j], h = fold.r(a) + 0.002 + D0[j] * 0.12; up[j * 3] = h * Math.cos(a); up[j * 3 + 1] = yc(z) + h * Math.sin(a); up[j * 3 + 2] = z;
  }
  return { m: L, P: Q, up, shade: { m: { ...L, tag: dark }, P: Z } };
}
