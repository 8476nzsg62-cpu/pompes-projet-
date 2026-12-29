// Ton double : un mannequin de vitrine, sans visage, que l'app règle sur tes mesures (ta taille, ta carrure, ton buste,
// tes bras, tes jambes, tes tours). Le corps de départ est le même pour tout le monde (room/mannequin.vet) ;
// tes mesures ne quittent jamais ton téléphone. Module pur (sans DOM), testé par tests/run.mjs.
import { clamp, lerp, smooth } from './closet.js';
import { flat, reshape } from './truesize.js';

const S = 32767;
const step = (a, b, x) => smooth(clamp((x - a) / (b - a || 1e-9)));

/**
 * Les repères du corps, en cm. Ce qui manque est estimé d'après la taille et le poids ; has : ce que tu as vraiment mesuré.
 * est : même la taille manque, c'est un corps moyen.
 */
export function bodyOf(b = {}) {
  const height = b.height || 177, has = {};
  for (const k in b) if (b[k] > 0) has[k] = true;
  // la corpulence : 1 pour un poids moyen à cette taille ; un tour mesuré renseigne aussi les autres
  const fat = b.weight ? b.weight / (height / 100) ** 2 / 22.6 : null;
  const size = clamp(fat ? fat ** 0.6 : b.waist ? b.waist / (height * 0.45) : b.chest ? b.chest / (height * 0.53) : 1, 0.78, 1.5);
  const girth = (k, r, p) => b[k] || height * r * size ** p;
  const inseam = b.inseam || height * 0.455;
  // du sol au haut de l'épaule, à côté du cou
  const shoulder = b.torso ? inseam + 5 + b.torso * 0.97 : height * 0.838;
  return {
    height, inseam, shoulder: clamp(shoulder, height * 0.815, height * 0.865), arm: b.arm || height * 0.35, wide: b.shoulders || height * 0.255 * size ** 0.25, foot: b.foot || height * 0.149,
    neck: girth('neck', 0.212, 0.6), chest: girth('chest', 0.53, 0.8), waist: girth('waist', 0.45, 1.1), hips: girth('hips', 0.54, 0.7), thigh: girth('thigh', 0.31, 0.8), est: !b.height, has,
  };
}

// les hauteurs du corps de départ, en mètres depuis le sol
const REST = { foot: 0.03, knee: 0.49, thigh: 0.74, fork: 0.785, hips: 0.875, waist: 1.03, chest: 1.28, line: 1.42, shoulder: 1.452, neck: 1.53, top: 1.77, wide: 45 };
const KNOTS = ['foot', 'knee', 'thigh', 'hips', 'waist', 'chest', 'line', 'neck', 'top'];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const MEASURED = new WeakMap();
/** Les tours du corps de départ, lus une fois au mètre dans son volume (cm). */
export function measureBody(m) {
  let r = MEASURED.get(m);
  if (r) return r;
  const k = m.E / S, floor = m.lo[2], pts = [];
  for (let i = 0; i < m.nv; i++) if (!m.tag[i * 4 + 3]) pts.push([m.pos[i * 3] * k, m.pos[i * 3 + 1] * k, m.pos[i * 3 + 2] * k - floor]);
  const round = (z, keep = () => true) => flat(pts.filter((p) => Math.abs(p[2] - z) < 0.012 && keep(p))) * 200;
  const feet = pts.filter((p) => p[2] < 0.06 && p[0] > 0), y = feet.map((p) => p[1]);
  r = {
    neck: round(REST.neck), chest: round(REST.chest), waist: round(REST.waist), hips: round(REST.hips), thigh: round(REST.thigh, (p) => p[0] < 0), foot: (Math.max(...y) - Math.min(...y)) * 100,
    arm: (far(m.membres[1][0], m.membres[1][1]) + far(m.membres[1][1], m.membres[1][2]) + 0.055) * 100, height: (m.hi[2] - floor) * 100,
  };
  MEASURED.set(m, r);
  return r;
}

