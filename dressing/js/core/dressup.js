// Habille le mannequin : chaque pièce est mise à ses mesures, posée sur le corps, puis le tissu tombe pour de vrai (core/fall.js) :
// la jambe se casse sur la chaussure, la manche pend autour du bras, le bas du haut flotte, une veste ou un col zippé s'ouvre.
// Tout est ramené dans un seul repère (mètres, centré à mi-hauteur) : une seule rotation fait tourner la tenue entière.
// Ce qu'une autre couche couvre vraiment est retiré ; tout ce qui se verrait reste : le col, le devant d'une veste ouverte, l'ourlet.
// Module pur (sans DOM), testé par tests/run.mjs. Dessin : ui/tryon3d.js.
import { clamp, lerp, smooth } from './closet.js';
import { fitting, measureModel, reshape } from './truesize.js';
import { along, bodyShape, rebone } from './mannequin.js';
import { sheetOf } from './drape.js';
import { fall, net, pull, refine, slit, stiffness } from './fall.js';
import { collared, neckline, raise, turnOut } from './collar.js';

const S = 32767, TAU = Math.PI * 2, A = 60, STEP = 0.015;
const step = (a, b, x) => smooth(clamp((x - a) / (b - a || 1e-9)));
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const LAYERS = ['top', 'knit', 'outer'];
/** Ce point est-il au-delà du bord du col ? La nappe continue un peu plus loin et se découpe au pixel près. */
const past = (m, i) => !m.plein && m.tag[i * 4 + 2] < 126;

/** Comment une pièce s'ouvre devant : 'full' (une veste, un gilet), 'zip' (un col zippé), ou rien. */
export function opens(item) {
  if (!item) return null;
  const t = `${item.type || ''} ${item.name || ''}`.toLowerCase();
  if (/(demi|quart)[ -]?(de )?zip|1\/[24] ?zip|col (montant )?zipp|camionneur/.test(t)) return 'zip';
  if (item.category === 'outer') return /enfiler|poncho|cape\b/.test(t) ? null : 'full';
  return item.category === 'knit' && /cardigan|gilet|zipp/.test(t) ? 'full' : null;
}

/** Applique une déformation à tous les points d'un modèle : leurs places, en mètres. */
function place(m, bend) {
  const k = m.E / S, P = new Float32Array(m.nv * 3);
  for (let i = 0; i < m.nv; i++) { const q = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, m.tag[i * 4 + 3], m.tag[i * 4], i); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; }
  return P;
}

/** La coque d'une pièce posée, autour de l'axe du corps : pour chaque hauteur et chaque direction, le rayon le plus grand. */
function shellOf(m, P, axis) {
  const rows = new Map(), low = new Float32Array(A).fill(9), high = new Float32Array(A).fill(-9), edge = new Float32Array(A), tops = Array.from({ length: A }, () => []);
  for (let i = 0; i < m.nv; i++) {
    const t = m.tag[i * 4], l = m.tag[i * 4 + 3];
    if (t > 1 || (l && m.genre !== 'bas') || past(m, i)) continue;
    const px = P[i * 3], pz = P[i * 3 + 2], y = P[i * 3 + 1] - axis(pz), r = Math.hypot(px, y), a = Math.floor((Math.atan2(y, px) / TAU + 1) * A) % A, z = Math.floor(pz / STEP);
    if (!l && !m.plein && r < 0.045) continue; // le haut du col, là où le devant rejoint le dos : pas un bord d'encolure
    if (!rows.has(z)) rows.set(z, new Float32Array(A));
    const row = rows.get(z);
    row[a] = Math.max(row[a], r); low[a] = Math.min(low[a], pz); high[a] = Math.max(high[a], pz); tops[a].push(pz, r);
  }
  // l'encolure : dans chaque direction, le point le plus haut, et le plus près du cou à cette hauteur
  for (let a = 0; a < A; a++) { let r = 9; for (let i = 0; i < tops[a].length; i += 2) if (tops[a][i] > high[a] - 0.012) r = Math.min(r, tops[a][i + 1]); edge[a] = r < 9 ? r : 0; }
  for (let n = 0; n < 2; n++) { const c = edge.slice(); for (let a = 0; a < A; a++) { const p = c[(a + A - 1) % A], q = c[(a + 1) % A]; if (p && q && c[a]) edge[a] = (p + 2 * c[a] + q) / 4; } }
  const seen = new Set(); // ce que le tissu couvre vraiment
  for (const [z, row] of rows) for (let a = 0; a < A; a++) if (row[a]) seen.add(z * A + a);
  // les directions sans point prennent la moyenne de leurs voisines proches
  for (const row of rows.values()) for (let n = 0; n < 2; n++) { const c = row.slice(); for (let a = 0; a < A; a++) if (!c[a]) { const p = c[(a + A - 1) % A], q = c[(a + 1) % A]; row[a] = p && q ? (p + q) / 2 : p || q; } }
  const round = (list, a) => { const u = (a / TAU + 1) * A - 0.5, i = Math.floor(u), f = u - i, p = list[((i % A) + A) % A], q = list[(((i + 1) % A) + A) % A]; return [p, q, f]; };
  const ring = (z, a) => { const row = rows.get(z); if (!row) return 0; const [p, q, f] = round(row, a); return p && q ? lerp(p, q, f) : p || q; };
  return {
    /** Rayon de la coque ; 0 : rien ici. */
    at(z, a) { const u = z / STEP - 0.5, i = Math.floor(u), f = u - i, p = ring(i, a), q = ring(i + 1, a); return p && q ? lerp(p, q, f) : p || q; },
    low(a) { const [p, q, f] = round(low, a); return p > 8 ? q : q > 8 ? p : lerp(p, q, f); },
    /** L'ouverture de l'encolure dans cette direction. */
    gap(a) { const [p, q, f] = round(edge, a); return p && q ? lerp(p, q, f) : p || q; },
    /** La hauteur du bord de l'encolure dans cette direction. */
    rim(a) { const [p, q, f] = round(high, a); return p < -8 ? q : q < -8 ? p : lerp(p, q, f); },
    /** Glisse une couche du dessous (own : sa coque) dans l'encolure de celle-ci : (hauteur, direction, rayon) → nouveau rayon. */
    slip(own, relax = 0.09) {
      return (z, a, r) => {
        const [zp, zq, f] = round(high, a), [p, q] = round(edge, a);
        if (!(p && q)) return r;
        const up = z - lerp(zp, zq, f), w = this.at(z, a), inside = w && up < 0 ? Math.min(r, w - 0.004) : r;
        if (up < -0.05) return inside;
        const o = own.at(z - up - 0.004, a), k = o ? clamp((lerp(p, q, f) - 0.003) / o, 0.7, 1) : 1;
        return up < 0 ? lerp(inside, Math.min(inside, r * k), step(-0.05, 0, up)) : r * lerp(k, 1, step(0, relax, up));
      };
    },
    /**
     * Ce que la pièce cache : (hauteur, direction) → 0 à découvert, 1 loin sous le tissu. Dans chaque direction, le tissu va du premier au dernier point ;
     * un devant ouvert laisse donc voir ce qu'il y a dessous, du col jusqu'à l'ourlet.
     */
    veil() {
      const z0 = Math.min(...rows.keys()) - 6, z1 = Math.max(...rows.keys()) + 7, H = z1 - z0, on = new Float32Array(H * A);
      for (let a = 0; a < A; a++) {
        const list = [...rows.keys()].filter((z) => seen.has(z * A + a) || seen.has(z * A + ((a + 1) % A)) && seen.has(z * A + ((a + A - 1) % A))).sort((p, q) => p - q);
        for (let i = 0; i < list.length; i++) { const end = i + 1 < list.length && (list[i + 1] - list[i] < 5 || Math.abs(Math.cos(((a + 0.5) / A) * TAU)) > 0.55) ? list[i + 1] : list[i] + 1; for (let z = list[i]; z < end; z++) on[(z - z0) * A + a] = 1; }
      }
      const blur = (src, h, v) => { const out = new Float32Array(src.length); for (let z = 0; z < H; z++) for (let a = 0; a < A; a++) { let s = 0, n = 0; for (let y = -v; y <= v; y++) for (let x = -h; x <= h; x++) { const Z = z + y; n++; if (Z >= 0 && Z < H) s += src[Z * A + ((a + x + A) % A)]; } out[z * A + a] = s / n; } return out; };
      const B = blur(on, 4, 3);
      return (z, a) => {
        const u = z / STEP - 0.5 - z0, v = (a / TAU + 1) * A - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
        if (i < 0 || i >= H - 1) return 0;
        const p = ((j % A) + A) % A, q = (p + 1) % A;
        return lerp(lerp(B[i * A + p], B[i * A + q], g), lerp(B[(i + 1) * A + p], B[(i + 1) * A + q], g), f);
      };
    },
  };
}

/** Le dedans des cols : dans chaque direction, le tissu le plus proche du cou entre les hauteurs z0 et z1, et jusqu'où il monte, en courbes douces. */
function throatOf(pieces, axis, z0, z1) {
  let R = new Float32Array(A).fill(9), Z = new Float32Array(A).fill(-9);
  for (const { m, P } of pieces) for (let i = 0; i < m.nv; i++) {
    const t = m.tag[i * 4], z = P[i * 3 + 2];
    if (t > 2 || m.tag[i * 4 + 3] || (t < 2 && past(m, i)) || z < z0 || z > z1) continue;
    const y = P[i * 3 + 1] - axis(z), r = Math.hypot(P[i * 3], y), a = Math.floor((Math.atan2(y, P[i * 3]) / TAU + 1) * A) % A;
    if (r > 0.04) { R[a] = Math.min(R[a], r); Z[a] = Math.max(Z[a], z); }
  }
  if (!R.some((v) => v < 8)) return null;
  const turn = (c, f) => c.map((_, a) => f((d) => c[(a + d + A) % A]));
  const fill = (v) => (Math.abs(v(0)) < 8 ? v(0) : Math.abs(v(1)) < 8 && Math.abs(v(-1)) < 8 ? (v(1) + v(-1)) / 2 : Math.abs(v(1)) < 8 ? v(1) : v(-1)); // devant, l'encolure est ouverte : on passe d'un côté à l'autre
  for (let n = 0; n < A; n++) { R = turn(R, fill); Z = turn(Z, fill); }
  R = turn(R, (v) => Math.min(v(-1), v(0), v(1))); Z = turn(Z, (v) => Math.max(v(-1), v(0), v(1)));
  for (let n = 0; n < 16; n++) { R = turn(R, (v) => (v(-1) + 2 * v(0) + v(1)) / 4); Z = turn(Z, (v) => (v(-1) + 2 * v(0) + v(1)) / 4); }
  const at = (c) => (a) => { const u = (a / TAU + 1) * A - 0.5, i = Math.floor(u); return lerp(c[i % A], c[(i + 1) % A], u - i); };
  return { at: at(R), top: at(Z) };
}

