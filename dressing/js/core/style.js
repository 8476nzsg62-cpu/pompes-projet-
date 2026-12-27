// Règles de style : accords de couleurs éprouvés, proportions des coupes, chaussures, denim,
// tendances de la saison. Sources : guides MR PORTER, Fashionbeans, Man of Many, M&S, et
// tendances automne-hiver 2026 relevées chez H&M, Mango et La Redoute.

import { colorInfo, deltaE, rgbToLab, hexToRgb } from './colors.js';
import { typeInfo } from './taxonomy.js';
import { dragsOnFloor, bottomWord } from './hem.js';
import { paletteIn, greyOnGrey, thirds } from './precepts.js';

/* ---------------- Accords de couleurs ---------------- */

// Affinité entre deux couleurs du nuancier (-1 à éviter, +1 classique). Symétrique.
const PAIRS = {
  'Marine': { 'Blanc': 0.9, 'Écru': 0.9, 'Gris clair': 0.85, 'Gris': 0.75, 'Beige': 0.9, 'Camel': 0.95, 'Kaki': 0.7, 'Olive': 0.75, 'Bleu clair': 0.8, 'Denim': 0.45, 'Marron': 0.65, 'Chocolat': 0.5, 'Bordeaux': 0.65, 'Rose poudré': 0.5, 'Rouille': 0.55, 'Moutarde': 0.45, 'Anthracite': 0.1, 'Noir': -1 },
  'Noir': { 'Blanc': 0.9, 'Gris': 0.8, 'Gris clair': 0.85, 'Anthracite': 0.1, 'Écru': 0.75, 'Camel': 0.75, 'Beige': 0.5, 'Bordeaux': 0.65, 'Denim': 0.55, 'Bleu clair': 0.45, 'Kaki': 0.4, 'Olive': 0.5, 'Argenté': 0.5, 'Marron': -0.5, 'Chocolat': -0.6 },
  'Anthracite': { 'Blanc': 0.8, 'Écru': 0.75, 'Gris clair': 0.65, 'Camel': 0.75, 'Beige': 0.55, 'Bordeaux': 0.65, 'Bleu clair': 0.65, 'Olive': 0.5, 'Kaki': 0.45, 'Denim': 0.5, 'Gris': 0.45, 'Marron': 0.2 },
  'Gris': { 'Blanc': 0.75, 'Écru': 0.7, 'Bleu clair': 0.7, 'Denim': 0.6, 'Camel': 0.6, 'Bordeaux': 0.6, 'Olive': 0.4, 'Marron': 0.35, 'Gris clair': 0.4 },
  'Gris clair': { 'Blanc': 0.7, 'Bleu clair': 0.65, 'Denim': 0.7, 'Camel': 0.45, 'Beige': 0.3, 'Bordeaux': 0.55, 'Olive': 0.45, 'Marron': 0.45 },
  'Blanc': { 'Denim': 0.9, 'Beige': 0.75, 'Camel': 0.8, 'Kaki': 0.8, 'Olive': 0.8, 'Bleu clair': 0.65, 'Marron': 0.6, 'Chocolat': 0.6, 'Bordeaux': 0.6, 'Écru': 0.35 },
  'Écru': { 'Denim': 0.8, 'Marron': 0.8, 'Chocolat': 0.8, 'Olive': 0.9, 'Kaki': 0.85, 'Camel': 0.8, 'Beige': 0.5, 'Bordeaux': 0.7, 'Bleu clair': 0.55, 'Rouille': 0.6 },
  'Beige': { 'Denim': 0.7, 'Bleu clair': 0.7, 'Marron': 0.6, 'Chocolat': 0.65, 'Olive': 0.6, 'Kaki': 0.5, 'Camel': 0.35 },
  'Camel': { 'Denim': 0.75, 'Bleu clair': 0.6, 'Chocolat': 0.6, 'Marron': 0.5, 'Olive': 0.6, 'Kaki': 0.5, 'Bordeaux': 0.65, 'Vert sapin': 0.7, 'Sauge': 0.6 },
  'Kaki': { 'Denim': 0.6, 'Marron': 0.6, 'Chocolat': 0.5, 'Rouille': 0.5, 'Moutarde': 0.3, 'Olive': 0.25, 'Bleu clair': 0.4 },
  'Olive': { 'Denim': 0.6, 'Marron': 0.6, 'Chocolat': 0.55, 'Rouille': 0.55, 'Bleu clair': 0.45, 'Rose poudré': 0.45 },
  'Denim': { 'Marron': 0.6, 'Bordeaux': 0.6, 'Bleu clair': 0.3, 'Rouille': 0.5, 'Moutarde': 0.4 },
  'Marron': { 'Bleu clair': 0.7, 'Chocolat': 0.3 },
  'Chocolat': { 'Bleu clair': 0.65, 'Rose poudré': 0.45 },
  'Bordeaux': { 'Rouge': -0.5, 'Rose': -0.3 },
};
const PAIR = new Map();
for (const [a, row] of Object.entries(PAIRS))
  for (const [b, v] of Object.entries(row)) {
    PAIR.set(a + '|' + b, v);
    PAIR.set(b + '|' + a, v);
  }