/** Une courbe douce qui passe par des points [x, valeur] rangés dans l'ordre. */
export function curve(knots) {
  return (x) => {
    if (x <= knots[0][0]) return knots[0][1];
    for (let i = 1; i < knots.length; i++) if (x <= knots[i][0]) { const [a, p] = knots[i - 1], [b, q] = knots[i]; return lerp(p, q, smooth((x - a) / (b - a))); }
    return knots[knots.length - 1][1];
  };
}
const line = (knots) => (x) => {
  let i = 1;
  while (i < knots.length - 1 && x > knots[i][0]) i++;
  const [a, p] = knots[i - 1], [b, q] = knots[i];
  return p + ((x - a) / (b - a)) * (q - p);
};

/** Le repère d'un segment : d, sa direction ; puis deux axes en travers. */
function frame(a, b) {
  const n = far(a, b) || 1e-9, d = [0, 1, 2].map((i) => (b[i] - a[i]) / n), l = Math.hypot(d[1], d[2]) || 1e-9;
  const y = [0, d[2] / l, -d[1] / l].map((v) => -v), x = [y[1] * d[2] - y[2] * d[1], y[2] * d[0] - y[0] * d[2], y[0] * d[1] - y[1] * d[0]];
  return { a, d, x, y, n };
}
/**
 * Amène un membre d'un axe à un autre, sans l'écraser : (point, part du membre, grosseur) → point. from, to : trois charnières chacun.
 * bend : où il plie, en part de sa longueur ; stretch : la longueur suit les nouvelles charnières.
 */
export function rebone(from, to, stretch = true, bend = [0.34, 0.66]) {
  const A = [frame(from[0], from[1]), frame(from[1], from[2])], B = [frame(to[0], to[1]), frame(to[1], to[2])];
  const put = (i, p, r) => {
    const a = A[i], b = B[i], v = [p[0] - a.a[0], p[1] - a.a[1], p[2] - a.a[2]], dot = (u) => v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
    const l = dot(a.d) * (stretch ? b.n / a.n : 1), x = dot(a.x) * r, y = dot(a.y) * r;
    return [0, 1, 2].map((c) => b.a[c] + b.d[c] * l + b.x[c] * x + b.y[c] * y);
  };
  return (p, t, r = 1) => {
    const w = step(bend[0], bend[1], t);
    if (w <= 0) return put(0, p, r);
    if (w >= 1) return put(1, p, r);
    const a = put(0, p, r), b = put(1, p, r);
    return a.map((q, c) => lerp(q, b[c], w));
  };
}

/** L'endroit d'un axe (trois points) à la distance s de son départ ; au-delà, il continue tout droit. */
export function along(axis, s) {
  const n = far(axis[0], axis[1]), [a, b, t] = s <= n ? [axis[0], axis[1], s / n] : [axis[1], axis[2], (s - n) / far(axis[1], axis[2])];
  return a.map((v, i) => v + (b[i] - v) * t);
}

/**
 * Règle le corps de départ sur B (bodyOf). Résultat en mètres, pieds au sol (z = 0), x vers la droite, y vers le dos.
 * pose : { arms: [gauche, droite] — l'axe des manches de la tenue, que les bras suivent ; stance — demi-écart des pieds, en mètres }.
 * Renvoie { bend, arms, legs, line, neck, chest, crotch, waist } : la déformation et les repères du corps obtenu.
 */
