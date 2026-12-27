// Deux idées simples pour qu'une tenue marche, d'après la vidéo « The Cold Case, épisode 2 : Nothing to wear » :
// 1. Les proportions : la tenue se découpe en tiers. Un haut court (un tiers) et un pantalon taille haute
//    (deux tiers) allongent la silhouette.
// 2. Les couleurs : mieux que du gris sur gris, des accords qui marchent à tous les coups ; dans le doute,
//    une seule couleur de haut en bas.
// Module pur (sans DOM ni stockage), testé par tests/run.mjs.
import { typeInfo } from './taxonomy.js';
import { colorByName } from './colors.js';

const BLUES = ['Bleu', 'Bleu roi', 'Denim', 'Bleu clair', 'Marine'];

/**
 * Les accords : chaque case accepte des couleurs voisines. Le bleu qui va avec le noir n'est jamais du marine.
 * bonus : ce que l'accord ajoute à la tenue (moins pour les tons naturels, déjà bien notés deux à deux).
 */
export const PALETTES = [
  { id: 'red', label: 'Rouge, bleu et noir', bonus: 0.25, slots: [['Rouge'], BLUES.filter((c) => c !== 'Marine'), ['Noir']] },
  { id: 'yellow', label: 'Jaune, bleu et blanc', bonus: 0.25, slots: [['Jaune', 'Moutarde'], BLUES, ['Blanc', 'Écru']] },
  { id: 'earth', label: 'Bleu, marron et vert', bonus: 0.05, slots: [BLUES, ['Marron', 'Chocolat', 'Camel'], ['Vert', 'Vert sapin', 'Olive', 'Kaki']] },
  { id: 'burgundy', label: 'Bordeaux et marine', bonus: 0.15, slots: [['Bordeaux'], ['Marine']] },
];
const GREYS = ['Gris', 'Gris clair', 'Anthracite'];
export const isGrey = (name) => GREYS.includes(name);

/** L'accord réuni par ces couleurs (celles qu'on voit), ou null. Jamais avec marine et noir ensemble, ni une couleur vive de trop. */
export function paletteIn(names) {
  if (names.includes('Marine') && names.includes('Noir')) return null;
  return PALETTES.find((p) => p.slots.every((s) => s.some((c) => names.includes(c))) && names.every((n) => colorByName(n)?.neutral || p.slots.flat().includes(n))) || null;
}

/** Que du gris sur les grandes pièces, sans rien pour réveiller la tenue. */
export const greyOnGrey = (names) => names.length >= 2 && names.every(isGrey);

const txt = (it) => `${it?.type || ''} ${it?.name || ''} ${it?.notes || ''}`;
const SHORT = ['Blouson', 'Bomber', 'Veste en jean', 'Veste en cuir', 'Harrington', 'Teddy', 'Doudoune légère'];

/** Pantalon qui se porte haut, à la taille : c'est lui qui donne les deux tiers du bas. */
export function highWaist(it) {
  if (it?.category !== 'bottom' || /taille basse|low[- ]?(rise|waist)/i.test(txt(it))) return false;
  const shape = typeInfo(it.type, 'bottom').shape;
  return /taille haute|high[- ]?(rise|waist)|pliss|pince|pleat/i.test(txt(it)) || shape === 'widepants';
}

/** Veste ou haut qui s'arrête à la taille. */
export const shortUpper = (it) => !!it && (/\bcourte?\b|crop|boxy/i.test(`${it.type || ''} ${it.name || ''}`) || (it.category === 'outer' && SHORT.includes(it.type)));

/** Haut fin qu'on peut rentrer dans le pantalon : t-shirt, polo, chemise. */
const tuckable = (it) => ['tshirt', 'longsleeve', 'tank', 'polo', 'shirt', 'blouse'].includes(typeInfo(it?.type, it?.category).shape);

/**
 * Un tiers en haut, deux tiers en bas : 'jacket' (veste courte), 'tuck' (haut rentré) ou null.
 * tuck : ta réponse « rentrer tes hauts » (never, sometimes, often).
 */
export function thirds(c, tuck) {
  if (!highWaist(c?.bottom)) return null;
  if (c.outer) return shortUpper(c.outer) ? 'jacket' : null;
  if (c.knit) return shortUpper(c.knit) ? 'jacket' : null;
  return c.top && tuckable(c.top) && tuck !== 'never' ? 'tuck' : null;
}

const SEEN = ['bottom', 'outer', 'knit', 'top', 'shoes'];
const order = (i) => SEEN.indexOf(i.category) + (/Coupe-vent|Imperméable/.test(i.type) ? 0.5 : 0);
/**
 * L'accord qu'une couleur achetée réunirait avec ce que tu as déjà : { palette, pieces } ou null.
 * Chaque couleur doit venir d'une autre sorte de pièce, sinon on ne peut pas les porter ensemble.
 */
export function paletteWith(color, category, items) {
  // en exemple, d'abord les grandes pièces qu'on voit (un jean, un manteau), les chaussures en dernier
  const pool = items.filter((i) => i.category !== category && SEEN.includes(i.category) && i.colors?.[0]).sort((a, b) => order(a) - order(b));
  for (const palette of PALETTES) {
    const mine = palette.slots.findIndex((s) => s.includes(color));
    if (mine < 0) continue;
    const pieces = fill(palette.slots.filter((_, i) => i !== mine), pool, []);
    if (pieces) return { palette, pieces };
  }
  return null;
}
function fill(slots, pool, used) {
  if (!slots.length) return used;
  for (const it of pool) {
    if (!slots[0].includes(it.colors[0].name) || used.some((u) => u.category === it.category)) continue;
    const rest = fill(slots.slice(1), pool, [...used, it]);
    if (rest) return rest;
  }
  return null;
}
/** « Rouge, bleu et noir avec « Jean bleu » et « Manteau noir » : un accord qui marche. » */
export const paletteWhy = ({ palette, pieces }) => `${palette.label}, avec ${pieces.map((p) => `«\u00a0${p.name}\u00a0»`).join(' et ')} : un accord qui marche.`;