const FAMILY = {
  earth: ['Beige', 'Camel', 'Marron', 'Chocolat', 'Écru', 'Kaki', 'Olive', 'Rouille', 'Moutarde'],
  mono: ['Noir', 'Anthracite', 'Gris', 'Gris clair', 'Blanc', 'Argenté'],
  blue: ['Marine', 'Denim', 'Bleu clair', 'Bleu', 'Bleu roi'],
};
const familyOf = (n) => Object.keys(FAMILY).find((k) => FAMILY[k].includes(n)) || null;

/* ---------------- Deux couches qui se touchent ---------------- */

const LAB = new WeakMap();
function labOf(color) {
  const key = typeof color === 'object' ? color : { name: color };
  let v = LAB.get(key);
  if (!v) {
    const ci = colorInfo(key);
    v = { ...rgbToLab(hexToRgb(ci.hex)), name: ci.name, fam: familyOf(ci.name) };
    LAB.set(key, v);
  }
  return v;
}

/**
 * Le haut porté sous un pull (ou une veste ouverte) : le clair dessous, le foncé dessus. Un t-shirt
 * clair détache le col ; deux foncés presque pareils (anthracite et marine) ont l'air d'une erreur.
 * Même couleur exactement : ton sur ton, ni mieux ni moins bien. Renvoie { v, kind }.
 */
export function layerMatch(under, over) {
  if (!under || !over) return { v: 0, kind: '' };
  const a = labOf(under), b = labOf(over);
  const dE = deltaE(a, b), gap = a.L - b.L;
  if (dE < 8) return { v: 0, kind: 'twin' };
  if (a.L >= 70 && b.L >= 70) return { v: 0.12, kind: 'pale' };
  if (gap >= 28 && a.L >= 55) return { v: 0.3, kind: 'light' };
  if (a.L < 45 && b.L < 45 && dE < 30) {
    if (a.fam === b.fam) return a.fam === 'blue' ? { v: 0, kind: 'twin' } : { v: -0.6, kind: 'blur' };
    return { v: -1.1, kind: 'blur' };
  }
  if (gap <= -20 && a.L < 62) return { v: -0.55, kind: 'dark' };
  return { v: 0, kind: '' };
}

/** Le t-shirt (ou la chemise) d'une tenue face à ce qui le recouvre. */
export function collarMatch(c) {
  const top = c?.top?.colors?.[0];
  const over = c?.knit || c?.outer;
  if (!top || !over?.colors?.[0]) return { v: 0, kind: '' };
  const m = layerMatch(top, over.colors[0]);
  if (c.knit) return m;
  // sous une veste ouverte on voit tout le t-shirt : seul le presque pareil (anthracite et marine) gêne
  return m.kind === 'blur' && familyOf(colorInfo(top).name) !== familyOf(colorInfo(over.colors[0]).name) ? { v: -0.6, kind: 'blur' } : { v: 0, kind: '' };
}
/** Couleurs qui se confondent ou foncé sous clair : une tenue préparée comme ça laisse sa place. */
export const collarClash = (c) => ['blur', 'dark'].includes(collarMatch(c).kind);