/** Élargit une encolure trop étroite : le cou (neck : direction → rayon) y passe vraiment, et le col suit d'un bloc, sans se déformer. */
function collar(p, neck, yc, topZ) {
  const T = throatOf([p], yc, topZ - 0.03, topZ + 0.12), { m, P } = p;
  if (!T) return;
  let D = Array.from({ length: A }, (_, a) => { const t = ((a + 0.5) / A) * TAU; return clamp(neck(t) - T.at(t), 0, 0.03); });
  for (let n = 0; n < 6; n++) D = D.map((v, a) => Math.max(v * (n < 2 ? 1 : 0), (D[(a + A - 1) % A] + 2 * v + D[(a + 1) % A]) / 4));
  for (let i = 0; i < m.nv; i++) {
    const z = P[i * 3 + 2], w = m.tag[i * 4 + 3] ? 0 : step(topZ - 0.12, topZ - 0.035, z);
    if (!w) continue;
    const c = yc(z), y = P[i * 3 + 1] - c, r = Math.hypot(P[i * 3], y), u = (Math.atan2(y, P[i * 3]) / TAU + 1) * A - 0.5, j = Math.floor(u), d = lerp(D[j % A], D[(j + 1) % A], u - j) * w * (1 - step(0.1, 0.18, r));
    if (r > 0.02 && d > 0) { P[i * 3] *= 1 + d / r; P[i * 3 + 1] = c + y * (1 + d / r); }
  }
}

/** Le dessus d'une pièce vu d'en haut, autour des épaules : (x, y) → hauteur du tissu, ou 9 s'il n'y en a pas (le trou du cou). */
function lidOf(m, P, z0) {
  const C = 0.01, W = 64, H = 50, x0 = -0.32, y0 = -0.24, G = new Float32Array(W * H).fill(-9);
  for (let i = 0; i < m.nv; i++) {
    if (m.tag[i * 4] > 1 || past(m, i) || P[i * 3 + 2] < z0) continue;
    const u = Math.floor((P[i * 3] - x0) / C), v = Math.floor((P[i * 3 + 1] - y0) / C);
    if (u >= 0 && v >= 0 && u < W && v < H) G[v * W + u] = Math.max(G[v * W + u], P[i * 3 + 2]);
  }
  return (x, y) => {
    const u = (x - x0) / C - 0.5, v = (y - y0) / C - 0.5, i = Math.floor(u), j = Math.floor(v); let s = 0, n = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const p = i + a, q = j + b, g = (1 - Math.abs(u - p)) * (1 - Math.abs(v - q)); if (p >= 0 && q >= 0 && p < W && q < H && G[q * W + p] > -8) { s += G[q * W + p] * g; n += g; } }
    return n > 0.2 ? s / n : 9;
  };
}

/** Une pièce sans modèle 3D (photo gonflée) : on l'agrandit à sa longueur, posée à plat devant et derrière le corps. */
function flatFit(m, want) {
  const h = m.hi[2] - m.lo[2], goal = (want.length ? want.length + 3 : (want.rise || 28) + (want.inseam || 78)) / 100, s = clamp(goal / h, 0.4, 2.5);
  return (x, y, z) => [x * s, y * s, z * s];
}

/** Le haut du dos, au milieu, un peu sous l'épaule (à la hauteur z) : c'est là qu'un haut se pose, le bord du col est trop fuyant. */
function nape(m, bend, z) { return [0.06, 0.09, 0.12].reduce((n, d) => n + spine(m, bend, z - d), 0) / 3; }
function spine(m, bend, z) {
  const k = m.E / S; let y = -9, back = -9;
  for (let i = 0; i < m.nv; i++) {
    if (m.tag[i * 4] > 1 || m.tag[i * 4 + 3] || past(m, i) || Math.abs(m.pos[i * 3] * k) > 0.035) continue;
    const q = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, 0);
    if (Math.abs(q[2] - z) < 0.022) { y = Math.max(y, q[1]); if (m.tag[i * 4] === 1) back = Math.max(back, q[1]); }
  }
  if (back > -8) return back;
  return y > -8 ? y : 0.075;
}

/**
 * Le profil d'un buste, hauteur par hauteur (cm par cm) : devant et derrière, en mètres depuis l'axe.
 * fall : le tissu pend depuis l'endroit le plus avancé ; cloth : un vêtement — la médiane des bandes verticales (un col ou un rabat ne compte pas),
 * et au-dessus de l'encolure, la valeur du bord.
 */
function profile(m, bend, fall = 0, cloth = false) {
  const k = m.E / S, rows = new Map(), f = new Map(), b = new Map();
  for (let i = 0; i < m.nv; i++) {
    const t = m.tag[i * 4];
    if (t > 1 || m.tag[i * 4 + 3] || past(m, i) || Math.abs(m.pos[i * 3] * k) > 0.12) continue;
    const q = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, 0), z = Math.floor(q[2] * 100), x = clamp(Math.floor(q[0] / 0.024) + 5, 0, 9);
    let row = rows.get(z);
    if (!row) rows.set(z, (row = [new Float32Array(10).fill(-9), new Float32Array(10).fill(-9)]));
    if (!cloth || t === 0) row[0][x] = Math.max(row[0][x], -q[1]);
    if (!cloth || t === 1) row[1][x] = Math.max(row[1][x], q[1]);
  }
  const pick = (list) => { const l = [...list].filter((v) => v > -8).sort((p, q) => q - p); return l[cloth ? Math.floor(l.length * 0.4) : 0]; };
  for (const [z, row] of rows) [f, b].forEach((s, i) => { if (!cloth || Math.max(row[i][4], row[i][5]) > -8) s.set(z, pick(row[i])); });
  // l'encolure s'arrête au premier vide : plus haut, ce n'est plus le devant mais le pli du col
  if (cloth) for (const s of [f, b]) { let gap = 0, z = Math.min(...s.keys()); for (; gap < 4 && z < 400; z++) gap = s.has(z) ? 0 : gap + 1; for (const v of [...s.keys()]) if (v >= z) s.delete(v); }
  const keys = [...rows.keys()].sort((p, q) => q - p), out = [f, b].map((s) => {
    const list = []; let last = s.get(Math.max(...s.keys())) ?? 0.08; // au-dessus du bord : la valeur du bord
    for (let z = keys[0]; z >= keys[keys.length - 1]; z--) { last = Math.max(s.get(z) ?? last, fall ? last - fall / 100 : -9); list.push(last); }
    return list.map((_, i) => { let n = 0, t = 0; for (let j = Math.max(0, i - 3); j <= Math.min(list.length - 1, i + 3); j++) { t += list[j]; n++; } return t / n; });
  });
  const at = (list, z) => { const u = keys[0] + 0.5 - z * 100, i = clamp(Math.floor(u), 0, list.length - 1), j = Math.min(i + 1, list.length - 1); return lerp(list[i], list[j], clamp(u - i)); };
  return { front: (z) => at(out[0], z), back: (z) => at(out[1], z), top: Math.max(...f.keys()) / 100 };
}

/** Le bout d'une manche posée : son milieu et son rayon moyen. */
function cuff(m, P, axis, s) {
  const d = [0, 1, 2].map((i) => (axis[2][i] - axis[1][i]) / far(axis[1], axis[2])); const at = [], lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < m.nv; i++) {
    const l = m.tag[i * 4 + 3];
    if (m.tag[i * 4] > 1 || (s ? l < 247 : l < 119 || l > 127)) continue;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], t = (p[0] - axis[2][0]) * d[0] + (p[1] - axis[2][1]) * d[1] + (p[2] - axis[2][2]) * d[2], v = p.map((q, c) => q - d[c] * t); // ramené au plan du poignet
    at.push(v); v.forEach((q, c) => { lo[c] = Math.min(lo[c], q); hi[c] = Math.max(hi[c], q); });
  }
  if (!at.length) return { c: axis[2], r: 0.05 };
  const c = lo.map((v, i) => (v + hi[i]) / 2);
  return { c, r: at.reduce((n, v) => n + far(v, c), 0) / at.length };
}

/* ---------------- Ce que le tissu touche ---------------- */

