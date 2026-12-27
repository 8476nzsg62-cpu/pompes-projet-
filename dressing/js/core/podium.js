// Le podium des pièces qui manquent le plus à ton dressing.
// Trois choses comptent : l'importance de la pièce dans une garde-robe masculine bien construite
// (les règles de la mode), ce qu'elle apporterait à TON dressing (combien de tes pièces elle
// complète, tes couleurs, ton style, ta colorimétrie, la saison) et tes notes : chaque note que
// tu donnes au podium oriente le classement et les idées d'achat suivantes.
import { CATALOG, CATS, ideaCandidates, podiumTaste, tasteFactor, colorAdj, pairsOf } from './ideas.js';
import { wardrobeGaps } from './shopping.js';
import { fmtNote } from './rating.js';
import { colorInfo } from './colors.js';
import { paletteWhy } from './precepts.js';
import { typeInfo } from './taxonomy.js';

/*
 * Importance de chaque pièce dans une garde-robe masculine (0 à 1) et sa raison « mode ».
 * Les basiques polyvalents d'abord : ceux qui se combinent avec presque tout le reste.
 */
const ESSENTIAL = {
  whitesneakers: [1, 'La chaussure la plus polyvalente qui soit : du jean au pantalon à pinces.'],
  oxford: [0.95, 'La chemise de base : seule, sous un pull, rentrée ou ouverte.'],
  rawjean: [0.92, 'Le jean foncé uni s’habille plus facilement qu’un bleu délavé.'],
  merino: [0.9, 'Le pull fin qui se glisse partout : sur une chemise, sous une veste.'],
  chino: [0.9, 'L’alternative au jean indispensable : plus net, aussi facile.'],
  tee: [0.85, 'Un t-shirt épais uni : la base de la moitié de tes tenues.'],
  woolcoat: [0.85, 'Un vrai manteau en laine habille même un jean et un sweat.'],
  chelsea: [0.8, 'Une paire de boots en daim : le pont entre baskets et chaussures habillées.'],
  belt: [0.75, 'Une ceinture en cuir assortie à tes chaussures termine une tenue rentrée.'],
  overshirt: [0.75, 'La couche entre la chemise et la veste : très facile à porter.'],
  pleated: [0.72, 'Porté à la taille, il donne deux tiers de jambe : la silhouette s’allonge.'],
  turtle: [0.66, 'Le col roulé fin remplace la chemise sous un manteau.'],
  peacoat: [0.62, 'Un caban : chaud, intemporel et décontracté.'],
  knitpolo: [0.62, 'Plus habillé qu’un t-shirt, plus souple qu’une chemise.'],
  scarf: [0.6, 'L’écharpe en laine apporte couleur et matière à un manteau sombre.'],
  cord: [0.6, 'Le velours côtelé change du jean tout l’hiver.'],
  blazer: [0.6, 'Un blazer non doublé se porte même sur un t-shirt.'],
  rain: [0.6, 'Sans veste imperméable, la pluie gâche une tenue.'],
  workboots: [0.58, 'Des boots robustes pour la pluie et le froid.'],
  chunky: [0.58, 'Une grosse maille donne du relief aux tenues d’hiver.'],
  suedederby: [0.56, 'Des derbies en daim, plus décontractées que le cuir lisse.'],
  cardigan: [0.55, 'Le cardigan remplace la veste à l’intérieur.'],
  loafers: [0.55, 'Des mocassins : élégant sans être strict.'],
  trench: [0.55, 'Le classique de la mi-saison, qui protège de la pluie.'],
  parka: [0.55, 'Pour les vrais froids et la pluie.'],
  blackjean: [0.55, 'Un jean noir fait ressortir tout ce qui est clair.'],
  denimjacket: [0.52, 'La veste décontractée par excellence.'],
  chore: [0.5, 'La veste de travail en toile va avec tous les jeans.'],
  ecrujean: [0.5, 'Un jean écru éclaire les tenues foncées.'],
  wide: [0.5, 'Taille haute et jambe ample, avec un haut court : la silhouette du moment.'],
  halfzip: [0.5, 'Le demi-zip : chaud, net, facile sur un polo.'],
  sweat: [0.5, 'Le sweat col rond, plus net qu’un hoodie.'],
  linen: [0.5, 'La chemise des beaux jours.'],
  suede: [0.5, 'Une veste en daim réveille les tenues neutres.'],
  chambray: [0.45, 'La chemise en denim va avec un chino comme avec un jean noir.'],
  bomber: [0.45, 'Court et net, il équilibre un pantalon large.'],
  retro: [0.45, 'Des baskets rétro en daim, pour une touche de couleur.'],
  shorts: [0.45, 'Un short en coton au-dessus du genou pour l’été.'],
  hoodie: [0.42, 'La superposition décontractée sous une veste.'],
  runner: [0.4, 'Les baskets running rétro, partout en ce moment.'],
  longsleeve: [0.4, 'Le t-shirt manches longues de la mi-saison.'],
  flannel: [0.4, 'Une flanelle à carreaux, chaude et décontractée.'],
  beanie: [0.4, 'Un bonnet côtelé, chaud et facile.'],
  watch: [0.4, 'Une montre simple : la finition d’une tenue.'],
  cargo: [0.35, 'Un cargo, utilitaire et décontracté.'],
  knitvest: [0.35, 'Un pull sans manches sur une chemise : touche rétro.'],
  fleece: [0.35, 'Une polaire épaisse, chaude et légère.'],
  gilet: [0.35, 'Une doudoune sans manches, sur un sweat ou sous un manteau.'],
  backpack: [0.3, 'Un sac à dos sobre qui ne casse pas la tenue.'],
  espadrilles: [0.3, 'Des espadrilles pour l’été.'],
  cap: [0.25, 'Une casquette pour le week-end.'],
};

