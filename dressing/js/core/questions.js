// Questions pour mieux te connaître : ton style, ta vie, ta façon de porter tes vêtements.
// Chaque réponse est enregistrée dans le profil (profile.answers) et change les tenues proposées
// (voir engine.js et style.js). Viennent ensuite des questions sur tes pièces : chaleur, coup de cœur.

import { OCCASIONS } from './taxonomy.js';
import { wearCountMap } from './engine.js';

const opt = (value, label, sub = '') => ({ value, label, sub });

export const PROFILE_QUESTIONS = [
  {
    id: 'styles',
    q: 'Quels styles te ressemblent ?',
    sub: 'Choisis-en un ou plusieurs.',
    multi: true,
    options: ['Minimaliste', 'Casual', 'Streetwear', 'Classique', 'Workwear', 'Sportswear', 'Preppy', 'Chic', 'Vintage', 'Rock'].map((x) => opt(x, x)),
    get: (p) => (p.likedStyles?.length ? p.likedStyles : null),
    set: (p, v) => ({ likedStyles: v, dislikedStyles: (p.dislikedStyles || []).filter((x) => !v.includes(x)) }),
  },
  {
    id: 'workDress',
    q: 'Pour aller travailler, tu t’habilles comment ?',
    options: [opt('casual', 'Décontracté', 'Jean, sweat, baskets'), opt('smart', 'Soigné, sans costume', 'Chemise, chino, pull'), opt('formal', 'Habillé', 'Costume ou blazer')],
  },
  {
    id: 'occasions',
    q: 'Tes journées ressemblent surtout à…',
    sub: 'Plusieurs réponses possibles.',
    multi: true,
    options: OCCASIONS.filter((o) => ['casual', 'work', 'school', 'sport', 'evening', 'date', 'travel', 'home'].includes(o.id)).map((o) => opt(o.id, o.label)),
    get: (p) => (p.occasions?.length ? p.occasions : null),
    set: (p, v) => ({ occasions: v }),
  },
  {
    id: 'thermal',
    q: 'Côté température, tu es plutôt…',
    options: [opt('cold', 'Frileux', 'J’ai vite froid'), opt('normal', 'Dans la moyenne'), opt('warm', 'J’ai vite chaud')],
  },
  {
    id: 'commute',
    q: 'Tu te déplaces surtout…',
    sub: 'Pour savoir à quel point tu es exposé au froid et à la pluie.',
    options: [opt('walk', 'À pied ou en transports'), opt('bike', 'À vélo ou en trottinette'), opt('car', 'En voiture')],
  },
  {
    id: 'fitTop',
    q: 'Tes hauts, tu les préfères…',
    options: [opt('fitted', 'Près du corps'), opt('regular', 'Coupe droite'), opt('loose', 'Amples, oversize')],
  },
  {
    id: 'fitBottom',
    q: 'Et tes pantalons ?',
    options: [opt('slim', 'Slim, ajustés'), opt('straight', 'Droits'), opt('wide', 'Larges')],
  },
  {
    id: 'colors',
    q: 'Côté couleurs…',
    options: [
      opt('neutral', 'Que des neutres', 'Noir, blanc, gris, marine, beige, kaki'),
      opt('touch', 'Des neutres et une touche de couleur'),
      opt('bold', 'J’aime la couleur'),
    ],
  },
  {
    id: 'patterns',
    q: 'Les motifs (rayures, carreaux, imprimés)…',
    options: [opt('plain', 'Je préfère l’uni'), opt('some', 'De temps en temps'), opt('love', 'J’adore')],
  },
  {
    id: 'layers',
    q: 'Les superpositions (t-shirt sous un sweat, chemise sous un pull)…',
    options: [opt('love', 'J’aime bien'), opt('min', 'Le moins possible')],
  },
  {
    id: 'smartSneakers',
    q: 'Des baskets avec un pantalon habillé ?',
    options: [opt('yes', 'Oui, j’aime bien'), opt('no', 'Non, pas pour moi')],
  },
  {
    id: 'tuck',
    q: 'Rentrer ton t-shirt ou ton polo dans le pantalon ?',
    options: [opt('never', 'Jamais'), opt('sometimes', 'Parfois'), opt('often', 'Souvent')],
  },
  {
    id: 'cuff',
    q: 'Un petit revers au bas du jean ?',
    options: [opt('yes', 'Oui'), opt('no', 'Non')],
  },
  {
    id: 'accessories',
    q: 'Les accessoires (montre, casquette, bonnet, bijoux)…',
    options: [opt('often', 'Tous les jours'), opt('sometimes', 'De temps en temps'), opt('rarely', 'Rarement')],
  },
  {
    id: 'shoesRain',
    q: 'Tes baskets claires, quand il pleut ?',
    options: [opt('ok', 'Je les mets quand même'), opt('avoid', 'J’évite')],
  },
];

const PQ = Object.fromEntries(PROFILE_QUESTIONS.map((q) => [q.id, q]));