/** Le bras détaché du buste, refermé : sous l'aisselle, sa peau s'arrêtait net là où elle rejoignait le torse. */
function closeArms(m, P, axes) {
  const id = new Map(), key = (v) => `${Math.round(P[v * 3] * 2e3)},${Math.round(P[v * 3 + 1] * 2e3)},${Math.round(P[v * 3 + 2] * 2e3)}`, side = (v) => { const l = m.tag[v * 4 + 3]; return l ? (l > 127.5 ? 1 : 0) : -1; };
  const twins = new Map(), same = (v) => { const q = key(v); if (!id.has(q)) { id.set(q, v); twins.set(v, new Set()); } const o = id.get(q); twins.get(o).add(v); return o; }, next = [new Map(), new Map()], z = (v) => P[v * 3 + 2], more = [];
  const link = (n, a, b) => { if (!n.has(a)) n.set(a, new Set()); n.get(a).add(b); };
  for (let f = 0; f < m.nf * 3; f += 3) for (let e = 0; e < 3; e++) { // les arêtes du bras qui touchaient le buste
    const a = m.idx[f + e], b = m.idx[f + ((e + 1) % 3)], s = side(a); if (s < 0 || side(b) !== s || side(m.idx[f + ((e + 2) % 3)]) >= 0) continue;
    const u = same(a), v = same(b); if (u !== v) { link(next[s], u, v); link(next[s], v, u); }
  }
  for (const s of [0, 1]) {
    const n = next[s]; if (!n.size) continue;
    const low = [...n.keys()].reduce((a, b) => (z(b) < z(a) ? b : a)), top = axes[s][0][2] - 0.06, seen = new Set([low]);
    const walk = (v) => { const out = []; while (v != null && !seen.has(v) && z(v) < top) { seen.add(v); out.push(v); v = [...n.get(v)].find((w) => !seen.has(w)); } return out; };
    const [A, B] = [...n.get(low)].slice(0, 2).map(walk); if (!B?.length || !A.length) continue;
    const line = [...A.slice().reverse(), low, ...B]; // le bord est lissé : il suivait les mailles en dents de scie
    for (let n = 0; n < 8; n++) { const q = line.map((v) => [0, 1, 2].map((c) => P[v * 3 + c])); for (let i = 1; i < line.length - 1; i++) for (const w of twins.get(line[i])) for (let c = 0; c < 3; c++) P[w * 3 + c] = (q[i - 1][c] + 2 * q[i][c] + q[i + 1][c]) / 4; }
    for (let i = 0, j = 0, a = low, b = low; i < A.length || j < B.length;) { // une fermeture éclair, du bas vers le haut
      const left = j >= B.length || (i < A.length && z(A[i]) < z(B[j])), c = left ? A[i++] : B[j++], t = [a, b, c];
      if (a !== b) { const d = (x, y, c) => P[y * 3 + c] - P[x * 3 + c], nx = d(a, b, 1) * d(a, c, 2) - d(a, b, 2) * d(a, c, 1); more.push(...(nx * (s ? 1 : -1) < 0 ? t : [a, c, b])); }
      if (left) a = c; else b = c;
    }
  }
  if (!more.length) return m;
  const idx = new m.idx.constructor(m.nf * 3 + more.length); idx.set(m.idx.subarray(0, m.nf * 3)); idx.set(more, m.nf * 3);
  return { ...m, idx, nf: m.nf + more.length / 3 };
}
/** Une jambe ou un bras : le rayon autour de son axe, tranche par tranche. points : [x, y, z]… ; axis : ses charnières. */
function limbTube(points, axis, N = 16) {
  const len = [0]; for (let i = 1; i < axis.length; i++) len.push(len[i - 1] + far(axis[i - 1], axis[i]));
  const end = len[len.length - 1], rows = Math.ceil((end + 0.2) / 0.02), R = new Float32Array(rows * N), o = [0, 0, 0, 0, 0];
  // le point de l'axe le plus proche : [distance parcourue, écart x, y, z, rayon]
  const near = (x, y, z) => {
    let best = 9;
    for (let i = 1; i < axis.length; i++) {
      const a = axis[i - 1], b = axis[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = len[i] - len[i - 1];
      let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (L * L);
      t = Math.max(i > 1 ? 0 : -1, i < axis.length - 1 ? Math.min(1, t) : t);
      const u = x - a[0] - dx * t, v = y - a[1] - dy * t, w = z - a[2] - dz * t, d = Math.sqrt(u * u + v * v + w * w);
      if (d < best) { best = d; o[0] = len[i - 1] + t * L; o[1] = u; o[2] = v; o[3] = w; o[4] = d; }
    }
    return o;
  };
  const cell = (q) => (Math.floor((Math.atan2(q[2], q[1]) / TAU + 1) * N) % N);
  for (const p of points) { const q = near(...p), j = Math.floor(q[0] / 0.02); if (j >= 0 && j < rows && q[4] < 0.14) { const k = j * N + cell(q); R[k] = Math.max(R[k], q[4]); } }
  for (let t = 0; t < 3; t++) { const c = R.slice(); for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) if (!c[j * N + i]) R[j * N + i] = Math.max(c[j * N + ((i + 1) % N)], c[j * N + ((i + N - 1) % N)], j ? c[(j - 1) * N + i] : 0) * 0.99; }
  return {
    end,
    /** Sort p du membre, à ease mètres de la peau. */
    push(p, ease, from = -1, to = 9) {
      const q = near(p[0], p[1], p[2]);
      if (q[4] > 0.15 || q[0] < from || q[0] > to) return 0;
      const j = Math.floor(q[0] / 0.02), r = j >= 0 && j < rows ? R[j * N + cell(q)] : 0;
      if (!r || q[4] >= r + ease || q[4] < 1e-6) return 0;
      const g = (r + ease) / q[4] - 1;
      p[0] += q[1] * g; p[1] += q[2] * g; p[2] += q[3] * g;
      return 1;
    },
    /** Garde p dans le membre (une manche), à ease mètres de l'étoffe, à partir de la distance from. */
    hold(p, ease, from) {
      const q = near(p[0], p[1], p[2]), w = step(from, from + 0.06, q[0]);
      if (!w || q[4] < 1e-6) return;
      const j = clamp(Math.floor(q[0] / 0.02), 0, Math.floor((end - 0.012) / 0.02)), i = cell(q), r = Math.min(...[-1, 0, 1].map((d) => R[j * N + ((i + d + N) % N)] || 9)), g = lerp(1, Math.min(1, Math.max(0.02, r - ease) / q[4]), w) - 1;
      p[0] += q[1] * g; p[1] += q[2] * g; p[2] += q[3] * g;
    },
  };
}

/** Le dessus d'une chaussure (ou d'un pied) vu d'en haut, case par case : là où l'ourlet se pose. */
function ground(points, cx) {
  const C = 0.008, W = 40, H = 56, x0 = cx - (W / 2) * C, y0 = -0.3, G = new Float32Array(W * H);
  for (const [x, y, z] of points) { const i = Math.floor((x - x0) / C), j = Math.floor((y - y0) / C); if (i >= 0 && j >= 0 && i < W && j < H) G[j * W + i] = Math.max(G[j * W + i], z); }
  // l'ouverture de la chaussure est pleine : il y a un pied dedans
  const pass = (src, f) => { const out = src.slice(); for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) { let v = src[j * W + i]; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) v = f(v, src[(j + b) * W + i + a]); out[j * W + i] = v; } return out; };
  let F = G; for (let n = 0; n < 2; n++) F = pass(F, Math.max); for (let n = 0; n < 2; n++) F = pass(F, Math.min);
  const at = (x, y) => { const u = clamp((x - x0) / C - 0.5, 0, W - 1.01), v = clamp((y - y0) / C - 0.5, 0, H - 1.01), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * W + i; return (F[k] * (1 - f) + F[k + 1] * f) * (1 - g) + (F[k + W] * (1 - f) + F[k + W + 1] * f) * g; };
  return {
    at,
    push(p, ease) {
      const h = at(p[0], p[1]) + ease;
      if (p[2] >= h || h <= ease) return 0;
      const e = 0.006, gx = (at(p[0] + e, p[1]) - at(p[0] - e, p[1])) / (2 * e), gy = (at(p[0], p[1] + e) - at(p[0], p[1] - e)) / (2 * e), l = 1 / Math.sqrt(gx * gx + gy * gy + 1), d = Math.min(0.007, (h - p[2]) * l);
      p[0] -= gx * l * d; p[1] -= gy * l * d; p[2] += l * d;
      return 1;
    },
  };
}

/**
 * Fait tomber une partie d'une pièce. P : ses points posés (modifiés) ; flat : les mêmes, avant la pose (la vraie longueur du tissu) ;
 * uv(i) → [tour de 0 à 1, descente de 0 à 1] ou null ; hold(tour, descente) ; loose : ce qui flotte encore quand il bouge.
 */
function hang(m, P, flat, { n, r, ring = true, uv, hold, push, steps, loose, amount = 0.5, stiff = stiffness(m.tissu) }) {
  const at = new Float32Array(m.nv * 2).fill(NaN), use = new Uint8Array(m.nv);
  for (let i = 0; i < m.nv; i++) {
    const q = uv(i);
    if (!q) continue;
    at[i * 2] = q[0] * (ring ? n : n - 1); at[i * 2 + 1] = q[1] * (r - 1);
    use[i] = m.tag[i * 4] < 2 && !past(m, i) && q[1] > -0.02 ? 1 : 0;
  }
  const from = net(at, P, n, r, ring, use, m), rest = flat === P ? from.P.slice() : net(at, flat, n, r, ring, use, m).P;
  const H = new Float32Array(n * r);
  for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) H[j * n + i] = hold(i / (ring ? n : n - 1), j / (r - 1));
  const end = fall({ P: from.P.slice(), rest, on: from.on, n, r, ring, hold: H, push, stiff, steps }), move = pull(from.P, end, n, r, ring), d = [0, 0, 0];
  for (let i = 0; i < m.nv; i++) {
    const u = at[i * 2], v = at[i * 2 + 1];
    if (!(u === u) || v < -1.5) continue;
    move(u, v, d);
    for (let c = 0; c < 3; c++) P[i * 3 + c] += d[c];
    if (loose) { const t = clamp(v / (r - 1)); loose[i] = Math.max(loose[i], t * t * amount * (1 - H[clamp(Math.round(v), 0, r - 1) * n + (ring ? ((Math.round(u) % n) + n) % n : clamp(Math.round(u), 0, n - 1))])); }
  }
}

const WELD = new WeakMap();
/** Les points confondus (une couture entre deux nappes) : le même numéro pour tous. */
function weld(m) {
  let w = WELD.get(m);
  if (w) return w;
  const seen = new Map(); w = new Uint32Array(m.nv);
  for (let i = 0; i < m.nv; i++) { const t = m.tag[i * 4], k = `${m.pos[i * 3]},${m.pos[i * 3 + 1]},${m.pos[i * 3 + 2]},${t < 2 ? 0 : t}`, j = seen.get(k); if (j == null) { seen.set(k, i); w[i] = i; } else w[i] = j; }
  WELD.set(m, w);
  return w;
}
/** Les normales d'un maillage, point par point (sommes des faces). */
function normals(idx, nf, at, nv, w) {
  const N = new Float32Array(nv * 3);
  for (let f = 0; f < nf * 3; f += 3) {
    const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3, x1 = at[b] - at[a], y1 = at[b + 1] - at[a + 1], z1 = at[b + 2] - at[a + 2], x2 = at[c] - at[a], y2 = at[c + 1] - at[a + 1], z2 = at[c + 2] - at[a + 2];
    const x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
    for (let e = 0; e < 3; e++) { const k = w[idx[f + e]] * 3; N[k] += x; N[k + 1] += y; N[k + 2] += z; }
  }
  for (let i = 0; i < nv; i++) if (w[i] !== i) for (let c = 0; c < 3; c++) N[i * 3 + c] = N[w[i] * 3 + c];
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}

/**
 * Le modèle prêt à dessiner, d'après les nouvelles places de ses points. half : la mi-hauteur de la scène ;
 * keep : les points à garder ; apart : pas de peau tendue entre le buste et le bras ; deep : de 0 à 1, combien chaque point passe derrière la couche du dessus ; loose : combien il flotte.
 * bent : la nouvelle pente du tissu (la lumière s'y accroche) et deep ; la pente d'origine reste celle de la photo.
 */
function pack(m, P, half, keep, deep, loose, apart = false) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  let E = 1e-6;
  for (let i = 0; i < m.nv; i++) {
    const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2] - half];
    for (let c = 0; c < 3; c++) { E = Math.max(E, Math.abs(q[c])); if (!keep || keep[i]) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); } }
  }
  const pos = new Int16Array(m.nv * 3), mor = new Int16Array(m.nv * 2), bent = new Int8Array(m.nv * 4), w = weld(m), a = normals(m.idx, m.nf, m.pos, m.nv, w), b = normals(m.idx, m.nf, P, m.nv, w);
  for (let i = 0; i < m.nv; i++) {
    pos[i * 3] = Math.round((P[i * 3] / E) * S); pos[i * 3 + 1] = Math.round((P[i * 3 + 1] / E) * S); pos[i * 3 + 2] = Math.round(((P[i * 3 + 2] - half) / E) * S);
    const n = [0, 1, 2].map((c) => m.nor[i * 4 + c] / 127 + b[i * 3 + c] - a[i * 3 + c]), l = Math.hypot(...n) || 1;
    for (let c = 0; c < 3; c++) bent[i * 4 + c] = Math.round((n[c] / l) * 127);
    bent[i * 4 + 3] = Math.round(clamp(deep ? deep[i] : 0) * 127);
    mor[i * 2] = loose ? Math.round(clamp(loose[i]) * S) : 0;
  }
  let idx = m.idx;
  if (keep) {
    idx = new Uint16Array(m.nf * 3); let n = 0;
    for (let f = 0; f < m.nf * 3; f += 3) { const x = m.idx[f], y = m.idx[f + 1], z = m.idx[f + 2]; if (keep[x] + keep[y] + keep[z] > 2 && !(apart && !(m.tag[x * 4 + 3] && m.tag[y * 4 + 3] && m.tag[z * 4 + 3]) && (m.tag[x * 4 + 3] || m.tag[y * 4 + 3] || m.tag[z * 4 + 3]))) { idx[n++] = x; idx[n++] = y; idx[n++] = z; } }
    idx = idx.slice(0, n);
  }
  return { ...m, E, Em: 0, pos, mor, bent, idx, nf: idx.length / 3, lo, hi, membres: null, capuche: null, rabat: null };
}