/** Une paire qui tient la pluie et le froid : boots ou bottes, sauf en daim. */
const dryShoes = (i) => i.rainOk === true || (['boot', 'tallboot'].includes(typeInfo(i.type, 'shoes').shape) && !/daim|su[eè]de|nubuck|toile/i.test(`${i.name || ''} ${i.material || ''}`));
/** Nom d'une famille de pièces, pour dire ce que tu as déjà. */
const KIN = { Pull: 'pulls', Chino: 'pantalons', Pantalon: 'pantalons', 'Pantalon large': 'pantalons', Chemise: 'chemises', 'Chemise en lin': 'chemises', Baskets: 'paires de baskets', 'Sneakers blanches': 'paires de baskets', Running: 'paires de baskets' };

/** Combien de pièces de cette sorte il faut avant de ne plus « manquer ». */
const NEED = { tee: 2 };
/** Plus tu as de pièces du même genre (0, 1, 2, 3 et plus), moins la suivante « manque ». */
const KIN_LEFT = [1, 0.9, 0.75, 0.55];

const half = (x) => Math.round(x * 2) / 2;

/**
 * Classement des pièces qui manquent le plus. Renvoie [{ rank, kind, title, why, fashion,
 * category, type, colors, query, note, good, rating, ... }] (au plus `count`).
 */