export function bodyShape(m, B, pose = {}) {
  const have = measureBody(m), floor = m.lo[2], z1 = m.hi[2] - floor, cm = (v) => v / 100;
  const R = REST, H = cm(B.height), sh = cm(B.shoulder), inn = cm(B.inseam);
  const zAt = line([[0, 0], [R.fork, inn], [R.shoulder, sh], [z1, H]]);
  const r = (k) => clamp(B[k] / have[k], 0.6, 1.8), tall = H / z1, wide = clamp(B.wide / R.wide, 0.7, 1.4), foot = clamp(B.foot / have.foot, 0.75, 1.3), head = lerp(1, tall, 0.5);
  const across = curve(KNOTS.map((k) => [R[k], { foot, knee: lerp(tall, r('thigh'), 0.6), thigh: r('thigh'), hips: r('hips'), waist: r('waist'), chest: r('chest'), line: wide, neck: r('neck'), top: head }[k]]));
  const deep = curve(KNOTS.map((k) => [R[k], { foot, knee: lerp(tall, r('thigh'), 0.6), thigh: r('thigh'), hips: r('hips'), waist: r('waist'), chest: r('chest'), line: lerp(r('chest'), wide, 0.4), neck: r('neck'), top: head }[k]]));
  const lift = (p) => [p[0], p[1], p[2] - floor], J = m.membres.map((l) => l.map(lift)), K = m.jambes.map((l) => l.map(lift));
  // les jambes : du bassin aux pieds, écartées comme le pantalon le demande
  const hip = K[1][0][0] * r('hips'), stance = pose.stance || K[1][2][0] * lerp(1, r('hips'), 0.5);
  const legX = (z) => lerp(hip, stance, clamp((zAt(K[1][0][2]) - zAt(z)) / (zAt(K[1][0][2]) - zAt(K[1][2][2]))));
  const legC = line(K[1].slice().reverse().map((p) => [p[2], p[0]]));
  const trunk = (x, y, z) => {
    const sx = across(z), sy = deep(z), a = Math.abs(x), g = x < 0 ? -1 : 1, w = step(R.fork + 0.05, R.thigh - 0.02, z);
    if (w <= 0) return [x * sx, y * sy, zAt(z)];
    const c = legC(z), leg = Math.max(0.004, legX(z) + (a - c) * sx);
    return [g * lerp(a * sx, leg, w), y * sy, zAt(z)];
  };
  // les bras : même longueur que les tiens, dans l'axe des manches
  const long = cm(B.arm) / cm(have.arm), thick = clamp(Math.sqrt(r('chest')) * lerp(1, tall, 0.5), 0.8, 1.35), hand = lerp(1, tall, 0.7);
  const arms = J.map((l, s) => {
    const a = trunk(...l[0]), n = [far(l[0], l[1]) * long, far(l[1], l[2]) * long], ax = pose.arms?.[s];
    const own = [a, 0, 0];
    own[1] = a.map((v, i) => v + (l[1][i] - l[0][i]) * long); own[2] = own[1].map((v, i) => v + (l[2][i] - l[1][i]) * long);
    if (!ax) return own;
    // il rejoint l'axe de la manche au coude et au poignet, sans s'allonger
    const gap = Math.max(0, a[2] - ax[0][2]), pull = (from, goal, len) => { const d = far(from, goal) || 1e-9; return from.map((v, i) => v + ((goal[i] - v) / d) * len); };
    const e = pull(a, along(ax, Math.max(0.05, n[0] - gap)), n[0]);
    return [a, e, pull(e, along(ax, Math.max(0.1, n[0] + n[1] - gap)), n[1])];
  });
  const move = J.map((l, s) => rebone(l, arms[s], true, [0.3, 0.5]));
  const bend = (x, y, z, l = 0) => {
    z -= floor;
    const p = trunk(x, y, z);
    if (!l) return p;
    const s = l > 127.5 ? 1 : 0, t = (l - (s ? 129 : 1)) / 126, q = move[s]([x, y, z], t, t > 0.74 ? hand : thick), w = step(0, 0.16, t);
    return w >= 1 ? q : p.map((v, i) => lerp(v, q[i], w));
  };
  const legs = [-1, 1].map((g) => K[1].map((p) => [g * legX(p[2]), p[1] * deep(p[2]), zAt(p[2])]));
  return {
    bend, arms, legs, stance, foot: cm(B.foot), height: H, crotch: inn, waist: zAt(R.waist), line: sh, neckR: (r('neck') * have.neck) / 200 / Math.PI, neckY: 0.012 * r('neck'), chestY: 0.002, back: 0.119 * r('chest'), front: 0.112 * r('chest'), wrist: J.map((_, s) => far(arms[s][0], arms[s][1]) + far(arms[s][1], arms[s][2])), zAt,
  };
}

/** Le mannequin seul, à tes mesures, centré sur sa hauteur : prêt à dessiner. */
export function mannequin(m, B) {
  const s = bodyShape(m, B), h = s.height / 2;
  return reshape(m, (x, y, z, l) => { const p = s.bend(x, y, z, l); p[2] -= h; return p; });
}