/* ---------------- L'habillage ---------------- */

/**
 * Habille le corps. base : le modèle du mannequin ; B : bodyOf(tes mesures) ; pieces : { top, knit, outer, bottom, shoes } → { item, m } (m : son modèle 3D) ;
 * tuck : le haut est rentré ; open : { outer, knit, col } la veste, le col zippé sont ouverts, le col de la chemise est sorti sur le pull (sinon il en dépasse) ; memo : {} à repasser d'une fois sur l'autre, le pantalon déjà tombé y est gardé.
 * Renvoie { height, parts: [{ key, m, sink, hole }…], can: { outer, knit, col } (ce qui peut s'ouvrir ou se sortir) } dans l'ordre du dessin.
 */
export function dressUp(...args) { const g = dressing(...args); for (;;) { const r = g.next(); if (r.done) return r.value; } }
/** La même chose, par petits bouts : l'écran reste vivant pendant que le tissu tombe. go() : faux pour abandonner. Renvoie null si c'est abandonné. */
export async function dressSoon(go, ...args) {
  const g = dressing(...args);
  for (;;) { const r = g.next(); if (r.done) return r.value; await new Promise((ok) => setTimeout(ok, 0)); if (!go()) return null; }
}
function* dressing(base, B, pieces, { tuck = false, open = {}, memo = null } = {}) {
  const on = {}, sole = pieces.shoes ? 0.028 : 0, can = {};
  for (const k of [...LAYERS, 'bottom', 'shoes']) if (pieces[k]) on[k] = { ...pieces[k], m: pieces[k].m, key: k };
  // 1. Chaque pièce à ses mesures, dans son propre repère
  const drawn = drawnLengths(LAYERS.filter((k) => on[k]).map((k) => sheetOf(on[k].item)), LAYERS.filter((k) => on[k]));
  for (const k of [...LAYERS, 'bottom']) {
    const p = on[k];
    if (!p) continue;
    const have = measureModel(p.m), want = drawn[k] ? { ...sheetOf(p.item), length: drawn[k] } : sheetOf(p.item);
    p.want = want;
    p.fit = have ? fitting(p.m, have, want) : flatFit(p.m, want);
    p.solid = !!have;
    if (!have) continue;
    p.m = refine(p.m);
    p.marks = have.marks;
    p.axes = p.m.membres.map((l, s) => l.map((q, i) => p.fit(q[0], q[1], q[2], i ? (s ? 255 : 127) : 0)));
    if (p.m.court) p.axes = p.axes.map((l, s) => { const c = cuff(p.m, place(p.m, p.fit), l, s).c; return [l[0], l[0].map((v, i) => (v + c[i]) / 2), c]; }); // une manche courte va de l'épaule au milieu de son ouverture
    // ce qui peut s'ouvrir devant, et jusqu'où
    const how = k === 'bottom' ? null : opens(p.item);
    if (how) {
      let v = 9; const q = p.m.E / S; // le bas du col
      for (let i = 0; i < p.m.nv; i++) if (!p.m.tag[i * 4] && !p.m.tag[i * 4 + 3] && Math.abs(p.m.pos[i * 3] * q) < 0.02 && p.m.tag[i * 4 + 2] >= 126) v = v > 8 ? p.m.pos[i * 3 + 2] * q : Math.max(v, p.m.pos[i * 3 + 2] * q);
      const from = how === 'full' ? -9 : v - 0.135, cut = slit(p.m, from);
      can[k] = how; p.m = open[k] ? cut.wide : cut.m; p.side = cut.side; p.how = how; p.vee = v; p.zip = from; p.open = !!open[k];
    }
  }
  // 2. Le corps, dans la pose que demande la tenue
  const legs = on.bottom?.solid ? on.bottom.axes : null, stance = legs ? clamp(hemCenter(on.bottom), 0.085, 0.15) : on.bottom ? 0.1 : 0;
  const rest = bodyShape(base, B, { stance }), over = LAYERS.map((k) => on[k]).filter(Boolean), out = over[over.length - 1];
  const lift = (z) => z + sole, topZ = lift(rest.line), sleeved = [...over].reverse().find((p) => p.solid && !p.m.court), lead = sleeved || (out?.solid ? out : null);
  const neckY = nape(base, rest.bend, rest.line);
  // où se pose un haut : le haut de l'épaule sur l'épaule du corps, l'encolure autour du cou
  over.forEach((p, i) => {
    if (p.solid) {
      const own = p.fit(0.107, 0, p.marks.top)[2], z = topZ + 0.004 + i * 0.005 - own, y = neckY + 0.005 + i * 0.004 - nape(p.m, p.fit, own);
      p.seat = (x, yy, zz, l = 0) => { const q = p.fit(x, yy, zz, l); q[1] += y; q[2] += z; return q; };
      p.axes = p.axes.map((l) => l.map((q) => [q[0], q[1] + y, q[2] + z]));
    } else {
      const h = p.fit(0, 0, p.m.hi[2])[2]; p.seat = (x, y, zz) => { const q = p.fit(x, y, zz); q[2] += topZ + 0.03 - h; return q; };
    }
  });
  // le corps donne son volume au tissu : la poitrine et les omoplates le poussent, il perd en largeur ce qu'il gagne en épaisseur
  const torso = profile(base, rest.bend, 0.12);
  over.forEach((p, i) => {
    if (!p.solid) return;
    const own = profile(p.m, p.seat, 0, true), seat = p.seat, ease = 0.008 + i * 0.007;
    const swell = (q, t0) => {
      const e = t0 > 5 ? Math.min(q[2], topZ - 0.1) : lerp(q[2], Math.min(q[2], topZ - 0.11), step(0.045, 0.17, Math.abs(q[0]))); // l'épaule suit le haut du buste, pas le col
      const h = Math.min(e - sole, rest.line + 0.045), F = own.front(e), K = own.back(e), f = Math.max(F, torso.front(h) + ease), k = Math.max(K, torso.back(h) + ease);
      const slim = 1 - clamp((f - F + k - K) * 1.3, 0, 0.1) * step(topZ - 0.06, topZ - 0.24, q[2]);
      const y = q[1], up = 1 - step(own.top - 0.01, own.top + 0.1, e), t = clamp((y + F) / Math.max(0.06, F + K)); // l'avant suit la poitrine, l'arrière le dos, le tissu s'étire entre les deux ; un col, lui, reste autour du cou
      return [q[0] * slim, y + (t0 > 5 ? k - K : lerp((F - f) * up, k - K, t)), q[2]];
    };
    // la manche suit son emmanchure d'un bloc : elle glisse, elle ne se tord pas
    const slide = p.axes.map((l) => { const r = swell(l[0].slice(), 0); return r.map((v, n) => v - l[0][n]); });
    p.seat = (x, y, z, l = 0, t = 0) => {
      const q = seat(x, y, z, l), w = l ? 1 - step(0, 0.3, (l - (l > 127.5 ? 129 : 1)) / 126) : 1, r = w > 0 ? swell(q, t) : q, d = slide[l > 127.5 ? 1 : 0];
      return l ? q.map((v, n) => lerp(v + d[n], r[n], w)) : r;
    };
    p.axes = p.axes.map((l, n) => l.map((q) => q.map((v, c) => v + slide[n][c])));
  });
  for (const p of over) p.flat = place(p.m, p.seat);
  // les bras pendent comme les tiens : à peine écartés du vêtement, le coude un peu plié ; les manches les suivent
  let arms;
  if (lead) {
    const shell = shellOf(out.m, out.flat, () => 0), wide = (z) => Math.max(0, shell.at(z, 0) || 0, shell.at(z, Math.PI) || 0);
    arms = lead.axes.map((l, s) => {
      const g = s ? 1 : -1, a = l[0], gap = sleeved ? 0.05 : 0.046, x0 = Math.abs(a[0]), n = [0.3, 0.27];
      const x1 = clamp(wide(a[2] - 0.3) + gap, x0 + n[0] * 0.14, x0 + n[0] * 0.34), x2 = clamp(wide(a[2] - 0.5) + gap + 0.004, x1 + n[1] * 0.02, x1 + n[1] * 0.2);
      const e = [g * x1, a[1] - 0.012, a[2] - Math.sqrt(n[0] ** 2 - (x1 - x0) ** 2)];
      return [a, e, [g * x2, e[1] - 0.05, e[2] - Math.sqrt(n[1] ** 2 - (x2 - x1) ** 2 - 0.05 ** 2)]];
    });
  }
  const body = bodyShape(base, B, { stance, arms: arms && arms.map((l) => l.map((q) => [q[0], q[1], q[2] - sole])) });
  const bodyBend = (x, y, z, l) => { const p = body.bend(x, y, z, l); p[2] += sole; return p; };
  const armAxis = body.arms.map((l) => l.map((q) => [q[0], q[1], lift(q[2])])), skinP = place(base, bodyBend);
  const bodyPoints = (keep) => { const list = []; for (let i = 0; i < base.nv; i++) if (keep(base.tag[i * 4 + 3], i)) list.push([skinP[i * 3], skinP[i * 3 + 1], skinP[i * 3 + 2]]); return list; };
  const armTube = [0, 1].map((s) => limbTube(bodyPoints((l) => l && (l > 127.5 ? 1 : 0) === s), armAxis[s]));
  const reach = body.wrist[0] + 0.055; // de l'épaule au poignet
  // 3. Les manches de chaque couche, enfilées sur le même axe
  for (const p of over) {
    if (!p.solid) { p.P = p.flat; continue; }
    const goals = arms.map((l, s) => (p === lead ? [l[0], along(l, 0.3), along(l, 0.57)] : p.m.court || !sleeved ? armAxis[s] : arms[s]));
    p.to = p.axes.map((l, s) => {
      const goal = goals[s], len = [far(l[0], l[1]), far(l[1], l[2])], gap = p === lead ? 0 : Math.max(0, goal[0][2] - l[0][2]); // une manche tombante part de plus bas sur le bras
      // une manche plus longue que le bras s'arrête sur la main : le tissu en trop fait des plis
      const start = far(armAxis[s][0], along(goal, gap)), room = p.m.court ? 9 : Math.max(0.3, reach - start + 0.03), f = Math.min(1, room / (len[0] + len[1]));
      return [along(goal, gap), along(goal, gap + len[0] * f), along(goal, gap + (len[0] + len[1]) * f)];
    });
    const go = p.axes.map((l, s) => rebone(l, p.to[s], true)), { m } = p;
    p.arm = [0, 1].map((s) => sleeveOf(m, p.flat, p.axes[s], s)); p.P = p.flat.slice();
    for (let i = 0; i < m.nv; i++) {
      const l = m.tag[i * 4 + 3];
      if (!l) continue;
      // la couture de l'emmanchure ne bouge pas ; la manche tourne juste après elle
      const s = l > 127.5 ? 1 : 0, w = step(0, m.court ? 0.07 : 0.15, p.arm[s].from(i)), q = [p.flat[i * 3], p.flat[i * 3 + 1], p.flat[i * 3 + 2]];
      if (w > 0) go[s](q, (l - (s ? 129 : 1)) / 126).forEach((v, c) => { p.P[i * 3 + c] = lerp(q[c], v, w); });
    }
  }
  // 4. Le pantalon : la fourche sous le bassin, puis chaque jambe tombe sur sa chaussure
  const shoes = on.shoes && placeShoes(on.shoes, B, stance);
  const soil = [-1, 1].map((g, s) => ground(shoes ? shoes.points[s] : bodyPoints((l, i) => !l && skinP[i * 3] * g > 0 && skinP[i * 3 + 2] < 0.14), g * stance));
  let legLow = null;
  if (on.bottom) {
    const p = on.bottom, fork = lift(rest.crotch) - 0.01;
    if (p.solid) {
      const dz = fork - p.fit(0, 0, p.marks.fork)[2], top = p.fit(0, 0, p.marks.top)[2] + dz, dy = 0.004;
      const seat = (x, y, z, l) => { const q = p.fit(x, y, z, l); q[2] += dz; q[1] += dy + 0.012 * step(0.5, 0.1, q[2]); return q; }, end = p.fit(0, 0, p.marks.low)[2] + dz;
      // la ceinture serre la taille : le tissu en trop se répartit en dessous
      const belt = flatWidth(p, seat, top - 0.03), waist = body.zAt ? (B.waist / 100) * 1.045 : 0, tight = belt > waist && waist ? waist / belt : 1;
      yield;
      p.P = place(p.m, (x, y, z, l) => { const q = seat(x, y, z, l), c = lerp(1, tight, step(top - 0.16, top - 0.02, q[2])); q[0] *= c; q[1] = dy + (q[1] - dy) * c; return q; });
      p.loose = new Float32Array(p.m.nv); p.top = top;
      const sign = [pieces.bottom.m, pieces.shoes?.m, JSON.stringify([B, p.want, tuck])], had = memo?.legs;
      if (had && had.sign.every((v, i) => v === sign[i])) { p.P = had.P; p.loose = had.loose; legLow = had.low; } else {
        legLow = dropLegs(p, fork, end, body, skinP, base, soil, lift, bodyPoints);
        if (memo) memo.legs = { sign, P: p.P, loose: p.loose, low: legLow };
      }
      yield;
    } else { const h = p.fit(0, 0, p.m.hi[2])[2], top = lift(body.crotch) + (p.want.rise || 27) / 100; p.P = place(p.m, (x, y, z) => { const q = p.fit(x, y, z); q[2] += top - h; return q; }); p.top = top; legLow = top - 2 * h; }
  }
  const height = body.height + sole, half = height / 2;
  // 5. Les couches s'emboîtent
  const yc = (z) => lerp(body.chestY, body.neckY, step(topZ - 0.14, topZ - 0.01, z)), pants = on.bottom && shellOf(on.bottom.m, on.bottom.P, yc), tucked = tuck && over.length === 1 && on.bottom?.solid;
  const chest = shellOf(base, skinP, yc), pit = topZ - 0.27;
  const neckR = (a) => { let r = 0; for (let z = topZ + 0.045; z < topZ + 0.09; z += STEP) r = Math.max(r, chest.at(z, a)); return r; };
  const shirt = over.findIndex((p, i) => p.solid && p.key === 'top' && collared(p.item) && over[i + 1]?.key === 'knit' && over[i + 1].solid); // un col de chemise sous un pull
  over.forEach((p, i) => { if (p.solid) collar(p, (a) => neckR(a) + 0.005 + 0.004 * i + (shirt >= 0 && i > shirt ? (open.col && i > shirt + 1 ? 0.009 : 0.003) : 0), yc, topZ); });
  if (shirt >= 0) { over[shirt].rest = over[shirt].P.slice(); if ([shirt, shirt + 1].every((i) => neckline(over[i].m, over[i].P, yc))) can.col = 'flip'; }
  const peek = (a) => lerp(open.col ? 0.009 : 0.016, 0.011, step(-0.6, 0.4, Math.sin(a))); // ce qui dépasse de l'encolure : un bon centimètre, un peu plus devant
  // un devant ouvert s'écarte du milieu ; le tissu garde sa largeur, c'est la chute qui le replie
  for (const p of over) if (p.solid && p.how && p.open) part(p, topZ, yc);
  const live = over.map(() => false); // ce qui se voit vraiment : la couche du dessus, et celle qu'un devant ouvert découvre
  for (let i = over.length - 1; i >= 0; i--) live[i] = over[i].solid && (i === over.length - 1 || (live[i + 1] && over[i + 1].how === 'full' && over[i + 1].open));
  const buried = (i) => over.slice(i + 1).some((o) => !o.solid); // sous une photo gonflée, rien ne se voit
  for (let i = over.length - 2; i >= 0; i--) if (live[i]) tuckIn(over[i], over[i + 1], { yc, topZ, above: pit - 0.02, sleeved, show: i === shirt ? peek : null });
  const shells = [];
  for (const [i, p] of over.entries()) {
    p.loose ||= new Float32Array(p.m.nv);
    if (!live[i]) continue;
    yield;
    const inner = [chest, tucked ? null : pants, ...over.slice(0, i).filter((_, n) => live[n]).map((_, n) => shells[n])].filter(Boolean), ease = 0.006 + 0.002 * i;
    if (tucked) { for (let v = 0; v < p.m.nv; v++) { const z = p.P[v * 3 + 2], c = yc(z), y = p.P[v * 3 + 1] - c, r = Math.hypot(p.P[v * 3], y), w = pants.at(Math.min(z, on.bottom.top - 0.01), Math.atan2(y, p.P[v * 3])) - 0.006, k = step(on.bottom.top + 0.09, on.bottom.top, z); if (!p.m.tag[v * 4 + 3] && k > 0 && r > w) { const g = lerp(1, w / r, k); p.P[v * 3] *= g; p.P[v * 3 + 1] = c + y * g; } } } else dropBody(p, { yc, topZ, pit, inner, ease, armTube, under: i < over.length - 1 });
    shells[i] = shellOf(p.m, p.P, yc);
    yield;
    dropSleeves(p, { armTube, body: shells[i], yc, layers: i });
  }
  yield;
  for (let i = over.length - 2; i >= 0; i--) if (!live[i] && over[i].solid && over[i + 1].solid) { tuckIn(over[i], over[i + 1], { yc, topZ, above: -9, sleeved, show: i === shirt ? peek : null }); shells[i] = shellOf(over[i].m, over[i].P, yc); }
  // une fois tout tombé, le poignet du dessous reste dans celui du dessus : il en dépasse au bout, jamais sur le côté
  for (let i = over.length - 2; i >= 0; i--) {
    const p = over[i], o = over[i + 1];
    if (!p.solid || !o.solid || p.m.court || o.m.court) continue;
    for (const s of [0, 1]) {
      const mine = (m, v) => m.tag[v * 4 + 3] && (m.tag[v * 4 + 3] > 127.5 ? 1 : 0) === s, list = []; for (let v = 0; v < o.m.nv; v++) if (o.m.tag[v * 4] < 2 && mine(o.m, v)) list.push([o.P[v * 3], o.P[v * 3 + 1], o.P[v * 3 + 2]]);
      const tube = limbTube(list, o.to[s], 20), q = [0, 0, 0];
      for (let v = 0; v < p.m.nv; v++) if (mine(p.m, v)) { for (let c = 0; c < 3; c++) q[c] = p.P[v * 3 + c]; tube.hold(q, 0.005, tube.end - 0.2); for (let c = 0; c < 3; c++) p.P[v * 3 + c] = q[c]; }
    }
  }
  // 6. Ce qui se voit, et ce qui passe derrière
  const veils = over.map((p, i) => (p.solid && !buried(i) ? (shells[i] ||= shellOf(p.m, p.P, yc)).veil() : null)), parts = [];
  const hide = (from) => (x, y, z) => { const a = Math.atan2(y - yc(z), x); let v = 0; for (let i = from; i < over.length; i++) if (veils[i]) v = Math.max(v, veils[i](z, a)); else if (!over[i].solid) v = Math.max(v, z > topZ - 0.02 || Math.hypot(x, y) > 0.3 ? 0 : 1); return v; };
  const beyond = (P, i, u) => { const n = far(u[1], u[2]); return ((P[i * 3] - u[2][0]) * (u[2][0] - u[1][0]) + (P[i * 3 + 1] - u[2][1]) * (u[2][1] - u[1][1]) + (P[i * 3 + 2] - u[2][2]) * (u[2][2] - u[1][2])) / n; };
  over.forEach((p, i) => {
    if (buried(i)) return;
    const m = p.m, keep = new Uint8Array(m.nv), deep = new Float32Array(m.nv), cover = hide(i + 1), o = over[i + 1], last = !o;
    for (let v = 0; v < m.nv; v++) {
      const t = m.tag[v * 4], l = m.tag[v * 4 + 3], z = p.P[v * 3 + 2];
      if (p.solid && t === 5) continue; // la doublure qui ferme le dedans : ici, il y a quelqu'un dedans
      if (tucked && z < on.bottom.top - 0.03) continue;
      if (last) { keep[v] = 1; continue; }
      if (l) {
        if (o.m.court) { keep[v] = p.m.court ? 0 : 1; continue; }
        if (p.m.court) continue;
        const b = beyond(p.P, v, o.to[l > 127.5 ? 1 : 0]); keep[v] = b > -0.03 ? 1 : 0; deep[v] = 1 - step(-0.004, 0.012, b); continue;
      }
      const c = cover(p.P[v * 3], p.P[v * 3 + 1], z) * (o.solid ? 1 - 0.8 * step(topZ - 0.07, topZ - 0.045, z) : 1); keep[v] = c < 0.995 ? 1 : 0; deep[v] = step(0.25, 0.75, c); // dans le col du dessus, tout est à sa vraie place
    }
    parts.push({ key: p.key, m: pack(m, p.P, half, keep, deep, p.loose) });
  });
  if (shirt >= 0 && open.col && !buried(shirt + 1)) { // le col sorti, posé sur le pull : dessiné juste après lui, avant la veste qui le couvre
    const up = shirt + 2, lap = over[up]?.solid ? shells[up] : null, cap = lap && ((z, a) => { const w = z < lap.rim(a) ? lap.at(z, a) : 0; return w ? w - 0.006 : 9; }), leaf = turnOut(over[shirt], over[shirt + 1].m, over[shirt + 1].P, yc, topZ - 0.11, cap);
    if (leaf) {
      const cover = hide(up), n = leaf.m.nv, keep = new Uint8Array(n), deep = new Float32Array(n);
      for (let v = 0; v < n; v++) { const c = cover(leaf.P[v * 3], leaf.P[v * 3 + 1], leaf.P[v * 3 + 2]) * (1 - 0.8 * step(topZ - 0.07, topZ - 0.045, leaf.P[v * 3 + 2])); keep[v] = c < 0.995 ? 1 : 0; deep[v] = step(0.25, 0.75, c); }
      const m = pack(leaf.m, leaf.P, half, keep, deep), was = pack(leaf.m, leaf.up, half, keep, deep), at = parts.findIndex((p) => p.key === 'knit') + 1;
      parts.splice(at, 0, { key: 'ombre', m: pack(leaf.shade.m, leaf.shade.P, half, keep, new Float32Array(n).fill(1)), shade: 0.34 }, { key: 'col', m, from: { pos: was.pos, E: was.E, idx: was.idx } });
    }
  }
  if (on.bottom) {
    const p = on.bottom, cover = hide(0), keep = new Uint8Array(p.m.nv).fill(1), deep = new Float32Array(p.m.nv);
    if (!tucked && over.length) for (let v = 0; v < p.m.nv; v++) { const c = cover(p.P[v * 3], p.P[v * 3 + 1], p.P[v * 3 + 2]); keep[v] = c < 0.995 ? 1 : 0; deep[v] = step(0.2, 0.7, c); }
    if (p.solid) for (let v = 0; v < p.m.nv; v++) if (p.m.tag[v * 4] === 5) keep[v] = 0;
    parts.push({ key: 'bottom', m: pack(p.m, p.P, half, keep, deep, p.loose) });
  }
  if (shoes) for (const m of shoes.models) parts.push({ key: 'shoes', m: reshape(m, (x, y, z) => [x, y, z - half]) });
  // 7. Du corps, on ne garde que ce qui se voit : la tête, le cou, les mains, les avant-bras, les chevilles
  {
    const neck = over.filter((p, i) => p.solid && !buried(i)), throat = neck.length ? throatOf(neck, yc, topZ - 0.045, topZ + 0.12) : null;
    const cover = hide(0), keep = new Uint8Array(base.nv), deep = new Float32Array(base.nv), flatTop = over.some((p) => !p.solid), ends = [0, 1].map((s) => over.filter((p) => p.solid).map((p) => p.to[s]));
    const bare = !shoes || legLow > 0.09; // la cheville se voit : le pantalon s'arrête au-dessus de la chaussure
    for (let v = 0; v < base.nv; v++) {
      const l = base.tag[v * 4 + 3], q = [skinP[v * 3], skinP[v * 3 + 1], skinP[v * 3 + 2]];
      if (!l && throat && q[2] > topZ - 0.2 && q[2] < topZ + 0.15) { // le cou passe dans l'encolure la plus serrée
        const c = yc(q[2]), y = q[1] - c, r = Math.hypot(q[0], y), a = Math.atan2(y, q[0]), room = lerp(throat.at(a) - 0.004, lerp(Math.min(r, neckR(a)), r, step(topZ + 0.055, topZ + 0.1, q[2])) /* plus haut, c'est déjà la tête */, step(throat.top(a) - 0.015, topZ + 0.1, q[2]));
        const soft = clamp(0.5 + (r - room) / 0.03) /* un arrondi, pas une arête */, goal = Math.min(r, lerp(r, lerp(r, room, soft) - 0.015 * soft * (1 - soft), step(topZ - 0.13, topZ - 0.05, q[2])));
        if (r > goal) { q[0] *= goal / r; q[1] = c + (y * goal) / r; }
        q[2] -= Math.max(0, r - goal) * 1.3 * (1 - step(topZ + 0.055, topZ + 0.1, q[2])); // la pente de l'épaule descend le long du cou, sans se replier : le bord reste net sous le tissu
        for (let c2 = 0; c2 < 3; c2++) skinP[v * 3 + c2] = q[c2];
      }
      if (l) {
        const s = l > 127.5 ? 1 : 0, t = (l - (s ? 129 : 1)) / 126, b = ends[s].length ? Math.min(...ends[s].map((u) => beyond(skinP, v, u))) : 9;
        keep[v] = !over.length || (!flatTop && t > 0.03 && b > (sleeved ? -0.1 : -0.17)) ? 1 : 0; deep[v] = sleeved ? Math.max(1 - step(-0.06, -0.03, b), 0.2 * (1 - step(0.02, 0.05, b))) : Math.max(1 - step(-0.15, -0.11, b), 0.1 * (1 - step(-0.02, 0.02, b))); continue; // juste au bord, la manche longue passe encore devant ; une manche courte laisse voir le bras entrer dedans
      }
      if (q[2] < lift(rest.crotch) + 0.05) {
        if (shoes && (q[2] < 0.11 || (q[2] < 0.16 && q[1] < body.legs[1][2][1] - 0.055))) continue;
        keep[v] = !on.bottom || q[2] < legLow + (bare ? 0.06 : 0.02) ? 1 : 0; deep[v] = on.bottom ? step(legLow - 0.01, legLow + 0.02, q[2]) * 0.3 : 0; continue;
      }
      const c = cover(...q); keep[v] = !over.length || c < 0.995 || (throat && q[2] > topZ - 0.14) ? 1 : 0; deep[v] = step(0.25, 0.75, c) * (throat ? 1 - 0.82 * step(topZ - (neck.length > 1 ? 0.07 : 0.13), topZ - (neck.length > 1 ? 0.045 : 0.09), q[2]) : 1); // le bas du cou est gardé en entier, à peine derrière le col : il ferme l'encolure
      if (on.bottom && q[2] < on.bottom.top) keep[v] = 0;
    }
    parts.push({ key: 'body', m: pack(over.length ? closeArms(base, skinP, armAxis) : base, skinP, half, keep, deep, null, over.length > 0) });
  }
  // de combien chaque couche passe derrière celle qui la couvre, là où elle la couvre
  const SINK = { outer: 0, knit: 0.07, col: 0.05, ombre: -0.005, top: 0.13, body: 0.17, bottom: 0.18, shoes: 0.006 };
  for (const p of parts) { p.sink = SINK[p.key]; p.hole = p.key === 'body' || p.key === 'shoes' ? 0 : 0.35; p.fold = p.key === 'bottom' ? 0.85 : on[p.key]?.how === 'full' && on[p.key].open ? 1.5 : 0.5; } // ce qu'on voit du dedans : un pli dans l'ombre, ou la doublure d'une veste ouverte
  return { height, half, sole, parts, body, can };
}