// Phrases pour les grands classiques
const CLASSIC = {
  'Marine|Camel': "Marine et camel : l'accord intemporel",
  'Marine|Beige': 'Marine et beige : un classique élégant',
  'Marine|Gris clair': 'Marine et gris : la valeur sûre du vestiaire masculin',
  'Marine|Gris': 'Marine et gris : la valeur sûre du vestiaire masculin',
  'Marine|Blanc': 'Marine et blanc : net et frais',
  'Marine|Écru': 'Marine et écru : doux et raffiné',
  'Noir|Blanc': 'Noir et blanc : le contraste graphique',
  'Noir|Gris clair': 'Noir et gris clair : sobre et moderne',
  'Noir|Camel': 'Noir et camel : chic et chaleureux',
  'Blanc|Denim': 'Jean et blanc : la base parfaite',
  'Écru|Denim': 'Jean et écru : naturel et lumineux',
  'Olive|Écru': 'Olive et écru : doux et naturel',
  'Kaki|Écru': 'Kaki et écru : doux et naturel',
  'Kaki|Blanc': 'Kaki et blanc : un contraste frais',
  'Olive|Blanc': 'Olive et blanc : un contraste frais',
  'Anthracite|Camel': 'Anthracite et camel : chaud et élégant',
  'Bleu clair|Marron': 'Bleu ciel et marron : raffiné',
  'Camel|Denim': 'Camel et jean : décontracté chic',
  'Écru|Chocolat': 'Chocolat et écru : la palette de la saison',
};
const classicText = (a, b) => CLASSIC[a + '|' + b] || CLASSIC[b + '|' + a] || null;

/* ---------------- Tendances ---------------- */

// Automne-hiver 2026 : tons chauds et sobres, coupes droites ou amples, superpositions.
const TRENDS = [
  { months: [9, 10, 11, 12, 1, 2, 3], label: 'automne-hiver', colors: ['Chocolat', 'Camel', 'Écru', 'Bordeaux', 'Gris', 'Anthracite', 'Marine', 'Marron'] },
];
function trendFor(date) {
  const m = Number(String(date || '').slice(5, 7)) || new Date().getMonth() + 1;
  return TRENDS.find((t) => t.months.includes(m)) || null;
}

/* ---------------- Coupes ---------------- */

const FIT_VOL = { 'Ajustée': 0, 'Droite': 1, 'Ample': 2, 'Oversize': 3 };
const SHAPE_VOL = { widepants: 2.5, cargo: 2, joggers: 1.5, jeans: 1, pants: 1, leggings: 0, shorts: 1, hoodie: 2, puffer: 2.5, parka: 2, coat: 1.5, bomber: 1.6, sweater: 1.4, tshirt: 1, shirt: 1 };
const SHORT_JACKETS = ['Blouson', 'Bomber', 'Veste en jean', 'Veste en cuir', 'Surchemise', 'Doudoune légère'];
const LONG_COATS = ['Manteau', 'Trench', 'Caban', 'Parka'];

const META = new WeakMap();
function meta(it) {
  let m = META.get(it);
  if (m) return m;
  const info = typeInfo(it.type, it.category);
  const ci = it.colors?.[0] ? colorInfo(it.colors[0]) : null;
  let vol = FIT_VOL[it.fit];
  if (vol == null && it.isoSpec?.fit) vol = { slim: 0, regular: 1, boxy: 2 }[it.isoSpec.fit];
  if (vol == null) vol = SHAPE_VOL[info.shape] ?? 1;
  m = {
    shape: info.shape,
    color: ci?.name || null,
    l: ci?.l ?? 0.5,
    h: ci?.h ?? 0,
    vol,
    denim: /Denim/i.test(it.material || '') || it.type === 'Jean' || it.type === 'Veste en jean',
    formality: it.formality ?? info.formality ?? 2,
    formal: (it.formality ?? info.formality ?? 2) >= 4,
    sport: !!info.sport,
    leather: ['Mocassins', 'Derbies', 'Richelieus', 'Boots', 'Chelsea boots', 'Bottines'].includes(it.type),
  };
  META.set(it, m);
  return m;
}

