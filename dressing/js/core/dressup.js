// Habille le mannequin : chaque pièce est mise à ses mesures, posée sur le corps, puis les couches s'emboîtent.
// Tout est ramené dans un seul repère (mètres, centré à mi-hauteur) : une seule rotation fait tourner la tenue entière.
// Ce qui est caché par une autre couche est retiré ; il n'en reste que ce qui se verrait : le col, le poignet, l'ourlet.
// Module pur (sans DOM), testé par tests/run.mjs. Dessin : ui/tryon3d.js.
import { clamp, lerp, smooth } from './closet.js';
import { fitting, measureModel, reshape } from './truesize.js';
import { along, bodyShape, rebone } from './mannequin.js';
import { sheetOf } from './drape.js';

const S = 32767, TAU = Math.PI * 2, A = 40, STEP = 0.02;
const step = (a, b, x) => smooth(clamp((x - a) / (b - a || 1e-9)));
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const LAYERS = ['top', 'knit', 'outer'];
/** Ce point est-il au-delà du bord du col ? La nappe continue un peu plus loin et se découpe au pixel près. */
const past = (m, i) => !m.plein && m.tag[i * 4 + 2] < 126;

/** La coque d'une pièce autour de l'axe du corps : pour chaque hauteur et chaque direction, le rayon le plus grand. */
function shellOf(m, bend, axis) {
  const k = m.E / S, rows = new Map(), low = new Float32Array(A).fill(9), high = new Float32Array(A).fill(-9), edge = new Float32Array(A), tops = Array.from({ length: A }, () => []);
  for (let i = 0; i < m.nv; i++) {
    const t = m.tag[i * 4], l = m.tag[i * 4 + 3];
    if (t > 1 || (l && m.genre !== 'bas') || past(m, i)) continue;
    const p = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, l, t), y = p[1] - axis(p[2]), r = Math.hypot(p[0], y), a = Math.floor((Math.atan2(y, p[0]) / TAU + 1) * A) % A, z = Math.floor(p[2] / STEP);
    if (!l && !m.plein && r < 0.045) continue; // le haut du col, là où le devant rejoint le dos : pas un bord d'encolure
    if (!rows.has(z)) rows.set(z, new Float32Array(A));
    const row = rows.get(z);
    row[a] = Math.max(row[a], r); low[a] = Math.min(low[a], p[2]); high[a] = Math.max(high[a], p[2]); tops[a].push(p[2], r);
  }
  // l'encolure : dans chaque direction, le point le plus haut, et le plus près du cou à cette hauteur
  for (let a = 0; a < A; a++) { let r = 9; for (let i = 0; i < tops[a].length; i += 2) if (tops[a][i] > high[a] - 0.012) r = Math.min(r, tops[a][i + 1]); edge[a] = r < 9 ? r : 0; }
  for (let n = 0; n < 2; n++) { const c = edge.slice(); for (let a = 0; a < A; a++) { const p = c[(a + A - 1) % A], q = c[(a + 1) % A]; if (p && q && c[a]) edge[a] = (p + 2 * c[a] + q) / 4; } }
  // les directions sans point prennent la moyenne de leurs voisines proches
  for (const row of rows.values()) for (let n = 0; n < 2; n++) { const c = row.slice(); for (let a = 0; a < A; a++) if (!c[a]) { const p = c[(a + A - 1) % A], q = c[(a + 1) % A]; row[a] = p && q ? (p + q) / 2 : p || q; } }
  const round = (list, a) => { const u = (a / TAU + 1) * A - 0.5, i = Math.floor(u), f = u - i, p = list[((i % A) + A) % A], q = list[(((i + 1) % A) + A) % A]; return [p, q, f]; };
  const ring = (z, a) => { const row = rows.get(z); if (!row) return 0; const [p, q, f] = round(row, a); return p && q ? lerp(p, q, f) : 0; };
  return {
    /** Rayon de la coque ; 0 : rien ici. */
    at(z, a) { const u = z / STEP - 0.5, i = Math.floor(u), f = u - i, p = ring(i, a), q = ring(i + 1, a); return p && q ? lerp(p, q, f) : p || q; },
    low(a) { const [p, q, f] = round(low, a); return p > 8 ? q : q > 8 ? p : lerp(p, q, f); },
    /** L'ouverture de l'encolure dans cette direction. */
    gap(a) { const [p, q, f] = round(edge, a); return p && q ? lerp(p, q, f) : p || q; },
    /** La hauteur du bord de l'encolure dans cette direction. */
    rim(a) { const [p, q, f] = round(high, a); return p < -8 ? q : q < -8 ? p : lerp(p, q, f); },
    /**
     * Glisse une couche du dessous (own : sa coque) dans celle-ci : (hauteur, direction, rayon) → nouveau rayon.
     * Sous le bord du col elle reste dans la coque ; au bord, elle passe juste dans l'ouverture ; plus haut elle retrouve sa forme.
     */
    slip(own, relax = 0.09) {
      return (z, a, r) => {
        const [zp, zq, f] = round(high, a), [p, q] = round(edge, a), up = z - lerp(zp, zq, f), w = this.at(z, a), inside = w && up < 0 ? Math.min(r, w - 0.004) : r;
        if (!(p && q) || up < -0.05) return inside;
        const o = own.at(z - up - 0.004, a), k = o ? clamp((lerp(p, q, f) - 0.003) / o, 0.7, 1) : 1;
        return up < 0 ? lerp(inside, Math.min(inside, r * k), step(-0.05, 0, up)) : r * lerp(k, 1, step(0, relax, up));
      };
    },
  };
}