/** Le milieu d'un bas de jambe, depuis l'axe du corps (m) : c'est là que se place le pied. */
function hemCenter(p) {
  let lo = 9, hi = -9; const k = p.m.E / S;
  for (let i = 0; i < p.m.nv; i++) { if (p.m.tag[i * 4] > 1 || p.m.pos[i * 3] <= 0 || p.m.pos[i * 3 + 2] * k > p.marks.low + 0.06) continue; const x = p.fit(p.m.pos[i * 3] * k, p.m.pos[i * 3 + 1] * k, p.m.pos[i * 3 + 2] * k, p.m.tag[i * 4 + 3])[0]; lo = Math.min(lo, x); hi = Math.max(hi, x); }
  return hi > lo ? (lo + hi) / 2 : p.axes[1][2][0];
}

/** Écarte les deux pans d'un devant ouvert, du cou à l'ourlet (ou au bas du zip). */
function part(p, topZ, yc) {
  const { m, P, side } = p, k = m.E / S, full = p.how === 'full', rows = 80, zc = (z) => clamp(Math.floor((topZ + 0.1 - z) / 0.01), 0, rows - 1);
  // là où passent déjà les bords : sous le col, ils se touchent ; plus haut, l'encolure les sépare
  const edge = [new Float32Array(rows).fill(9), new Float32Array(rows).fill(9)], front = (i) => m.tag[i * 4] === 0 && !m.tag[i * 4 + 3];
  for (let i = 0; i < m.nv; i++) if (front(i) && !past(m, i) && P[i * 3 + 1] < yc(P[i * 3 + 2]) + 0.01) { const r = zc(P[i * 3 + 2]), s = side[i] > 0 ? 1 : 0; edge[s][r] = Math.min(edge[s][r], Math.abs(P[i * 3])); }
  for (const e of edge) { for (let r = 0; r < rows; r++) if (e[r] > 8) e[r] = r ? e[r - 1] : Math.min(0.06, e.find((v) => v < 8) ?? 0.06); for (let n = 0; n < 4; n++) { const c = e.slice(); for (let r = 1; r < rows - 1; r++) e[r] = (c[r - 1] + 2 * c[r] + c[r + 1]) / 4; } }
  const own = (v) => p.seat(0, 0, v, 0, 0)[2], vee = own(p.vee), low = full ? own(p.marks.low) : own(p.zip);
  // la demi-ouverture voulue
  const gap = full ? (z) => lerp(0.06, 0.085, step(topZ - 0.12, low, z)) : (z) => 0.05 * clamp((z - low) / Math.max(0.05, vee - low)) ** 0.8;
  const wide = full ? 0.21 : 0.13;
  for (let i = 0; i < m.nv; i++) {
    if (!front(i)) continue;
    const z = P[i * 3 + 2], x = P[i * 3], s = side[i] > 0 ? 1 : 0, g = s ? 1 : -1, u = clamp((topZ + 0.1 - z) / 0.01 - 0.5, 0, rows - 1.01), r = Math.floor(u), e = lerp(edge[s][r], edge[s][r + 1], u - r), a = Math.abs(x), t = clamp((a - e) / Math.max(0.05, wide - e));
    const free = full ? 1 : 1 - step(topZ - 0.03, topZ + 0.03, z); // un col montant s'ouvre jusqu'en haut
    const d = Math.max(Math.max(0, gap(z) - e) * free * (1 - t) ** 1.25, full ? (gap(z) - 0.003 + a * 0.1 - a) * (1 - step(-0.05, -0.02, P[i * 3 + 1] - yc(z))) : 0);
    if (d <= 0) continue;
    P[i * 3] = x + g * d;
    // le tissu tourne autour du buste : en s'écartant, il recule un peu
    const c = yc(z), y = P[i * 3 + 1] - c, R = Math.hypot(x, y);
    if (y < 0) P[i * 3 + 1] = c - Math.sqrt(Math.max(0, R * R - P[i * 3] ** 2)) * 0.55 + y * 0.45;
  }
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Le bas d'un haut : tenu par les épaules, il pend de la poitrine et des omoplates, et se pose sur ce qu'il y a dessous. */
function dropBody(p, { yc, topZ, pit, inner, ease, armTube, under }) {
  const { m, P } = p, open = p.how === 'full' && p.open, z0 = open ? topZ - 0.075 : pit + 0.02, N = 96, low = new Float32Array(N).fill(9);
  const turn = (i, Q) => ((Math.atan2(Q[i * 3 + 1] - yc(Q[i * 3 + 2]), Q[i * 3]) + TAU / 4) / TAU + 1) % 1; // 0 : le milieu du devant
  const own = p.flat, at = new Float32Array(m.nv);
  for (let i = 0; i < m.nv; i++) {
    let u = turn(i, own);
    if (open) { if (p.side[i] > 0 && m.tag[i * 4] === 0 && u > 0.5) u = 0; if (p.side[i] < 0 && m.tag[i * 4] === 0 && u < 0.5) u = 1; }
    at[i] = u;
    if (m.tag[i * 4] < 2 && !m.tag[i * 4 + 3]) { const a = Math.min(N - 1, Math.floor(u * N)); low[a] = Math.min(low[a], P[i * 3 + 2]); }
  }
  for (let n = 0; n < 6; n++) { const c = low.slice(); for (let a = 0; a < N; a++) if (c[a] > 8) low[a] = Math.min(c[(a + 1) % N], c[(a + N - 1) % N]); }
  for (let n = 0; n < 2; n++) { const c = low.slice(); for (let a = 0; a < N; a++) low[a] = (c[(a + N - 1) % N] + 2 * c[a] + c[(a + 1) % N]) / 4; }
  const end = (u) => { const v = u * N - 0.5, i = Math.floor(v), f = v - i; return lerp(low[((i % N) + N) % N], low[(((i + 1) % N) + N) % N], f); };
  const r = Math.max(8, Math.round((z0 - Math.min(...low)) / 0.018));
  hang(m, P, under ? mix(p.flat, P, 0.8) : p.flat, { // serré dans une veste, le tissu en trop se répartit tout autour : pas de gros pli au milieu
    n: 64, r, ring: !open, loose: p.loose, amount: 0.45, steps: 130,
    uv: (i) => { if (m.tag[i * 4 + 3] || m.tag[i * 4] === 6 || m.tag[i * 4] === 2) return null; const z = own[i * 3 + 2], v = (z0 - z) / (z0 - end(at[i])); return v < -0.2 ? null : [at[i], v]; },
    hold: (u, v) => {
      const z = z0 - v * (z0 - end(u)), f = Math.min(u, 1 - u) * 360; // degrés depuis le milieu du devant
      const high = step(pit - 0.03, pit + 0.01, z);
      if (!open) return v === 0 ? 1 : high > 0.99 ? 1 : high * 0.9;
      const free = 1 - step(48, 66, f), up = high * (1 - free * step(z0, z0 - 0.06, z));
      const rim = f < 1 ? 0.16 : f < 7 ? 0.05 : 0; // le bord s'écarte de lui-même, mais garde à peu près sa place
      return v === 0 || up > 0.99 ? 1 : Math.max(up * 0.9, rim);
    },
    push: (q) => {
      let hit = 0;
      const c = yc(q[2]), y = q[1] - c, d = Math.sqrt(q[0] * q[0] + y * y) || 1e-9, a = Math.atan2(y, q[0]);
      let w = 0; for (const s of inner) w = Math.max(w, s.at(q[2], a));
      if (w && d < w + ease) { const g = Math.min((w + ease) / d, 1 + 0.02 / d); q[0] *= g; q[1] = c + y * g; hit = 1; }
      // le bras, le long du corps, creuse le côté du vêtement
      const s = q[0] > 0 ? 1 : 0, x = q[0], yy = q[1]; if (armTube[s].push(q, 0.016, 0.16)) { const k = 0.7; q[0] = lerp(x, q[0], k); q[1] = lerp(yy, q[1], k); hit = 1; }
      return hit;
    },
  });
}

/**
 * Une manche à plat : pour chaque point, sa place autour du bras (tour, de 0 à 1) et depuis l'emmanchure (mètres).
 * L'emmanchure est en biais : sous le bras, la manche commence bien plus loin qu'à l'épaule.
 */
function sleeveOf(m, flat, l, s) {
  const a = l[0], n = far(l[0], l[2]) || 1e-9, d = [0, 1, 2].map((i) => (l[2][i] - a[i]) / n), up = [-d[0] * d[2], -d[1] * d[2], 1 - d[2] * d[2]], ul = Math.hypot(...up) || 1, N = 32, R = 24;
  up.forEach((v, i) => { up[i] = v / ul; });
  const side = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]], mine = (i) => { const t = m.tag[i * 4 + 3]; return t && (t > 127.5 ? 1 : 0) === s; };
  const on = (i, e) => (flat[i * 3] - a[0]) * e[0] + (flat[i * 3 + 1] - a[1]) * e[1] + (flat[i * 3 + 2] - a[2]) * e[2], row = (t) => clamp(Math.round((t / n) * (R - 1)), 0, R - 1);
  // l'axe court dans la manche, pas forcément en son centre : on le recentre, tranche par tranche
  const box = Array.from({ length: R }, () => [9, -9, 9, -9]), T = new Float32Array(m.nv), U = new Float32Array(m.nv).fill(NaN);
  for (let i = 0; i < m.nv; i++) if (mine(i)) { T[i] = on(i, d); if (m.tag[i * 4] < 2) { const c = box[row(T[i])], x = on(i, up), y = on(i, side); c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); c[2] = Math.min(c[2], y); c[3] = Math.max(c[3], y); } }
  let mid = box.map((c) => (c[1] > c[0] ? [(c[0] + c[1]) / 2, (c[2] + c[3]) / 2] : null)); const first = mid.find(Boolean) || [0, 0]; mid.forEach((c, j) => { if (!c) mid[j] = mid[j - 1] || first; });
  for (let k = 0; k < 2; k++) mid = mid.map((c, j) => c.map((v, e) => (mid[Math.max(0, j - 1)][e] + 2 * v + mid[Math.min(R - 1, j + 1)][e]) / 4));
  const cell = (u) => Math.floor(u * N) % N, end = new Float32Array(N), seam = new Float32Array(N).fill(-9);
  for (let i = 0; i < m.nv; i++) if (mine(i)) { const c = mid[row(T[i])]; U[i] = (Math.atan2(on(i, side) - c[1], on(i, up) - c[0]) / TAU + 1) % 1; if (m.tag[i * 4] < 2) end[cell(U[i])] = Math.max(end[cell(U[i])], T[i]); }
  for (let f = 0; f < m.nf * 3; f += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0], [1, 0], [2, 1], [0, 2]]) { const i = m.idx[f + x], j = m.idx[f + y]; if (mine(i) && !m.tag[j * 4 + 3] && m.tag[i * 4] < 2) seam[cell(U[i])] = Math.max(seam[cell(U[i])], T[i]); }
  const long = Math.max(...end), fill = (list, bad) => { for (let k = 0; k < N; k++) { const c = list.slice(); for (let e = 0; e < N; e++) if (bad(c[e])) { const p = c[(e + 1) % N], q = c[(e + N - 1) % N]; list[e] = bad(p) ? q : bad(q) ? p : (p + q) / 2; } } for (let k = 0; k < 2; k++) { const c = list.slice(); for (let e = 0; e < N; e++) list[e] = (c[(e + N - 1) % N] + 2 * c[e] + c[(e + 1) % N]) / 4; } };
  fill(end, (v) => v < long * 0.6); fill(seam, (v) => v < -8);
  for (let e = 0; e < N; e++) seam[e] = clamp(seam[e], -0.06, end[e] - 0.05);
  const ring = (list, u) => { const v = u * N - 0.5, i = Math.floor(v), f = v - i; return lerp(list[((i % N) + N) % N], list[(((i + 1) % N) + N) % N], f); };
  return {
    long: Math.max(...end.map((v, e) => v - seam[e])),
    /** La distance depuis l'emmanchure. */
    from: (i) => T[i] - ring(seam, U[i]),
    /** [tour, descente de 0 (emmanchure) à 1 (poignet)], ou null si ce point n'est pas de cette manche. */
    uv: (i) => { const u = U[i]; if (!(u === u)) return null; const z = ring(seam, u); return [u, (T[i] - z) / (ring(end, u) - z)]; },
  };
}