/* ---------------- Analyse d'une tenue ---------------- */

const capFirst = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
// pull ou sweat à col polo (ou col chemise) : il ne se porte pas sur un autre col
const COLLAR_KNIT = /\bcol (polo|chemise)\b|^Polo\b/i;
const hooded = (it, M) => /capuche|hoodie|\bhood/i.test(`${it.name || ''} ${it.type || ''}`) || M.get(it).shape === 'hoodie';

/**
 * Note de style d'une tenue (combinaison de cases) : couleurs, proportions, chaussures, denim,
 * tendance. Renvoie { score, color, silhouette, tip }.
 */
export function styleAnalysis(c, ctx = {}) {
  let score = 0;
  const parts = [c.outer, c.knit, c.top, c.dress, c.bottom, c.shoes].filter(Boolean);
  if (parts.length < 2) return { score: 0, parts: { color: 0, cut: 0, shoes: 0, trend: 0 }, issues: [] };
  const M = new Map(parts.map((p) => [p, meta(p)]));
  const upperOut = c.outer || c.knit || c.top || c.dress;
  const upper = c.knit || c.top || c.dress; // couche visible sous la veste
  const lower = c.bottom || c.dress;

  // Couleurs : accords pondérés par la visibilité de chaque pièce
  const vis = [];
  if (c.outer) vis.push([c.outer, 1]);
  if (c.knit) vis.push([c.knit, c.outer ? 0.8 : 1]);
  if (c.top) vis.push([c.top, c.knit ? 0.45 : c.outer ? 0.8 : 1]);
  if (c.dress) vis.push([c.dress, 1]);
  if (c.bottom) vis.push([c.bottom, 1]);
  if (c.shoes) vis.push([c.shoes, 0.5]);
  const issues = [];
  let sum = 0, wsum = 0, best = null, worst = null;
  for (let i = 0; i < vis.length; i++)
    for (let j = i + 1; j < vis.length; j++) {
      const a = M.get(vis[i][0]).color, b = M.get(vis[j][0]).color;
      if (!a || !b) continue;
      const w = vis[i][1] * vis[j][1];
      let v = a === b ? 0.2 : PAIR.get(a + '|' + b) ?? 0;
      sum += v * w;
      wsum += w;
      // accord principal à mettre en avant : haut visible / bas
      const key = (vis[i][0] === lower || vis[j][0] === lower) && vis[i][0] !== c.shoes && vis[j][0] !== c.shoes;
      if (a !== b && v >= 0.6 && vis[i][1] >= 0.6 && vis[j][1] >= 0.6 && (!best || v + (key ? 0.2 : 0) > best.v)) best = { a, b, v: v + (key ? 0.2 : 0) };
      if (a !== b && v <= -0.4 && vis[i][1] >= 0.45 && vis[j][1] >= 0.45 && (!worst || v < worst.v)) worst = { a, b, v };
    }
  const pairAvg = wsum ? sum / wsum : 0;
  score += pairAvg * 0.9;
  const nmc = (n) => (n === 'Denim' ? 'jean' : n.toLowerCase());
  if (worst) issues.push(`${capFirst(nmc(worst.a))} et ${nmc(worst.b)} : un accord à éviter`);
  let color = null;
  if (best) {
    const nm = (n) => (n === 'Denim' ? 'jean' : n.toLowerCase());
    const first = nm(best.a);
    color = classicText(best.a, best.b) || `${first[0].toUpperCase() + first.slice(1)} et ${nm(best.b)} : ${best.v >= 0.8 ? 'un accord sûr et élégant' : 'un accord harmonieux'}`;
  }

  // Camaïeu et monochrome
  const names = vis.filter(([p]) => p !== c.shoes).map(([p]) => M.get(p).color).filter(Boolean);
  const fams = new Set(names.map(familyOf));
  const ls = vis.filter(([p]) => p !== c.shoes).map(([p]) => M.get(p).l);
  const spread = Math.max(...ls) - Math.min(...ls);
  // les grandes pièces, celles qu'on voit d'abord (sans le t-shirt caché sous un pull ni les chaussures)
  const big = vis.filter(([p, w]) => p !== c.shoes && w >= 0.8).map(([p]) => M.get(p).color).filter(Boolean);
  const grey = greyOnGrey(big);
  if (grey) {
    score -= 0.15;
    color = null;
    issues.push('Gris sur gris : une couleur, du blanc ou du bleu réveillerait la tenue');
  } else if (big.length >= 2 && new Set(big).size === 1) {
    score += 0.1;
    color = `${capFirst(nmc(big[0]))} de haut en bas : une seule couleur, simple et net`;
  }
  // Les accords qui marchent à tous les coups (rouge, bleu et noir ; bordeaux et marine…)
  const palette = paletteIn(vis.filter(([p, w]) => w >= 0.8 || p === c.shoes).map(([p]) => M.get(p).color));
  if (palette) { score += palette.bonus; color = `${palette.label} : un accord qui marche à tous les coups`; }
  if (!grey && names.length >= 2 && fams.size === 1 && !fams.has(null) && new Set(names).size >= 2 && spread >= 0.18) {
    const f = [...fams][0];
    if (f === 'mono' && !names.every((n) => n === 'Noir' || n === 'Anthracite')) { score += 0.15; color = color || 'Noir, gris, blanc : le monochrome graphique'; }
    if (f === 'earth') { score += 0.2; color = 'Camaïeu de tons chauds : très tendance'; }
    if (f === 'blue' && !names.includes('Noir')) { score += 0.12; color = color || 'Camaïeu de bleus maîtrisé'; }
  }
  // Au col : ce qui dépasse du pull. Sous un pull, un haut clair passe devant un ton sur ton (ce petit
  // écart oriente le choix sans toucher la note, et sans pousser à mettre un pull quand il fait doux).
  const col = collarMatch(c);
  const bonus = c.knit && c.top && col.v === 0 ? -0.2 : 0;
  if (col.v < 0) {
    score += col.v;
    const over = c.knit || c.outer;
    const tn = nmc(M.get(c.top).color), on = nmc(M.get(over).color);
    const what = { shirt: 'une chemise', polo: 'un polo' }[M.get(c.top).shape] || 'un t-shirt';
    const e = what === 'une chemise' ? 'e' : '';
    const best = labOf(over.colors[0]).L >= 70 ? `blanc${e ? 'he' : ''} ou bleu clair` : e ? 'blanche ou bleu clair' : 'blanc ou gris clair';
    const pre = col.kind === 'dark' ? `${capFirst(tn)} sous du ${on} : le foncé dessous alourdit le col` : `${capFirst(tn)} et ${on} se confondent au col`;
    issues.push(`${pre}, mets plutôt ${what} ${best}`);
  }
  // Contraste haut / bas : structure la silhouette
  if (upperOut && c.bottom) {
    const d = Math.abs(M.get(upperOut).l - M.get(c.bottom).l);
    if (d >= 0.3) { score += 0.1; color = color || 'Contraste clair-foncé qui structure la tenue'; }
    else if (d < 0.08 && M.get(upperOut).color !== M.get(c.bottom).color && familyOf(M.get(upperOut).color) !== familyOf(M.get(c.bottom).color)) {
      score -= 0.15;
      issues.push('Haut et bas de tons très proches sans être assortis : la tenue manque de relief');
    }
  }
  // Pas plus de 3 couleurs bien visibles (hors chaussures et pièce cachée sous un pull)
  const distinct = new Set(vis.filter(([p, w]) => p !== c.shoes && w >= 0.8).map(([p]) => M.get(p).color).filter(Boolean)).size;
  if (distinct >= 4) {
    score -= 0.2 * (distinct - 3);
    issues.push(`${distinct} couleurs bien visibles : au-delà de trois, la tenue s'éparpille`);
  }
  const colorPart = score;

  // Proportions
  let silhouette = null;
  if (lower && c.bottom && upperOut) {
    const uo = M.get(upperOut).vol;
    const ui = upper ? M.get(upper).vol : uo;
    const up = c.outer ? 0.6 * uo + 0.4 * ui : ui;
    const bv = M.get(c.bottom).vol;
    if (up >= 2.3 && bv >= 2.3) { score -= 0.35; issues.push('Tout est ample en haut comme en bas : la silhouette se perd'); }
    else if (up <= 1.3 && bv >= 2.3) { score += 0.2; silhouette = 'Haut net et pantalon large : la silhouette tendance'; }
    else if (up >= 1.8 && bv >= 0.8 && bv <= 1.6) { score += 0.2; silhouette = 'Haut ample, pantalon droit : proportions équilibrées'; }
    else if (up >= 1.8 && bv < 0.6) score += 0.05;
    else if (up < 0.6 && bv < 0.6) { score -= 0.15; issues.push('Tout est ajusté : un peu daté, mise sur un volume plus ample en haut ou en bas'); }
    if (c.outer && LONG_COATS.includes(c.outer.type) && bv >= 2 && up <= 1.6) silhouette = "Manteau long et pantalon ample : l'allure fluide de l'hiver";
    if (c.outer && SHORT_JACKETS.includes(c.outer.type) && bv >= 0.8) {
      score += 0.12;
      silhouette = silhouette || 'Veste courte sur pantalon droit : la jambe paraît plus longue';
    }
    if (bv < 0.6 && c.bottom.type === 'Jean') score -= 0.05; // le slim n'est plus dans l'air du temps
  }
  // Les tiers : un haut court et un pantalon qui monte à la taille, la jambe paraît plus longue
  const third = thirds(c, ctx.prefs?.answers?.tuck);
  if (third) {
    score += third === 'jacket' ? 0.15 : 0.12;
    silhouette = `Un tiers en haut, deux tiers en bas : ${third === 'jacket' ? 'veste courte' : 'haut rentré'} et pantalon taille haute`;
  }
  // Superposition de matières (hiver)
  if (c.outer && c.knit && c.top) {
    const mats = new Set([c.outer, c.knit, c.top].map((p) => (p.material || '').toLowerCase()).filter(Boolean));
    if (mats.size >= 2) { score += 0.06; silhouette = silhouette || 'Superposition de matières, très hiver'; }
  }
  // Cols et capuches qui se superposent
  if (c.knit && c.top && COLLAR_KNIT.test(`${c.knit.name || ''} ${c.knit.type || ''}`) && ['shirt', 'polo'].includes(M.get(c.top).shape)) {
    score -= 0.35;
    issues.push(`Col polo sur un col ${M.get(c.top).shape === 'shirt' ? 'de chemise' : 'de polo'} : deux cols qui se chevauchent, mets plutôt un t-shirt dessous`);
  }
  if (c.outer && c.knit && hooded(c.outer, M) && hooded(c.knit, M)) {
    score -= 0.3;
    issues.push('Deux capuches l’une sur l’autre : ça fait un gros bourrelet au col');
  }

  const cutPart = score - colorPart;
  // Denim sur denim
  const den = parts.filter((p) => M.get(p).denim && p !== c.shoes);
  if (den.length >= 2) {
    const [a, b] = den.map((p) => M.get(p));
    if (Math.abs(a.l - b.l) < 0.12) { score -= 0.6; issues.push('Jean sur jean du même bleu : à éviter'); }
    else score += 0.05;
  }
  const denimPart = score - colorPart - cutPart;

  // Chaussures
  const A = ctx.prefs?.answers || {};
  if (c.shoes) {
    const sh = M.get(c.shoes);
    const bt = c.bottom ? M.get(c.bottom) : null;
    if (bt && bt.color === 'Noir' && ['Marron', 'Chocolat', 'Camel'].includes(sh.color) && sh.leather) { score -= 0.5; issues.push('Chaussures marron avec un pantalon noir : préfère du noir'); }
    if (bt && ['joggers', 'cargo', 'shorts'].includes(bt.shape) && sh.formality >= 4) { score -= 0.8; issues.push('Chaussures habillées avec un bas décontracté : prends des baskets'); }
    if (bt && bt.formal && sh.sport) { score -= 0.8; issues.push('Chaussures de sport avec un pantalon habillé'); }
    if (bt && bt.formal && sh.shape === 'sneaker' && sh.l > 0.8) {
      // tu as dit si tu aimes ou non les baskets avec un pantalon habillé
      if (A.smartSneakers === 'no') { score -= 0.4; issues.push('Baskets avec un pantalon habillé : tu m’as dit ne pas aimer'); }
      else { score += A.smartSneakers === 'yes' ? 0.25 : 0.15; silhouette = silhouette || 'Pantalon habillé et baskets blanches : le smart casual moderne'; }
    }
    if (bt && bt.shape === 'shorts' && ['boot', 'tallboot'].includes(sh.shape)) { score -= 0.6; issues.push('Des boots avec un short : à éviter'); }
    // pantalon un peu long sur des chaussures à semelle basse : il traîne par terre
    if (dragsOnFloor(c.bottom, c.shoes, ctx.prefs)) { score -= 0.5; issues.push(`${bottomWord(c.bottom)} traîne par terre avec ces chaussures basses : prends une paire plus haute, ou fais un revers`); }
  }
  const shoesPart = score - colorPart - cutPart - denimPart;

  // Tendance de la saison
  const trend = trendFor(ctx.date);
  let trendNote = null;
  if (trend) {
    const tc = [...new Set(names.filter((n) => trend.colors.includes(n)))];
    score += Math.min(0.12, tc.length * 0.04);
    if (tc.some((n) => ['Chocolat', 'Camel', 'Écru', 'Bordeaux'].includes(n))) trendNote = `Couleur phare de l'${trend.label} : ${tc.find((n) => ['Chocolat', 'Camel', 'Écru', 'Bordeaux'].includes(n)).toLowerCase()}`;
  }

  const breakdown = { color: colorPart + denimPart, cut: cutPart, shoes: shoesPart, trend: score - colorPart - cutPart - denimPart - shoesPart };
  return { score: score + bonus, collar: col, palette, color, silhouette, trend: trendNote, tip: stylingTip(c, M, A), parts: breakdown, issues };
}