/** Le dessus des épaules d'une pièce : la hauteur la plus haute, centimètre par centimètre de gauche à droite. */
function roofOf(m, bend) {
  const k = m.E / S, top = new Float32Array(100).fill(-9);
  for (let i = 0; i < m.nv; i++) {
    if (m.tag[i * 4] > 1 || past(m, i)) continue;
    const q = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, m.tag[i * 4 + 3], m.tag[i * 4]), x = Math.floor(q[0] * 100) + 50;
    if (x >= 0 && x < 100) top[x] = Math.max(top[x], q[2]);
  }
  return (x) => { const u = clamp(x * 100 + 49.5, 0, 98.99), i = Math.floor(u); return lerp(top[i], top[i + 1], u - i); };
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

/** Le bout d'une manche : son milieu et son rayon moyen. */
function cuff(m, bend, axis, s) {
  const k = m.E / S, d = [0, 1, 2].map((i) => (axis[2][i] - axis[1][i]) / far(axis[1], axis[2])); const at = [], lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < m.nv; i++) {
    const l = m.tag[i * 4 + 3];
    if (m.tag[i * 4] > 1 || (s ? l < 247 : l < 119 || l > 127)) continue;
    const p = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, l, 0), t = (p[0] - axis[2][0]) * d[0] + (p[1] - axis[2][1]) * d[1] + (p[2] - axis[2][2]) * d[2], v = p.map((q, c) => q - d[c] * t); // ramené au plan du poignet
    at.push(v); v.forEach((q, c) => { lo[c] = Math.min(lo[c], q); hi[c] = Math.max(hi[c], q); });
  }
  if (!at.length) return { c: axis[2], r: 0.05 };
  const c = lo.map((v, i) => (v + hi[i]) / 2);
  return { c, r: at.reduce((n, v) => n + far(v, c), 0) / at.length };
}

/**
 * Habille le corps. base : le modèle du mannequin ; B : bodyOf(tes mesures) ; pieces : { top, knit, outer, bottom, shoes } → { item, m } (m : son modèle 3D) ;
 * tuck : le haut est rentré. Renvoie { height, parts: [{ key, m, sink, hole }…] } dans l'ordre du dessin.
 */
