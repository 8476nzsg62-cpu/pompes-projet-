// La vraie taille d'une pièce : on mesure son modèle 3D comme un vêtement posé à plat, puis on l'ajuste
// aux mesures de sa fiche (longueur, poitrine, carrure, manche ; taille, montant, entrejambe, cuisse, bas de jambe).
// Module pur (sans DOM), testé par tests/run.mjs. Tout est en mètres ici, sauf les mesures, en centimètres.
import { clamp, lerp, smooth } from './closet.js';

const S = 32767;
const step = (a, b, x) => smooth(clamp((x - a) / (b - a || 1e-9)));

/** Demi-tour d'une tranche de tissu : ce qu'on lit au mètre quand la pièce est à plat. pts : [[x, y]…]. */
export function flat(pts) {
  if (pts.length < 6) return 0;
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), hull = [];
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (const list of [p, [...p].reverse()]) {
    const from = hull.length;
    for (const q of list) { while (hull.length >= from + 2 && turn(hull[hull.length - 2], hull[hull.length - 1], q) <= 0) hull.pop(); hull.push(q); }
    hull.pop();
  }
  let l = 0;
  hull.forEach((q, i) => { const r = hull[(i + 1) % hull.length]; l += Math.hypot(q[0] - r[0], q[1] - r[1]); });
  return l / 2;
}

/** Ce que mesure un modèle, en centimètres, avec les repères qui ont servi (en mètres). Null pour une photo gonflée ou un objet. */
export function measureModel(m) {
  if (m.photo || !m.membres || (m.genre !== 'haut' && m.genre !== 'bas')) return null;
  const k = m.E / S, cloth = [];
  for (let i = 0; i < m.nv; i++) { const t = m.tag[i * 4]; if (t === 0 || t === 1) cloth.push(i); }
  const X = (i) => m.pos[i * 3] * k, Y = (i) => m.pos[i * 3 + 1] * k, Z = (i) => m.pos[i * 3 + 2] * k, limb = (i) => m.tag[i * 4 + 3];
  const slice = (z, keep, h = 0.009) => flat(cloth.filter((i) => Math.abs(Z(i) - z) < h && keep(i)).map((i) => [X(i), Y(i)]));
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (m.genre === 'bas') {
    let top = -9, low = 9, fork = 9;
    for (const i of cloth) { top = Math.max(top, Z(i)); low = Math.min(low, Z(i)); }
    // la fourche : le point le plus bas où une maille passe encore d'une jambe à l'autre
    for (let f = 0; f < m.nf * 3; f += 3) {
      const [a, b, c] = [m.idx[f], m.idx[f + 1], m.idx[f + 2]], side = (X(a) < 0) + (X(b) < 0) + (X(c) < 0);
      if (side % 3 && m.tag[a * 4] < 2 && m.tag[b * 4] < 2 && m.tag[c * 4] < 2) fork = Math.min(fork, Z(a), Z(b), Z(c));
    }
    if (fork > 8) return null;
    const left = (i) => X(i) < 0.004;
    return {
      marks: { top, low, fork }, waistW: slice(top - 0.03, () => true, 0.012) * 100, rise: (top - fork) * 100, inseam: (fork - low) * 100,
      thighW: slice(fork - 0.03, left, 0.012) * 100, opening: slice(low + 0.03, left, 0.012) * 100,
    };
  }
  // le haut de l'épaule, juste à côté du col ; le bas ; les coutures d'emmanchure
  let neck = -9, low = 9;
  const seam = [null, null];
  for (const i of cloth) {
    const z = Z(i), x = Math.abs(X(i)), l = limb(i);
    if (!l) { low = Math.min(low, z); if (x > 0.095 && x < 0.12) neck = Math.max(neck, z); }
    else { const s = l > 127.5 ? 1 : 0; if (!seam[s] || z > seam[s][2]) seam[s] = [X(i), Y(i), z]; }
  }
  if (neck < -8 || !seam[0] || !seam[1]) return null;
  const arm = [0, 1].map((s) => far(seam[s], m.membres[s][1]) + far(m.membres[s][1], m.membres[s][2]));
  const pit = neck - 0.27;
  return {
    marks: { top: neck, low, pit, seam }, length: (neck - low) * 100, chestW: slice(pit, (i) => !limb(i), 0.012) * 100,
    shoulders: Math.abs(seam[1][0] - seam[0][0]) * 100, sleeve: ((arm[0] + arm[1]) / 2) * 100,
  };
}

/** Rapport entre la mesure voulue et celle du modèle ; 1 si l'une manque. Une mesure folle ne déforme jamais tout. */
const ratio = (want, have) => (want > 0 && have > 0 ? clamp(want / have, 0.7, 1.4) : 1);

/**
 * La déformation qui amène un modèle à ses mesures : (x, y, z, membre) → [x, y, z]. membre : 0 le corps, sinon l'octet du modèle.
 * want : { length, chestW, shoulders, sleeve } ou { waistW, rise, inseam, thighW, opening }, en cm ; ce qui manque ne bouge pas.
 */
