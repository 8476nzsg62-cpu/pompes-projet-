// Fiche complète ou non : ce qui manque sur une pièce (mesures, taille, prix…).
import { garmentFields } from './morpho.js';

const CLOTHES = ['top', 'knit', 'dress', 'bottom', 'outer'];
const wears = (it) => CLOTHES.includes(it.category);

/** Mesures remplies et attendues : { done, total } (total 0 : rien à mesurer, comme des chaussures). */
export function measureCount(it) {
  const fields = garmentFields(it);
  return { done: fields.filter((f) => it.measures?.[f.id] != null).length, total: fields.length };
}

const text = (v) => !!String(v ?? '').trim();

/**
 * Les infos d'une fiche, de la plus utile à la moins utile. Les saisons, occasions et styles n'y sont
 * pas : l'app les propose toute seule, et une saison vide veut dire « toutes ».
 */
export const INFOS = [
  { id: 'measures', label: 'Mesures', icon: 'ruler', on: (it) => garmentFields(it).length > 0, ok: (it) => measureCount(it).done === measureCount(it).total },
  { id: 'size', label: 'Taille', icon: 'hanger', on: (it) => it.category !== 'accessory', ok: (it) => text(it.size) },
  { id: 'price', label: 'Prix', icon: 'euro', on: () => true, ok: (it) => it.price != null && it.price !== '' },
  { id: 'brand', label: 'Marque', icon: 'tag', on: () => true, ok: (it) => text(it.brand) },
  { id: 'material', label: 'Matière', icon: 'layers', on: (it) => it.category !== 'accessory', ok: (it) => text(it.material) },
  { id: 'fit', label: 'Coupe', icon: 'tshirt', on: wears, ok: (it) => text(it.fit) },
  { id: 'colors', label: 'Couleur', icon: 'palette', on: () => true, ok: (it) => !!it.colors?.length },
  { id: 'photo', label: 'Photo', icon: 'photo', on: () => true, ok: (it) => !!(it.photo || it.cutout || it.shot) },
];

/** Ce qui manque sur la fiche, sans les infos que tu as passées. */
export const missingInfos = (it) => INFOS.filter((x) => x.on(it) && !x.ok(it) && !(it.skipInfo || []).includes(x.id));

/** « Mesures 2/4 » quand c'est commencé, sinon « Mesures ». */
export function infoLabel(info, it) {
  if (info.id !== 'measures') return info.id === 'size' && it.category === 'shoes' ? 'Pointure' : info.label;
  const { done, total } = measureCount(it);
  return done ? `Mesures ${done}/${total}` : 'Mesures';
}

/** Résumé court pour une vignette : « Mesures, prix +1 ». first : l'info filtrée, écrite en premier. */
export function missingLabel(it, first = '', max = 2) {
  const list = missingInfos(it).sort((a, b) => (b.id === first) - (a.id === first)).map((x, i) => (i ? infoLabel(x, it).toLowerCase() : infoLabel(x, it)));
  return list.slice(0, max).join(', ') + (list.length > max ? ` +${list.length - max}` : '');
}

/** Le dressing vu par ses manques : { items, total, counts: { measures: 12… } } (pièces archivées exclues). */
export function completeness(items) {
  const mine = items.filter((i) => i.status !== 'archived');
  const counts = {};
  const todo = mine.filter((it) => {
    const miss = missingInfos(it);
    for (const x of miss) counts[x.id] = (counts[x.id] || 0) + 1;
    return miss.length > 0;
  });
  return { items: todo, total: mine.length, counts };
}
