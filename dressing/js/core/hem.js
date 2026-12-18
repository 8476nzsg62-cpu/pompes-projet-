// Pantalon un peu long et chaussures basses : le bas traîne par terre.
// Le pantalon est « long » si tu l'as dit (réglage de la fiche ou notes), ou si ses mesures le
// montrent ; les chaussures sont « basses » si tu l'as dit, ou si c'est un modèle connu à semelle
// fine (ex. Nike Killshot 2).
import { refLow } from './refs.js';
import { inseamExcess } from './morpho.js';

const SAYS_LONG = /\b(un peu|trop|assez|légèrement|legerement|bien|très|tres) longs?\b|\btra[iî]nen?t? (par terre|au sol|sur le sol)\b/i;
const SAYS_NOT_LONG = /\b(pas|jamais) (trop |assez |très |tres )?longs?\b/i;

/**
 * Le pantalon est-il un peu long (il casse beaucoup sur la chaussure) ?
 * measures: false → seulement ce que tu as dit (réglage ou notes), pas les mesures du vêtement.
 */
export function hemLong(item, prefs = {}, { measures = true } = {}) {
  if (!item || item.category !== 'bottom' || /short|bermuda/i.test(item.type || '')) return false;
  if (typeof item.hemLong === 'boolean') return item.hemLong;
  const notes = item.notes || '';
  if (SAYS_LONG.test(notes) && !SAYS_NOT_LONG.test(notes)) return true;
  if (!measures) return false;
  const x = inseamExcess(item, prefs?.body || {});
  return x != null && x > 1;
}

/** Les chaussures ont-elles une semelle basse (un pantalon long traîne par terre) ? */
export function lowShoe(item) {
  if (!item || item.category !== 'shoes') return false;
  if (typeof item.lowProfile === 'boolean') return item.lowProfile;
  return refLow(item);
}

/** Ce pantalon traîne-t-il par terre avec ces chaussures ? */
export const dragsOnFloor = (bottom, shoes, prefs) => !!bottom && !!shoes && lowShoe(shoes) && hemLong(bottom, prefs);

/** « Le jean », « Le pantalon large »… */
export const bottomWord = (b) => {
  const t = (b?.type || 'pantalon').toLowerCase();
  return `${/^[aeiouyéèh]/.test(t) ? 'L’' : 'Le '}${t}`;
};