/** Les manches : tenues par l'emmanchure, elles tombent sur le bras. */
function dropSleeves(p, { armTube, body, yc, layers }) {
  const { m, P, flat } = p, short = !!m.court;
  for (const s of [0, 1]) hang(m, P, flat, {
    n: 26, r: Math.max(9, Math.round(p.arm[s].long / (short ? 0.014 : 0.018))), loose: p.loose, amount: short ? 0.5 : 0.3, steps: 130, uv: p.arm[s].uv,
    hold: (u, v) => (v === 0 ? 1 : Math.max(0.9 * (1 - step(0, short ? 0.3 : 0.18, v)), !short && v > 0.94 ? 0.4 : 0)),
    push: (q) => {
      let hit = armTube[s].push(q, 0.005 + 0.004 * layers);
      const c = yc(q[2]), y = q[1] - c, e = Math.hypot(q[0], y), w = body.at(q[2], Math.atan2(y, q[0]));
      if (w && e < w - 0.012 && e > 0.05) { const g = Math.min((w - 0.012) / e, 1 + 0.004 / e); q[0] *= g; q[1] = c + y * g; hit = 1; }
      return hit;
    },
  });
}

/** Les deux jambes d'un pantalon tombent : sur la jambe, sur la chaussure, jusqu'au sol. Renvoie la hauteur de l'ourlet, au plus bas. */
function dropLegs(p, fork, end, body, skinP, base, soil, lift, bodyPoints) {
  const { m, P } = p, flat = P.slice(), z0 = fork - 0.05; let least = 9;
  for (const s of [0, 1]) {
    const g = s ? 1 : -1, N = 40, mine = (i) => P[i * 3] * g > 0 && flat[i * 3 + 2] < z0 + 0.03, rows = 48, box = Array.from({ length: rows }, () => [9, -9, 9, -9]), row = (z) => clamp(Math.floor(((z0 - z) / (z0 - end)) * (rows - 1)), 0, rows - 1);
    for (let i = 0; i < m.nv; i++) if (m.tag[i * 4] < 2 && mine(i)) { const b = box[row(flat[i * 3 + 2])]; b[0] = Math.min(b[0], flat[i * 3]); b[1] = Math.max(b[1], flat[i * 3]); b[2] = Math.min(b[2], flat[i * 3 + 1]); b[3] = Math.max(b[3], flat[i * 3 + 1]); }
    for (let j = 1; j < rows; j++) if (box[j][0] > 8) box[j] = box[j - 1];
    let mid = box.map((b) => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2]); for (let n = 0; n < 3; n++) mid = mid.map((c, j) => c.map((v, k) => (mid[Math.max(0, j - 1)][k] + 2 * v + mid[Math.min(rows - 1, j + 1)][k]) / 4));
    const at = (z) => { const u = clamp(((z0 - z) / (z0 - end)) * (rows - 1), 0, rows - 1.01), j = Math.floor(u); return [0, 1].map((k) => lerp(mid[j][k], mid[j + 1][k], u - j)); };
    const ang = new Float32Array(m.nv), low = new Float32Array(N).fill(9);
    for (let i = 0; i < m.nv; i++) if (mine(i)) { const c = at(flat[i * 3 + 2]); ang[i] = (Math.atan2(flat[i * 3 + 1] - c[1], flat[i * 3] - c[0]) / TAU + 1) % 1; if (m.tag[i * 4] < 2) { const k = Math.floor(ang[i] * N) % N; low[k] = Math.min(low[k], flat[i * 3 + 2]); } }
    for (let n = 0; n < 2; n++) { const c = low.slice(); for (let k = 0; k < N; k++) low[k] = (c[(k + N - 1) % N] + 2 * c[k] + c[(k + 1) % N]) / 4; }
    const ring = (list, u) => { const v = u * N - 0.5, i = Math.floor(v), f = v - i; return lerp(list[((i % N) + N) % N], list[(((i + 1) % N) + N) % N], f); };
    // le départ : l'ourlet déjà posé au-dessus de la chaussure, le tissu en trop tassé au-dessus
    const need = new Float32Array(N);
    for (let i = 0; i < m.nv; i++) if (m.tag[i * 4] < 2 && mine(i) && flat[i * 3 + 2] < end + 0.03) { const k = Math.floor(ang[i] * N) % N; need[k] = Math.max(need[k], Math.max(0.008, soil[s].at(flat[i * 3], flat[i * 3 + 1]) + 0.006) - flat[i * 3 + 2]); }
    for (let n = 0; n < 5; n++) { const c = need.slice(); for (let k = 0; k < N; k++) need[k] = Math.max(c[k] * 0.9, (c[(k + N - 1) % N] + 2 * c[k] + c[(k + 1) % N]) / 4); }
    for (let i = 0; i < m.nv; i++) if (mine(i)) { const t = clamp(1 - (flat[i * 3 + 2] - end) / 0.32); if (t > 0) { const d = ring(need, ang[i]), c = at(flat[i * 3 + 2]); P[i * 3 + 2] += d * t * t; const puffed = 1 + Math.min(0.06, d * 0.5) * Math.sin(Math.PI * t) * (1 + 0.4 * Math.sin(ang[i] * TAU * 2 + s)); P[i * 3] = c[0] + (P[i * 3] - c[0]) * puffed; P[i * 3 + 1] = c[1] + (P[i * 3 + 1] - c[1]) * puffed; } }
    const leg = limbTube(bodyPoints((l, i) => !l && skinP[i * 3] * g > 0.01 && skinP[i * 3 + 2] < z0 + 0.1 && skinP[i * 3 + 2] > 0.09), body.legs[s].map((q) => [q[0], q[1], lift(q[2])]));
    hang(m, P, flat, {
      n: N, r: 50, loose: p.loose, amount: 0.5, steps: 190,
      uv: (i) => { if (!mine(i)) return null; const z = flat[i * 3 + 2]; return [ang[i], (z0 - z) / (z0 - ring(low, ang[i]))]; },
      hold: (u, v) => (v === 0 ? 1 : 0.9 * (1 - step(0, 0.14, v))),
      push: (q) => {
        let hit = leg.push(q, 0.004);
        hit |= soil[s].push(q, 0.003);
        if (q[2] < 0.005) { q[2] = 0.005; hit = 1; }
        if (q[0] * g < 0.004) q[0] = g * 0.004;
        return hit;
      },
    });
    for (let i = 0; i < m.nv; i++) if (m.tag[i * 4] < 2 && mine(i)) least = Math.min(least, P[i * 3 + 2]);
  }
  return least;
}