export function missingPodium(items, prefs = {}, opts = {}) {
  const { count = 8, now = new Date() } = opts;
  const taste = podiumTaste(prefs);
  // les vrais trous du dressing (pas de manteau chaud, pas d'imperméable…) passent devant
  const gaps = wardrobeGaps(items, prefs).filter((g) => !g.orphan);
  const gapBoost = {};
  for (const g of gaps) gapBoost[g.type] = Math.max(gapBoost[g.type] || 0, g.priority <= 1 ? 1 : g.priority === 2 ? 0.85 : 0.7);
  // un manque précis (« un deuxième manteau chaud ») compte comme une pièce absente, même si tu en as une
  const gapKinds = new Set(gaps.filter((g) => g.priority <= 2 && g.kind).map((g) => g.kind));
  // aucune paire pour la pluie : des boots en cuir passent pour un vrai manque, pas pour une envie
  const shoes = (items || []).filter((i) => (i.status || 'active') === 'active' && i.category === 'shoes');
  const wetFeet = shoes.length > 0 && !shoes.some(dryShoes);
  // tu préfères les neutres : une seule pièce en couleur vive au podium, les autres restent neutres
  const calm = prefs.answers?.colors === 'neutral';
  const vivid = (x) => !colorInfo(x.s.color).neutral;
  const cands = ideaCandidates(items, prefs, { ...opts, gaps: [], now }).filter((c) => !c.e.fav && ESSENTIAL[c.kind]);
  const out = [];
  for (const c of cands) {
    // un manque précis donne aussi la couleur (le t-shirt clair qui va sous tes pulls)
    const wanted = gaps.find((g) => g.pick && g.kind === c.kind);
    const best = (wanted && wanted.colors.map((n) => c.scored.find((x) => x.c === n)).find(Boolean)) || c.scored[0];
    const [imp, fashion] = ESSENTIAL[c.kind];
    const urgent = wetFeet && c.kind === 'workboots';
    const essential = Math.max(imp, gapBoost[c.e.type] || 0, urgent ? 0.95 : 0);
    const need = NEED[c.kind] || 1;
    const same = best.s.same || 0;
    const missing = gapKinds.has(c.kind) ? 1 : same >= need ? (same >= need + 1 ? 0.12 : 0.3) : same > 0 ? 0.6 : KIN_LEFT[Math.min(3, best.s.kin || 0)];
    const fit = Math.max(0, Math.min(1.15, best.s.score));
    const factor = tasteFactor(taste, c.kind);
    if (factor === 0) continue;
    // un vrai manque passe devant une pièce qui ferait seulement un joli accord de couleurs
    const raw = (0.5 * essential + 0.5 * fit) * (0.3 + 0.7 * missing) * factor + (gapKinds.has(c.kind) ? 0.04 : 0);
    out.push({ c, best, raw, essential, fashion, missing, same, factor, urgent });
  }
  // Variété : pas trois pantalons sur le podium. Chaque pièce déjà retenue dans la même
  // catégorie fait un peu reculer les suivantes.
  out.sort((a, b) => b.raw - a.raw);
  const ranked = [];
  const perCat = {};
  const pool = [...out];
  while (pool.length && ranked.length < count) {
    let bi = 0, bv = -1;
    pool.forEach((x, i) => {
      const v = x.raw * Math.pow(0.86, perCat[x.c.cat] || 0);
      if (v > bv) { bv = v; bi = i; }
    });
    const [x] = pool.splice(bi, 1);
    x.rank = bv;
    perCat[x.c.cat] = (perCat[x.c.cat] || 0) + 1;
    if (calm && vivid(x.best) && ranked.some((r) => vivid(r.best))) x.best = x.c.scored.find((s) => !vivid(s)) || x.best;
    ranked.push(x);
  }
  return ranked.map((x, i) => {
    const { c, best } = x;
    const e = c.e;
    const title = e.fixed ? e.title : `${e.title} ${colorAdj(best.c, e.g, e.pl)}`;
    const alts = c.scored.filter((s) => s !== best && !(calm && vivid(s)) && s.s.score >= best.s.score - 0.12).slice(0, 2).map((s) => s.c);
    const why = [];
    const gap = gaps.find((g) => g.kind === c.kind && g.priority <= 2);
    if (gap) why.push(gap.short || gap.why);
    else if (x.urgent) why.push(shoes.length > 1 ? `Aucune de tes ${shoes.length} paires ne tient la pluie et le froid.` : 'Ta seule paire ne tient pas la pluie et le froid.');
    else if (best.s.twin) why.push(best.s.twin);
    else if (x.same === 0 && best.s.kin > 1 && KIN[e.type]) why.push(`Tu as déjà ${best.s.kin} ${KIN[e.type]}, mais aucun${/^(ch|pai)/.test(KIN[e.type]) ? 'e' : ''} comme ça.`);
    else if (x.same === 0) why.push('Rien de tel dans ton dressing.');
    else if (x.missing >= 0.6) why.push('Tu en as une seule, dans une autre couleur.');
    if (best.s.good >= 2) why.push(`Irait avec ${best.s.good} de tes pièces${best.s.bests[0] && !best.s.accord ? `, comme « ${best.s.bests[0].name} »` : ''}.`);
    if (best.s.accord) why.push(paletteWhy(best.s.accord));
    if (best.s.seasonHit) why.push(`Le ${best.c.toLowerCase()} fait partie de tes couleurs (${best.s.season}).`);
    else if (best.s.styleHit && !best.s.accord) why.push(`Dans l’esprit ${best.s.styleHit.toLowerCase()} que tu aimes.`);
    if (best.s.morphWhy) why.push(`Pour ta silhouette : ${best.s.morphWhy}.`);
    // note « manque » sur 10 : 10 pour un basique essentiel absent qui irait avec tout
    const note = half(Math.max(1, Math.min(10, x.rank * 10.5)));
    return {
      rank: i + 1,
      id: `podium:${c.kind}`,
      kind: c.kind,
      title,
      fashion: x.fashion,
      why: why.join(' '),
      category: c.cat,
      type: e.type,
      colors: [best.c, ...alts],
      query: `${e.query} ${best.c.toLowerCase()}`,
      note,
      noteLabel: fmtNote(note),
      good: best.s.good,
      partners: pairsOf(best.s).slice(0, 4),
      rating: taste.ratings[c.kind] || 0,
      steered: !taste.ratings[c.kind] && Math.abs(x.factor - 1) >= 0.05 ? (x.factor > 1 ? 'up' : 'down') : null,
      source: 'podium',
      priority: 2,
    };
  });
}

/** Nouvelle note (1 à 5, 0 pour l'effacer) d'une pièce du podium : à enregistrer dans le profil. */
export function ratePodium(prefs = {}, kind, rating) {
  const ratings = { ...(prefs.podium?.ratings || {}) };
  if (rating) ratings[kind] = rating;
  else delete ratings[kind];
  return { ...(prefs.podium || {}), ratings };
}

export const KNOWN_KINDS = CATALOG.map((e) => e.key).filter((k) => ESSENTIAL[k]);
export { CATS };