export function dressUp(base, B, pieces, { tuck = false } = {}) {
  const on = {}, sole = pieces.shoes ? 0.028 : 0;
  for (const k of [...LAYERS, 'bottom', 'shoes']) if (pieces[k]) on[k] = { ...pieces[k], m: pieces[k].m };
  // 1. Chaque pièce à ses mesures, dans son propre repère
  const drawn = drawnLengths(LAYERS.filter((k) => on[k]).map((k) => sheetOf(on[k].item)), LAYERS.filter((k) => on[k]));
  for (const k of [...LAYERS, 'bottom']) {
    const p = on[k];
    if (!p) continue;
    const have = measureModel(p.m), want = drawn[k] ? { ...sheetOf(p.item), length: drawn[k] } : sheetOf(p.item);
    p.want = want;
    p.fit = have ? fitting(p.m, have, want) : flatFit(p.m, want);
    p.solid = !!have;
    if (have) {
      p.marks = have.marks;
      p.axes = p.m.membres.map((l, s) => l.map((q, i) => p.fit(q[0], q[1], q[2], i ? (s ? 255 : 127) : 0)));
      if (p.m.court) p.axes = p.axes.map((l, s) => { const c = cuff(p.m, p.fit, l, s).c; return [l[0], l[0].map((v, i) => (v + c[i]) / 2), c]; }); // une manche courte va de l'épaule au milieu de son ouverture
    }
  }
  // 2. Le corps, dans la pose que demande la tenue
  const legs = on.bottom?.solid ? on.bottom.axes : null, stance = legs ? clamp(legs[1][2][0], 0.085, 0.15) : on.bottom ? 0.1 : 0;
  const rest = bodyShape(base, B, { stance }), over = LAYERS.map((k) => on[k]).filter(Boolean), out = over[over.length - 1];
  const lift = (z) => z + sole, topZ = lift(rest.line), sleeved = [...over].reverse().find((p) => p.solid && !p.m.court);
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
  // les bras suivent les manches de la couche du dessus ; en manches courtes, ils pendent un peu écartés
  let arms;
  if (sleeved) arms = sleeved.axes; else if (out?.solid) {
    const w = Math.max(0, ...[0.32, 0.42].map((d) => shellOf(out.m, out.seat, () => 0).at(topZ - d, 0) || 0));
    arms = out.axes.map((l, s) => { // le bras sort par le milieu de la manche, puis pend
      const g = s ? 1 : -1, n = far(l[0], l[2]) || 1e-9, e = l[0].map((v, i) => v + ((l[2][i] - v) / n) * 0.29), x = g * Math.max(Math.abs(e[0]), w + 0.05);
      return [l[0], [x, e[1], e[2]], [g * Math.max(Math.abs(x), w + 0.058), e[1] - 0.03, e[2] - 0.25]];
    });
  }
  const body = bodyShape(base, B, { stance, arms: arms && arms.map((l) => l.map((q) => [q[0], q[1], q[2] - sole])) });
  const bodyBend = (x, y, z, l) => { const p = body.bend(x, y, z, l); p[2] += sole; return p; };
  const armAxis = body.arms.map((l) => l.map((q) => [q[0], q[1], lift(q[2])]));
  // 3. Les manches de chaque couche, enfilées sur le même axe
  for (const p of over) {
    if (!p.solid || (p.m.court && !sleeved)) { p.bend = p.seat; p.to = p.axes; continue; }
    const to = p.axes.map((l, s) => {
      if (p === sleeved) return l;
      const goal = sleeved ? sleeved.axes[s] : armAxis[s], len = [far(l[0], l[1]), far(l[1], l[2])], gap = Math.max(0, goal[0][2] - l[0][2]);
      const a = along(goal, gap); // une manche tombante part de plus bas sur le bras
      return [a, along(goal, gap + len[0]), along(goal, gap + len[0] + len[1])];
    });
    p.to = to;
    const go = p.axes.map((l, s) => rebone(l, to[s], true));
    p.bend = (x, y, z, l = 0, n = 0) => {
      const q = p.seat(x, y, z, l, n);
      if (!l || p === sleeved) return q;
      const s = l > 127.5 ? 1 : 0, t = (l - (s ? 129 : 1)) / 126, w = step(0, 0.2, t);
      return w <= 0 ? q : go[s](q, t).map((v, i) => lerp(q[i], v, w));
    };
  }
  // 4. Le pantalon : la fourche sous le bassin, l'ourlet sur la chaussure
  const shoes = on.shoes && placeShoes(on.shoes, B, body, stance);
  let legLow = null;
  if (on.bottom) {
    const p = on.bottom, fork = lift(rest.crotch) - 0.01;
    if (p.solid) {
      const dz = fork - p.fit(0, 0, p.marks.fork)[2], top = p.fit(0, 0, p.marks.top)[2] + dz, dy = 0.004;
      const seat = (x, y, z, l) => { const q = p.fit(x, y, z, l); q[2] += dz; q[1] += dy + 0.012 * step(0.5, 0.1, q[2]); return q; }, end = p.fit(0, 0, p.marks.low)[2] + dz;
      // la ceinture serre la taille : le tissu en trop se répartit en dessous
      const belt = flatWidth(p, seat, top - 0.03), waist = body.zAt ? (B.waist / 100) * 1.045 : 0, tight = belt > waist && waist ? waist / belt : 1;
      const need = hemLift(p.m, seat, end, shoes), kink = Math.max(0, need.max - 0.015);
      p.bend = (x, y, z, l) => {
        const q = seat(x, y, z, l), c = lerp(1, tight, step(top - 0.16, top - 0.02, q[2]));
        q[0] *= c; q[1] = dy + (q[1] - dy) * c;
        const up = q[2] - end, span = 0.34;
        if (up < span) {
          const g = q[0] < 0 ? -1 : 1, cx = g * p.axes[1][2][0], a = Math.atan2(q[1] - dy - 0.012, q[0] - cx), d = need.at(g, a), t = 1 - up / span;
          q[2] += d * t * t;
          // le tissu en trop se casse : un pli ou deux, plus marqués devant
          if (kink > 0) { const f = Math.sin(clamp(up / 0.15) * Math.PI * 2) * (1 - clamp(up / 0.15)) * Math.min(0.012, kink * 0.35) * (0.6 - 0.4 * Math.sin(a)); const r = Math.hypot(q[0] - cx, q[1] - dy) || 1e-9; q[0] += ((q[0] - cx) / r) * f; q[1] += ((q[1] - dy) / r) * f; }
        }
        return q;
      };
      legLow = end; p.top = top;
    } else { const h = p.fit(0, 0, p.m.hi[2])[2], top = lift(body.crotch) + (p.want.rise || 27) / 100; p.bend = (x, y, z) => { const q = p.fit(x, y, z); q[2] += top - h; return q; }; p.top = top; legLow = top - 2 * h; }
  }
  // le résultat se range centré à mi-hauteur
  const height = body.height + sole, half = height / 2;
  const make = (m, bend, keep) => reshape(m, (x, y, z, l, t) => { const q = bend(x, y, z, l, t); return [q[0], q[1], q[2] - half]; }, keep && ((x, y, z, l, t) => keep(x, y, z + half, l, t)));
  // 5. Les couches s'emboîtent : celle du dessus passe toujours devant
  const yc = (z) => lerp(body.chestY, body.neckY, step(topZ - 0.14, topZ - 0.01, z)), parts = [], pants = on.bottom && shellOf(on.bottom.m, on.bottom.bend, yc), tucked = tuck && over.length === 1 && on.bottom?.solid;
  over.forEach((p, i) => {
    // il s'élargit s'il le faut pour passer par-dessus le pantalon
    if (!pants || !p.solid || tucked) return;
    const inner = p.bend, limit = on.bottom.top;
    p.bend = (x, y, z, l, t) => {
      const q = inner(x, y, z, l, t);
      if (l || q[2] > limit + 0.04) return q;
      const c = yc(q[2]), v = q[1] - c, r = Math.hypot(q[0], v), a = Math.atan2(v, q[0]), w = pants.at(q[2], a);
      const goal = w + 0.004 + i * 0.003 - (t > 1 ? 0.004 : 0);
      if (w && r < goal && r > 0.02) { const k = 1 + (Math.min(goal - r, 0.045) / r) * (1 - step(limit - 0.02, limit + 0.04, q[2])); q[0] *= k; q[1] = c + v * k; }
      return q;
    };
  });
  // le bord du haut de la nappe de devant passe derrière le cou : on ne le dessine pas
  const fold = (x, y, z, l, t) => t === 0 && !l && z > topZ - 0.06 && Math.abs(x) < 0.05 && y > yc(z) + 0.02;
  const shells = [], hidden = (o) => o && !o.solid; // sous une photo gonflée, rien ne se voit
  for (let i = over.length - 1; i >= 0; i--) {
    const p = over[i], o = over[i + 1], key = LAYERS.find((k) => on[k] === p);
    if (!o) { shells[i] = p.solid && shellOf(p.m, p.bend, yc); parts.unshift({ key, m: make(p.m, p.bend, (x, y, z, l, t) => !(l && t === 5) && !fold(x, y, z, l, t) && (!tucked || z > on.bottom.top - 0.05)) }); continue; }
    const cover = shells[i + 1];
    if (hidden(o) || !cover || !p.solid) { shells[i] = null; continue; }
    // les manches du dessous se rangent dans celles du dessus
    const cuffs = !p.m.court && !o.m.court && [0, 1].map((s) => { const u = o === sleeved ? o.axes[s] : o.to[s]; return { u, out: cuff(o.m, o.bend, u, s), own: cuff(p.m, p.bend, p.to[s], s) }; });
    const own = p.bend, coat = shellOf(p.m, own, yc), slip = cover.slip(coat), roof = roofOf(o.m, o.bend);
    // un col rond reste sous le col de la veste, sur les côtés et derrière ; devant, il se voit dans l'ouverture
    const crew = coat.rim(TAU / 4) < topZ + 0.024 && !/polo/i.test(p.item.type || '');
    p.bend = (x, y, z, l = 0, t = 0) => {
      const q = own(x, y, z, l, t);
      if (q[2] > topZ - 0.16) q[2] = Math.min(q[2], lerp(q[2], roof(q[0]) - 0.006, step(0.07, 0.095, Math.abs(q[0])))); // jamais plus haut que l'épaule de la couche du dessus
      if (l) {
        if (!cuffs) return q;
        const s = l > 127.5 ? 1 : 0, c = cuffs[s], w = step(0.45, 0.86, (l - (s ? 129 : 1)) / 126), k = clamp((c.out.r - 0.004) / c.own.r, 0.45, 1);
        return [0, 1].map((n) => lerp(q[n], c.out.c[n] + (q[n] - c.own.c[n]) * k, w)).concat(q[2]);
      }
      const c = yc(q[2]), v = q[1] - c, r = Math.hypot(q[0], v), a = Math.atan2(v, q[0]), end = cover.low(a);
      let goal;
      if (q[2] < end) { const w = cover.at(end + 0.012, a); goal = w ? w - 0.005 + (end - q[2]) * 0.06 : 9; } else goal = slip(q[2], a, r);
      if (r > goal) { const k = goal / r; q[0] *= k; q[1] = c + v * k; }
      const up = crew ? q[2] - cover.rim(a) + 0.004 : 0;
      if (up > 0) q[2] -= up * step(0.4, 1, Math.min(Math.abs(a + TAU / 4), Math.abs(a - TAU * 0.75)));
      return q;
    };
    shells[i] = shellOf(p.m, p.bend, yc);
    const shown = (x, y, z, l, t) => {
      if (t === 5 || fold(x, y, z, l, t)) return false;
      if (l) {
        if (!cuffs) return !!o.m.court && !p.m.court;
        const u = cuffs[l > 127.5 ? 1 : 0].u, n = far(u[1], u[2]);
        return ((x - u[2][0]) * (u[2][0] - u[1][0]) + (y - u[2][1]) * (u[2][1] - u[1][1]) + (z - u[2][2]) * (u[2][2] - u[1][2])) / n > -0.03;
      }
      const a = Math.atan2(y - yc(z), x);
      if (z < cover.low(a) + 0.045) return true;
      return z > cover.rim(a) - 0.1 && Math.hypot(x, y - yc(z)) < cover.gap(a) + 0.05; // ce qu'on voit par l'encolure
    };
    parts.unshift({ key, m: make(p.m, p.bend, shown) });
  }
  if (on.bottom) {
    const p = on.bottom, hems = tucked ? [] : shells.filter(Boolean), rim = (a) => Math.min(9, ...hems.map((h) => h.low(a)));
    parts.push({ key: 'bottom', m: make(p.m, p.bend, hems.length ? (x, y, z) => z < rim(Math.atan2(y - yc(z), x)) + 0.05 : null) });
  }
  if (shoes) for (const m of shoes.models) parts.push({ key: 'shoes', m: make(m, (x, y, z) => [x, y, z]) });
  // 6. Du corps, on ne garde que ce qui se voit : la tête, le cou, les mains, les avant-bras, les chevilles
  const covered = over.length > 0, flatTop = over.some((p) => !p.solid), ankle = body.legs[1][2][1];
  const sleeve = [0, 1].map((s) => Math.min(9, ...over.filter((p) => p.solid).map((p) => (p === sleeved ? p.axes[s] : p.to[s])[2][2])));
  const neckline = shells.filter(Boolean);
  // le cou passe dans l'encolure la plus serrée
  const nude = neckline.length && shellOf(base, bodyBend, yc), slips = neckline.map((o) => o.slip(nude, 0.1));
  const skin = (x, y, z, l) => {
    const q = bodyBend(x, y, z, l);
    if (l || !slips.length || q[2] < topZ - 0.2 || q[2] > topZ + 0.15) return q;
    const c = yc(q[2]), v = q[1] - c, r = Math.hypot(q[0], v), a = Math.atan2(v, q[0]), goal = Math.min(...slips.map((f) => f(q[2], a, r)));
    if (r > goal) { q[0] *= goal / r; q[1] = c + (v * goal) / r; }
    return q;
  };
  const bare = !shoes || legLow > 0.09; // la cheville se voit : le pantalon s'arrête au-dessus de la chaussure
  const bodyKeep = (x, y, z, l) => {
    if (l) return !covered || (!flatTop && z < sleeve[l > 127.5 ? 1 : 0] + 0.13 && (l > 127.5 ? l - 128 : l) > 5);
    if (covered && z > topZ - 0.5) { const a = Math.atan2(y - yc(z), x); return z > Math.max(...neckline.map((c) => c.rim(a))) - 0.09 && (Math.abs(x) < 0.07 || Math.hypot(x, y - yc(z)) < 0.115 || z > topZ + 0.05); }
    if (shoes && (z < 0.11 || (z < 0.16 && y < ankle - 0.055))) return false;
    return !on.bottom || z < legLow + (bare ? 0.05 : -1);
  };
  parts.push({ key: 'body', m: make(base, skin, bodyKeep) });
  // de combien chaque couche passe derrière celle du dessus (l'écart rétrécit le long des manches et des jambes, voir stage-gl.js)
  const SINK = { outer: 0, knit: 0.07, top: 0.13, body: 0.17, bottom: 0.18, shoes: 0.085 };
  for (const p of parts) { p.sink = SINK[p.key]; p.hole = p.key === 'body' || p.key === 'shoes' ? 0 : 0.35; }
  return { height, half, sole, parts, body };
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
function placeShoes({ m }, B, body, stance) {
  const L = m.hi[0] - m.lo[0], goal = B.foot / 100 + 0.028, s = goal / L, models = [], tops = [];
  const toe = toeSide(m), ankle = 0.018;
  for (const g of [-1, 1]) {
    // la pointe va vers l'avant (−y), ouverte de quelques degrés ; une simple photo s'ouvre plus : de face, on ne verrait que sa tranche
    const a = (toe > 0 ? -Math.PI / 2 : Math.PI / 2) + g * (m.photo ? 0.95 : 0.1), c = Math.cos(a), n = Math.sin(a), heel = ankle + 0.062;
    const bend = (x, y, z) => { const u = x * s - (toe > 0 ? m.lo[0] : m.hi[0]) * s, v = y * s; return [g * stance + (u * c - v * n), heel + (u * n + v * c), (z - m.lo[2]) * s]; };
    const out = reshape(m, bend, null, (x, y, z) => [x * c - y * n, x * n + y * c, z]);
    models.push(out);
    // le dessus de la chaussure, vu d'en haut : c'est là que l'ourlet se pose
    const map = new Map(), k = out.E / S;
    for (let i = 0; i < out.nv; i++) { const key = `${Math.round((out.pos[i * 3] * k) / 0.015)},${Math.round((out.pos[i * 3 + 1] * k) / 0.015)}`, z = out.pos[i * 3 + 2] * k; if (!(map.get(key) >= z)) map.set(key, z); }
    tops.push(map);
  }
  return { models, high: (g, x, y) => tops[g > 0 ? 1 : 0].get(`${Math.round(x / 0.015)},${Math.round(y / 0.015)}`) || 0 };
}
/** De quel côté est la pointe : là où la chaussure est la plus basse. +1 : vers la droite. */
function toeSide(m) {
  const k = m.E / S, w = m.hi[0] - m.lo[0]; let l = -9, r = -9;
  for (let i = 0; i < m.nv; i++) { const x = m.pos[i * 3] * k, z = m.pos[i * 3 + 2] * k; if (x < m.lo[0] + w * 0.22) l = Math.max(l, z); if (x > m.hi[0] - w * 0.22) r = Math.max(r, z); }
  return r < l ? 1 : -1;
}

/** De combien l'ourlet doit remonter, direction par direction, pour se poser sur la chaussure sans la traverser. */
function hemLift(m, bend, end, shoes) {
  const N = 24, up = [new Float32Array(N), new Float32Array(N)], k = m.E / S, axis = [[], []], rim = [];
  for (let i = 0; i < m.nv; i++) {
    if (m.tag[i * 4] > 1) continue;
    const q = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, m.tag[i * 4 + 3]);
    if (q[2] < end + 0.025) { rim.push(q); axis[q[0] < 0 ? 0 : 1].push(q[0]); }
  }
  const mid = axis.map((l) => (l.length ? (Math.min(...l) + Math.max(...l)) / 2 : 0));
  for (const q of rim) {
    const s = q[0] < 0 ? 0 : 1, a = Math.floor((Math.atan2(q[1] - 0.016, q[0] - mid[s]) / TAU + 1) * N) % N;
    const floor = Math.max(0.006, shoes ? (shoes.high(s ? 1 : -1, q[0], q[1]) || 0) + 0.003 : 0);
    up[s][a] = Math.max(up[s][a], floor - q[2]);
  }
  // un ourlet ne fait pas de dents : on adoucit autour de la jambe
  for (const u of up) for (let a = 0; a < N; a++) u[a] = clamp(u[a], 0, 0.036);
  for (const u of up) for (let n = 0; n < 7; n++) { const c = u.slice(); for (let a = 0; a < N; a++) u[a] = Math.max(c[a] * 0.8, (c[(a + N - 1) % N] + 2 * c[a] + c[(a + 1) % N]) / 4); }
  return {
    max: Math.max(0, ...up[0], ...up[1]),
    at(g, a) { const u = up[g > 0 ? 1 : 0], x = (a / TAU + 1) * N - 0.5, i = Math.floor(x), f = x - i; return Math.min(0.12, lerp(u[((i % N) + N) % N], u[(((i + 1) % N) + N) % N], f)); },
  };
}