export function fitting(m, have, want) {
  const { marks: k } = have;
  if (m.genre === 'bas') {
    const waist = ratio(want.waistW, have.waistW), thigh = ratio(want.thighW, have.thighW), hem = want.opening > 0 ? clamp(want.opening / have.opening, 0.55, 1.6) : 1, up = ratio(want.rise, have.rise), leg = ratio(want.inseam, have.inseam);
    const axis = m.membres.map((l) => l.map((p) => [p[0], p[2]]));
    return (x, y, z) => {
      if (z > k.fork) { const s = lerp(thigh, waist, step(k.fork + 0.02, k.top - 0.03, z)); return [x * s, y * s, k.fork + (z - k.fork) * up]; }
      // chaque jambe se resserre autour de son axe ; en haut, les deux se rejoignent toujours
      const a = axis[x < 0 ? 0 : 1], t = clamp((k.fork - z) / (k.fork - k.low)), c = z > a[1][1] ? lerp(a[1][0], a[0][0], clamp((z - a[1][1]) / (a[0][1] - a[1][1]))) : lerp(a[2][0], a[1][0], clamp((z - a[2][1]) / (a[1][1] - a[2][1])));
      const s = lerp(thigh, hem, step(0, 0.9, t));
      return [c * thigh + (x - c) * s, y * s, k.fork + (z - k.fork) * leg];
    };
  }
  const chest = ratio(want.chestW, have.chestW), wide = ratio(want.shoulders, have.shoulders), long = ratio(want.length, have.length), arm = 1 + (ratio(want.sleeve, have.sleeve) - 1) * 1.17; // le haut de la manche, tenu par l'emmanchure, ne s'allonge pas
  const round = Math.sqrt(chest); // une manche suit la largeur du corps, de moitié
  const line = (k.seam[0][2] + k.seam[1][2]) / 2;
  const body = (x, y, z) => {
    const s = lerp(chest, wide, step(k.pit, line, z)), d = lerp(chest, Math.sqrt(chest * wide), step(k.pit, line, z));
    const c = 1 - step(line - 0.02, k.top + 0.01, z) * (1 - step(0.09, 0.15, Math.abs(x))); // l'encolure garde sa taille
    return [x * lerp(1, s, c), y * lerp(1, d, c), z > k.pit ? k.top + (z - k.top) * lerp(1, long, 0.5 + 0.5 * step(line, k.pit, z)) : 0];
  };
  const zAt = (z) => { // la longueur : l'emmanchure bouge peu, le reste du corps prend la différence
    const total = (k.top - k.low) * long, upper = k.top - k.pit, u = upper * lerp(1, long, 0.5);
    if (z >= k.top) return z;
    return z > k.pit ? k.top - (k.top - z) * (u / upper) : k.top - u - (k.pit - z) * ((total - u) / (k.pit - k.low));
  };
  const trunk = (x, y, z) => { const p = body(x, y, z); p[2] = zAt(z); return p; };
  const arms = m.membres.map((l) => { const a = l[0], b = l[2], n = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return { a, d: [0, 1, 2].map((i) => (b[i] - a[i]) / n), to: trunk(...a) }; });
  return (x, y, z, l = 0) => {
    const p = trunk(x, y, z);
    if (!l) return p;
    const s = l > 127.5 ? 1 : 0, w = step(0, 0.22, (l - (s ? 129 : 1)) / 126), A = arms[s];
    if (w <= 0) return p;
    const v = [x - A.a[0], y - A.a[1], z - A.a[2]], along = v[0] * A.d[0] + v[1] * A.d[1] + v[2] * A.d[2];
    return p.map((q, i) => lerp(q, A.to[i] + A.d[i] * along * arm + (v[i] - A.d[i] * along) * round, w));
  };
}

/**
 * Une copie du modèle, déformée point par point. bend(x, y, z, membre, nappe) → [x, y, z] en mètres.
 * keep(x, y, z, membre, nappe) : garder ce point ? (dans le nouveau repère) ; un triangle ne reste que si ses trois points restent.
 */
export function reshape(m, bend, keep = null, turn = null) {
  const k = m.E / S, at = new Float32Array(m.nv * 3), stay = keep && new Uint8Array(m.nv), lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < m.nv; i++) {
    const l = m.tag[i * 4 + 3], t = m.tag[i * 4], p = bend(m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k, l, t);
    if (keep) stay[i] = keep(p[0], p[1], p[2], l, t) ? 1 : 0;
    for (let c = 0; c < 3; c++) { at[i * 3 + c] = p[c]; if (!keep || stay[i]) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); } }
  }
  let E = 1e-6;
  for (const v of at) E = Math.max(E, Math.abs(v));
  const pos = new Int16Array(m.nv * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.round((at[i] / E) * S);
  let idx = m.idx;
  if (keep) {
    idx = new Uint16Array(m.nf * 3); let n = 0;
    for (let f = 0; f < m.nf * 3; f += 3) { const a = m.idx[f], b = m.idx[f + 1], c = m.idx[f + 2]; if (stay[a] && stay[b] && stay[c]) { idx[n++] = a; idx[n++] = b; idx[n++] = c; } }
    idx = idx.slice(0, n);
  }
  let nor = m.nor;
  if (turn) { nor = new Int8Array(m.nor); for (let i = 0; i < m.nv; i++) { const q = turn(m.nor[i * 4], m.nor[i * 4 + 1], m.nor[i * 4 + 2]); nor[i * 4] = q[0]; nor[i * 4 + 1] = q[1]; nor[i * 4 + 2] = q[2]; } }
  const z = (v) => bend(0, 0, v, 0, 0)[2];
  return {
    ...m, E, pos, idx, nor, nf: idx.length / 3, lo, hi, membres: m.membres && m.membres.map((l, s) => l.map((p, i) => bend(p[0], p[1], p[2], i ? (s ? 255 : 127) : 0, 0))),
    ...(m.capuche != null ? { capuche: z(m.capuche) } : {}), ...(m.rabat ? { rabat: bend(m.rabat[0], m.rabat[1], m.rabat[2], 0, 6) } : {}),
  };
}

/** Le modèle d'une pièce, à ses vraies mesures ; tel quel si sa fiche n'en a aucune. */
export function toMeasure(m, measures) {
  const want = measures && Object.keys(measures).length ? measures : null, have = want && measureModel(m);
  return have ? reshape(m, fitting(m, have, want)) : m;
}