/** Un conseil pour porter la tenue. */
function stylingTip(c, M, A = {}) {
  const top = c.top ? M.get(c.top) : null;
  const knit = c.knit ? M.get(c.knit) : null;
  const bottom = c.bottom ? M.get(c.bottom) : null;
  const shoes = c.shoes ? M.get(c.shoes) : null;
  if (c.top && c.knit && top.shape === 'shirt') return 'Laisse dépasser le col et les poignets de la chemise du pull.';
  if (c.knit && /zip/i.test(c.knit.name || '') && c.top) return `Ouvre un peu le zip pour laisser voir le col ${top.shape === 'polo' ? 'du polo' : top.shape === 'shirt' ? 'de la chemise' : 'du t-shirt'}.`;
  if (c.knit && knit.shape === 'hoodie' && c.outer) return 'Sors la capuche par-dessus le col de la veste.';
  if (c.top && !c.knit && bottom && bottom.vol >= 2.3 && top.shape === 'tshirt' && A.tuck !== 'never') return 'Rentre légèrement le t-shirt devant pour marquer la taille.';
  if (bottom && c.bottom.type === 'Jean' && shoes && shoes.shape === 'boot' && A.cuff !== 'no') return 'Fais un petit revers au bas du jean, juste au-dessus des boots.';
  if (bottom && bottom.formal && shoes && shoes.shape === 'sneaker') return 'Le pantalon doit tomber juste sur la basket, sans plis.';
  if (c.outer && c.outer.type === 'Veste en cuir') return 'Remonte légèrement les manches de la veste : plus décontracté.';
  if (c.top && top.shape === 'polo' && !c.knit) return A.tuck === 'never' ? 'Polo boutonné à moitié, porté par-dessus le pantalon : net et décontracté.' : 'Polo boutonné à moitié et rentré dans le pantalon : propre et net.';
  return null;
}