/** Glisse une couche du dessous dans celle du dessus. above : au-dessous de cette hauteur, elle garde sa propre chute. */
function tuckIn(p, o, { yc, topZ, above, sleeved, show = null }) {
  const own = show && neckline(p.m, p.P, yc), brim = show && neckline(o.m, o.P, yc);
  if (own && brim) raise(p.m, p.P, yc, own, brim, show);
  const { m, P } = p, cover = shellOf(o.m, o.P, yc), coat = shellOf(m, P, yc), throat = throatOf([o], yc, topZ - 0.045, topZ + 0.12), lid = lidOf(o.m, o.P, topZ - 0.22);
  const cuffs = !m.court && !o.m.court && [0, 1].map((s) => ({ out: cuff(o.m, o.P, o.to[s], s), own: cuff(m, P, p.to[s], s) }));
  // un col rond reste sous le col de la veste, sur les côtés et derrière ; devant, il se voit dans l'ouverture
  const crew = !show && coat.rim(TAU / 4) < topZ + 0.024 && !/polo/i.test(p.item.type || '');
  for (let i = 0; i < m.nv; i++) {
    const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], l = m.tag[i * 4 + 3];
    if (l) {
      if (cuffs) { const s = l > 127.5 ? 1 : 0, c = cuffs[s], w = step(0.45, 0.86, (l - (s ? 129 : 1)) / 126), k = clamp((c.out.r - 0.004) / c.own.r, 0.45, 1); for (const n of [0, 1]) q[n] = lerp(q[n], c.out.c[n] + (q[n] - c.own.c[n]) * k, w); }
    } else if (q[2] > above - 0.06) {
      const c = yc(q[2]), v = q[1] - c, r = Math.hypot(q[0], v), a = Math.atan2(v, q[0]), end = cover.low(a), x = q[0], y = q[1];
      let goal;
      if (end < 8 && q[2] < end) { const w = cover.at(end + 0.012, a); goal = w ? w - 0.005 + (end - q[2]) * 0.06 : 9; } else {
        const w = cover.at(q[2], a), k = step(topZ - 0.11, topZ - 0.045, q[2]);
        goal = Math.min(w && q[2] < cover.rim(a) ? w - 0.005 : 9, lerp(r, throat ? throat.at(a) - 0.005 : r, k)); // en haut, son col passe dans celui du dessus
      }
      if (r > goal) { const k = goal / r; q[0] *= k; q[1] = c + v * k; }
      const rim = cover.rim(a), up = crew && rim > -8 ? q[2] - rim + 0.004 : 0;
      if (up > 0) q[2] -= up * step(0.4, 1, Math.min(Math.abs(a + TAU / 4), Math.abs(a - TAU * 0.75)));
      if (above > -8) { const w = step(above - 0.06, above, P[i * 3 + 2]); q[0] = lerp(x, q[0], w); q[1] = lerp(y, q[1], w); }
    }
    if (q[2] > topZ - 0.2 && !(brim && !l && q[2] > brim.z(Math.atan2(q[1] - yc(q[2]), q[0])) - 0.012)) q[2] = Math.min(q[2], lid(q[0], q[1]) - 0.006); // jamais plus haut que l'épaule de la couche du dessus
    P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2];
  }
}