const WARMTH_OPTIONS = [opt(1, 'Très fin'), opt(2, 'Léger'), opt(3, 'Normal'), opt(4, 'Chaud'), opt(5, 'Très chaud')];
const RATING_OPTIONS = [opt(5, 'Je l’adore'), opt(4, 'Je l’aime bien'), opt(3, 'Ça va'), opt(2, 'Bof')];
const WARMTH_CATS = ['knit', 'outer', 'bottom'];

/** Questions sur une pièce : sa chaleur réelle (pulls, vestes, pantalons), puis ce que tu en penses. */
const warmthQuestion = (item) =>
  WARMTH_CATS.includes(item.category)
    ? [{ id: 'w:' + item.id, kind: 'item', field: 'warmth', itemId: item.id, q: `« ${item.name || 'Cette pièce'} », côté chaleur, c’est…`, sub: 'Pour ne te le proposer que quand il fait le bon temps.', options: WARMTH_OPTIONS }]
    : [];
const ratingQuestion = (item) => [
  { id: 'r:' + item.id, kind: 'item', field: 'rating', itemId: item.id, q: `« ${item.name || 'Cette pièce'} », tu l’aimes comment ?`, sub: 'Je te proposerai plus souvent ce que tu préfères.', options: RATING_OPTIONS },
];

export const isAnswered = (p, id) => !!p?.answers && Object.prototype.hasOwnProperty.call(p.answers, id);

/** Valeur actuelle d'une question (pour présélectionner la réponse). */
export function currentValue(q, profile, items = []) {
  if (q.kind === 'item') {
    const it = items.find((i) => i.id === q.itemId);
    return it ? it[q.field] ?? null : null;
  }
  return q.get ? q.get(profile) : profile.answers?.[q.id] ?? null;
}

/** Toutes les questions possibles, dans l'ordre : ton profil, puis tes pièces les plus portées. */
export function allQuestions(state) {
  const items = (state.items || []).filter((i) => (i.status || 'active') !== 'archived' && !i.demo);
  const wear = wearCountMap(state.outfits || []);
  const ranked = [...items].sort((a, b) => (wear[b.id] || 0) - (wear[a.id] || 0) || (b.createdAt || 0) - (a.createdAt || 0));
  // la chaleur d'abord (c'est elle qui évite les erreurs de météo), puis les coups de cœur
  return [...PROFILE_QUESTIONS.map((q) => ({ ...q, kind: 'profile' })), ...ranked.flatMap(warmthQuestion), ...ranked.flatMap(ratingQuestion)];
}

/**
 * Les prochaines questions à poser (par séries courtes). Les questions passées reviennent
 * seulement quand il n'y a plus rien d'autre à demander.
 */
export function nextQuestions(state, n = 5) {
  const p = state.profile || {};
  const skipped = new Set(p.skipped || []);
  const all = allQuestions(state).filter((q) => !isAnswered(p, q.id));
  const fresh = all.filter((q) => !skipped.has(q.id));
  const prof = fresh.filter((q) => q.kind === 'profile');
  const items = fresh.filter((q) => q.kind === 'item');
  // une question sur une pièce dans chaque série, pour varier
  const out = [...prof.slice(0, items.length ? n - 1 : n)];
  for (const q of items) if (out.length < n) out.push(q);
  for (const q of prof.slice(out.length)) if (out.length < n) out.push(q);
  for (const q of all.filter((x) => skipped.has(x.id))) if (out.length < n) out.push(q);
  return out;
}

export function questionStats(state) {
  const p = state.profile || {};
  const all = allQuestions(state);
  const answered = all.filter((q) => isAnswered(p, q.id)).length;
  const profileAnswered = PROFILE_QUESTIONS.filter((q) => isAnswered(p, q.id)).length;
  return { total: all.length, answered, remaining: all.length - answered, profileAnswered, profileTotal: PROFILE_QUESTIONS.length };
}

/**
 * Ce qu'il faut enregistrer pour une réponse : { profile: patch du profil, item: pièce modifiée }.
 * (La sauvegarde elle-même est faite par l'interface, via le store.)
 */
export function answerPatch(state, q, value) {
  const p = state.profile || {};
  const answers = { ...(p.answers || {}), [q.id]: value };
  const skipped = (p.skipped || []).filter((x) => x !== q.id);
  if (q.kind === 'item') {
    const it = (state.items || []).find((i) => i.id === q.itemId);
    return { profile: { answers, skipped }, item: it ? { ...it, [q.field]: value } : null };
  }
  const def = PQ[q.id];
  return { profile: { ...(def?.set ? def.set(p, value) : {}), answers, skipped }, item: null };
}

export function skipPatch(state, q) {
  const p = state.profile || {};
  return { skipped: [...new Set([...(p.skipped || []), q.id])] };
}

/** Nombre de réponses données (pour le « je te connais à … % »). */
export function answeredCount(profile) {
  return Object.keys(profile?.answers || {}).length;
}