/** Les longueurs dessinées. Deux vraies mesures se montrent telles quelles ; si l'une n'est qu'estimée, rien ne prouve que la couche du dessous dépasse : on ne l'invente pas. */
export function drawnLengths(sheets, keys) {
  const l = sheets.map((s) => s.length), gap = (i) => (keys[i] === 'top' ? -1.5 : 1.5); // un t-shirt reste caché, une maille peut se voir un peu sous un blouson
  for (let i = 1; i < l.length; i++) if (sheets[i - 1].real.length && !sheets[i].real.length) l[i] = Math.max(l[i], Math.min(l[i] + 5, l[i - 1] - gap(i - 1)));
  for (let i = l.length - 2; i >= 0; i--) if (!sheets[i].real.length) l[i] = Math.min(l[i], l[i + 1] + gap(i));
  return Object.fromEntries(keys.map((k, i) => [k, l[i]]));
}

/** Largeur à plat (m) d'une pièce posée, à une hauteur donnée. */
function flatWidth(p, bend, z) {
  const k = p.m.E / S; let lo = 9, hi = -9, fr = 9, ba = -9;
  for (let i = 0; i < p.m.nv; i++) {
    if (p.m.tag[i * 4] > 1) continue;
    const q = bend(p.m.pos[i * 3] * k, p.m.pos[i * 3 + 1] * k, p.m.pos[i * 3 + 2] * k, p.m.tag[i * 4 + 3]);
    if (Math.abs(q[2] - z) < 0.012) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); fr = Math.min(fr, q[1]); ba = Math.max(ba, q[1]); }
  }
  if (hi < lo) return 0;
  const a = (hi - lo) / 2, b = (ba - fr) / 2; // périmètre d'une ellipse
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/** La paire, au bout des jambes : la même chaussure deux fois (un logo ne se lit pas à l'envers), pointes vers l'avant, à peine ouvertes. */
function placeShoes({ m }, B, stance) {
  const L = m.hi[0] - m.lo[0], goal = B.foot / 100 + 0.028, s = goal / L, models = [], points = [];
  const toe = toeSide(m), ankle = 0.018;
  for (const g of [-1, 1]) {
    // la pointe va vers l'avant (−y), ouverte de quelques degrés ; une simple photo s'ouvre plus : de face, on ne verrait que sa tranche
    const a = (toe > 0 ? -Math.PI / 2 : Math.PI / 2) + g * (m.photo ? 0.95 : 0.1), c = Math.cos(a), n = Math.sin(a), heel = ankle + 0.062;
    const bend = (x, y, z) => { const u = x * s - (toe > 0 ? m.lo[0] : m.hi[0]) * s, v = y * s; return [g * (stance - (m.photo ? 0 : 0.02)) + (u * c - v * n), heel + (u * n + v * c), (z - m.lo[2]) * s]; };
    const out = reshape(m, bend, null, (x, y, z) => [x * c - y * n, x * n + y * c, z]), k = out.E / S, list = [];
    for (let i = 0; i < out.nv; i++) list.push([out.pos[i * 3] * k, out.pos[i * 3 + 1] * k, out.pos[i * 3 + 2] * k]);
    models.push(out); points.push(list);
  }
  return { models, points };
}
/** De quel côté est la pointe : là où la chaussure est la plus basse. +1 : vers la droite. */
function toeSide(m) {
  const k = m.E / S, w = m.hi[0] - m.lo[0]; let l = -9, r = -9;
  for (let i = 0; i < m.nv; i++) { const x = m.pos[i * 3] * k, z = m.pos[i * 3 + 2] * k; if (x < m.lo[0] + w * 0.22) l = Math.max(l, z); if (x > m.hi[0] - w * 0.22) r = Math.max(r, z); }
  return r < l ? 1 : -1;
}
