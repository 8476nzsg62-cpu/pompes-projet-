// Conseils d'achat sans IA : ce qui manque au dressing et évaluation d'un achat envisagé.

import { typeInfo, TYPES } from './taxonomy.js';
import { colorInfo, colorByName, harmony, deltaE, rgbToLab, hexToRgb, normalizeColor } from './colors.js';
import { recommend, emptyMemory, outerCap } from './engine.js';
import { layerMatch } from './style.js';
import { manualWeather } from './weather.js';
import { seasonOf, paletteFit } from './colorimetry.js';
import { paletteWith, paletteWhy, isGrey, highWaist, shortUpper } from './precepts.js';

const fOf = (it) => it.formality ?? typeInfo(it.type, it.category).formality ?? 2;
const wOf = (it) => it.warmth ?? typeInfo(it.type, it.category).warmth ?? 2;

/** Un vrai manteau d'hiver : manteau, caban, parka ou doudoune chauds (une pièce très chaude compte aussi). */
export const isWarmCoat = (o) => o.category === 'outer' && wOf(o) >= 4 && (['coat', 'parka', 'puffer'].includes(typeInfo(o.type, 'outer').shape) || wOf(o) >= 5);

/**
 * Couleurs de manteau qui iraient avec le plus de tes pulls (comptés double) et de tes hauts,
 * sans reprendre la couleur d'un manteau que tu as déjà.
 */
function coatColors(coats, knits, layers) {
  const owned = coats.filter((c) => c.colors?.[0]).map((c) => rgbToLab(hexToRgb(c.colors[0].hex)));
  const knitsC = knits.filter((k) => k.colors?.[0]);
  return ['Camel', 'Gris', 'Anthracite', 'Marine', 'Marron', 'Beige', 'Kaki', 'Noir']
    .map((name) => colorByName(name))
    .filter((c) => !owned.some((lab) => deltaE(lab, rgbToLab(hexToRgb(c.hex))) < 15))
    .map((c, i) => {
      const ok = (k) => harmony([c, k.colors[0]]).score >= 0.3;
      return { name: c.name, n: knitsC.filter(ok).length * 2 + layers.filter(ok).length - i * 0.01 };
    })
    .sort((a, b) => b.n - a.n)
    .map((x) => x.name);
}

/** Raisons proposées quand tu supprimes un conseil d'achat, et ce qu'elles changent. */
export const HIDE_REASONS = [
  { id: 'have', label: 'J’en ai déjà une', sub: 'Elle n’est pas encore dans mon dressing', icon: 'hanger' },
  { id: 'style', label: 'Pas mon style', sub: 'Je ne te proposerai plus ce genre de pièce', icon: 'sparkles' },
  { id: 'color', label: 'Pas ces couleurs', sub: 'Choisis celles qui ne te plaisent pas', icon: 'palette' },
  { id: 'useless', label: 'Je n’en ai pas besoin', sub: 'Ça ne correspond pas à ma vie', icon: 'xmark' },
  { id: 'later', label: 'Pas maintenant', sub: 'Je te le reproposerai dans un mois', icon: 'clock', days: 30 },
  { id: 'budget', label: 'Pas le budget', sub: 'Je te le reproposerai dans deux mois', icon: 'tag', days: 60 },
  { id: 'other', label: 'Autre raison', sub: 'Dis-moi en quelques mots si tu veux', icon: 'ellipsis' },
];
export const HIDE_REASON = Object.fromEntries(HIDE_REASONS.map((r) => [r.id, r]));

const todayKey = (now = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
};

/** Conseils supprimés encore en vigueur (« pas maintenant » expire au bout de son délai). */
export function activeHidden(prefs = {}, now = new Date()) {
  const today = todayKey(now);
  return (prefs.shopHidden || []).filter((e) => !e.until || e.until > today);
}

/** Entrée enregistrée quand tu supprimes un conseil. */
export function hideEntry(gap, reason, { note = '', colors = [], now = new Date() } = {}) {
  const r = HIDE_REASON[reason] || HIDE_REASON.other;
  const until = r.days ? todayKey(new Date(now.getTime() + r.days * 86400000)) : null;
  return {
    id: gap.id,
    kind: gap.kind || '', // idées : la sorte de pièce (toutes couleurs)
    title: gap.title,
    type: gap.type || '',
    category: gap.category || '',
    reason: r.id,
    colors: reason === 'color' ? colors : [],
    note: note.trim().slice(0, 200),
    date: todayKey(now),
    until,
  };
}

/** Applique tes suppressions : retire les conseils masqués, et les couleurs que tu n'aimes pas. */
export function applyHidden(gaps, prefs = {}, now = new Date()) {
  const hidden = activeHidden(prefs, now);
  if (!hidden.length) return gaps;
  const noColors = new Set(hidden.filter((e) => e.reason === 'color').flatMap((e) => e.colors));
  const out = [];
  for (const g of gaps) {
    const own = hidden.find((e) => e.reason !== 'color' && (e.id === g.id || (e.kind && e.kind === g.kind)));
    if (own) continue;
    // « Pas mon style » sur un conseil général (sans sorte précise) : plus aucun conseil du même type.
    // Sur une idée précise (chemise en denim, veste de travail…), seule cette sorte de pièce disparaît :
    // une chemise oxford ou un blouson en daim restent proposés.
    if (hidden.some((e) => e.reason === 'style' && !e.kind && e.type && e.type === g.type && !String(e.id).startsWith('orphan-') && !String(g.id).startsWith('orphan-'))) continue;
    if (g.base && hidden.some((e) => e.reason !== 'color' && e.kind === g.base)) continue;
    if (noColors.size && g.colors?.length) {
      const colors = g.colors.filter((c) => !noColors.has(c));
      if (!colors.length) continue;
      if (colors.length !== g.colors.length) {
        out.push({ ...g, colors });
        continue;
      }
    }
    out.push(g);
  }
  return out;
}

/** Liste des manques, du plus important au moins important (sans les conseils que tu as supprimés). */
/**
 * Les t-shirts clairs, ceux qui vont sous les pulls : il en faut trois pour tenir la semaine (un
 * t-shirt se lave après l'avoir porté). La couleur qui manque passe d'abord, puis les doublons.
 */
const UNDER_COLORS = ['Blanc', 'Gris clair', 'Écru', 'Bleu clair'];
const UNDER_NEED = 3;
function teeGap(tops, knits) {
  const layers = knits.filter((k) => k.colors?.[0]);
  if (layers.length < 3) return null;
  const works = (color) => layers.filter((k) => layerMatch(color, k.colors[0]).v > 0).length;
  const half = layers.length / 2;
  const mine = tops.filter((t) => t.colors?.[0] && ['T-shirt', 'T-shirt manches longues'].includes(t.type) && (!t.pattern || t.pattern === 'Uni') && works(t.colors[0]) >= half);
  if (mine.length >= UNDER_NEED) return null;
  const list = UNDER_COLORS.map((name) => ({ name, n: works(colorByName(name)), have: mine.filter((t) => colorInfo(t.colors[0]).name === name).length })).filter((x) => x.n >= half);
  if (!list.length) return null;
  const [first] = [...list].sort((a, b) => a.have - b.have || b.n - a.n);
  const twice = list.find((x) => x.have && x.name === 'Blanc');
  const colors = [...new Set([first.name, twice?.name, ...list.map((x) => x.name)].filter(Boolean))].slice(0, 3);
  const own = mine.length ? `tu n'en as qu${mine.length > 1 ? 'e ' + mine.length : "'un"}` : "tu n'en as aucun";
  return {
    id: 'Un t-shirt clair', kind: 'tee', pick: true, title: `Un t-shirt ${first.name.toLowerCase()}`,
    short: `${first.n} de tes ${layers.length} pulls et sweats demandent un t-shirt clair dessous, et ${own}.`,
    why: `Le clair dessous, le foncé dessus : ${first.n} de tes ${layers.length} pulls et sweats demandent un t-shirt clair, et ${own}.${twice && first !== twice ? ' Un deuxième blanc marche aussi.' : ''}`,
    category: 'top', type: 'T-shirt', colors, priority: 2, query: `t-shirt épais ${first.name === 'Gris clair' ? 'gris chiné clair' : first.name.toLowerCase()} homme`,
  };
}

export function wardrobeGaps(items, prefs = {}) {
  const active = (items || []).filter((i) => (i.status || 'active') !== 'archived');
  const by = (cat) => active.filter((i) => i.category === cat);
  const gaps = [];
  const add = (g) => gaps.push({ priority: 2, ...g, id: g.id || g.title });
  const tops = by('top'), knits = by('knit'), bottoms = by('bottom'), outers = by('outer'), shoes = by('shoes'), dresses = by('dress');
  const occ = prefs.occasions || [];
  const wantsSmart = occ.some((o) => ['work', 'meeting', 'event', 'evening'].includes(o));
  // Style réel : le bureau seul ne veut pas dire costume. On ne propose des pièces habillées que
  // si les goûts ou le dressing vont dans ce sens (réunions, cérémonies, style business ou chic).
  const clothes = active.filter((i) => ['top', 'knit', 'bottom', 'outer', 'dress'].includes(i.category));
  const fs = clothes.map(fOf).sort((a, b) => a - b);
  const medianF = fs.length ? fs[Math.floor(fs.length / 2)] : 2;
  const liked = prefs.likedStyles || [];
  const disliked = prefs.dislikedStyles || [];
  const workDress = prefs.answers?.workDress; // ta réponse « pour aller travailler, tu t'habilles comment ? »
  const formalLife = (occ.some((o) => ['meeting', 'event'].includes(o)) || liked.some((x) => ['Business', 'Chic'].includes(x)) || medianF >= 3.5 || workDress === 'formal') && !disliked.includes('Business') && workDress !== 'casual';
  const casualSide = !formalLife || liked.some((x) => ['Casual', 'Streetwear', 'Minimaliste', 'Workwear'].includes(x));

  if (!active.length) return [];
  if (!shoes.length) add({ title: 'Des sneakers blanches', why: 'Aucune paire de chaussures pour l’instant : les sneakers blanches vont avec presque tout.', category: 'shoes', type: 'Sneakers blanches', colors: ['Blanc'], priority: 1, query: 'sneakers blanches cuir' });
  if (!bottoms.length && !dresses.length) add({ title: 'Un jean brut', why: 'Il te faut au moins un bas polyvalent pour composer des tenues.', category: 'bottom', type: 'Jean', colors: ['Denim'], priority: 1, query: 'jean brut coupe droite' });
  if (!tops.length && !dresses.length) add({ title: 'Des t-shirts basiques', why: 'Blanc, gris ou marine : la base de beaucoup de tenues.', category: 'top', type: 'T-shirt', colors: ['Blanc', 'Gris', 'Marine'], priority: 1, query: 't-shirt coton épais uni' });
  const tee = teeGap(tops, knits);
  if (tee) add(tee);
  if (!outers.length) add({ title: 'Une veste polyvalente', why: 'Pour les jours frais : une veste neutre se porte avec tout.', category: 'outer', type: 'Blouson', colors: ['Marine', 'Beige'], priority: 1, query: 'veste mi-saison neutre' });
  // Manteau chaud : un vrai manteau (pas une surchemise ni un coupe-vent), qui aille avec tes pulls.
  // Avec un seul, il ne sort que 2 fois par semaine : un deuxième, dans une couleur qui va avec
  // les pulls que le premier n'accompagne pas, fait passer l'hiver.
  if (outers.length) {
    const coats = outers.filter(isWarmCoat);
    const layers = [...knits, ...tops].filter((i) => i.colors?.[0]);
    const colors = coatColors(coats, knits, layers);
    const goes = (c) => (k) => harmony([c, k.colors[0]]).score >= 0.3;
    const withN = colors[0] ? layers.filter(goes(colorByName(colors[0]))).length : 0;
    if (!coats.length) {
      const near = outers.filter((o) => wOf(o) >= 4).map((o) => `« ${o.name} »`);
      add({
        id: 'Un manteau chaud',
        kind: 'woolcoat',
        title: 'Un manteau chaud',
        short: 'Aucun vrai manteau pour les jours froids.',
        why: `${near.length ? `${near.join(' et ')} ${near.length > 1 ? 'ne remplacent' : 'ne remplace'} pas un vrai manteau sous 5 °C.` : 'Rien de vraiment chaud pour les jours sous 5 °C.'}${colors[0] ? ` En ${colors[0].toLowerCase()}, il irait avec ${withN >= layers.length ? 'tous tes pulls et hauts' : `${withN} de tes pulls et hauts`}.` : ''}`,
        category: 'outer', type: 'Manteau', colors: colors.slice(0, 3), priority: 1, query: 'manteau laine homme',
      });
    } else if (coats.length === 1 && colors.length) {
      const c = coats[0];
      const clash = c.colors?.[0] ? knits.filter((k) => k.colors?.[0] && !goes(c.colors[0])(k)) : [];
      const cap = outerCap(prefs);
      const cold = prefs.answers?.thermal === 'cold';
      if (clash.length >= 2 || cold || knits.length >= 4) {
        const cn = c.colors?.[0]?.name?.toLowerCase() || '';
        const kn = [...new Set(clash.map((k) => k.colors[0].name.toLowerCase()))];
        const art = (w) => (/^[aeiouyéèêàâ]/i.test(w) ? 'l’' : 'le ');
        add({
          id: 'Un deuxième manteau chaud',
          kind: 'woolcoat',
          title: 'Un deuxième manteau chaud',
          short: clash.length >= 2 ? `Ton seul manteau ne va pas avec tes pulls ${kn.join(' et ')}.` : 'Un seul vrai manteau pour tout l’hiver.',
          why: `« ${c.name} » est ton seul vrai manteau : je ne te le propose pas plus de ${cap} fois par semaine.${clash.length >= 2 && cn ? ` Et ${art(cn)}${cn} ne va pas avec tes pulls ${kn.join(' et ')} (${clash.length} sur ${knits.length}).` : ''} Un manteau ${colors[0].toLowerCase()} irait avec ${withN >= layers.length ? 'tous tes pulls et hauts' : `${withN} de tes pulls et hauts`}. Le manteau long en laine est en plus la pièce phare de l’hiver.`,
          category: 'outer', type: 'Manteau', colors: colors.slice(0, 3), priority: clash.length >= 2 || cold ? 2 : 3, query: 'manteau long laine homme',
        });
      }
    }
  }
  if (!outers.some((o) => o.rainOk ?? typeInfo(o.type, 'outer').rain)) add({ title: 'Une veste imperméable', why: 'Aucune pièce de dessus ne protège vraiment de la pluie.', category: 'outer', type: 'Imperméable', colors: ['Marine', 'Kaki', 'Noir'], priority: 2, query: 'veste imperméable légère' });
  if (!knits.length) add({ title: 'Un pull en mérinos', why: 'Une couche intermédiaire chaude et fine, facile à superposer.', category: 'knit', type: 'Pull', colors: ['Marine', 'Gris', 'Écru'], priority: 2, query: 'pull laine mérinos col rond' });
  if (wantsSmart && shoes.length && !shoes.some((s) => fOf(s) >= 4)) add({ title: 'Des chaussures habillées', why: 'Pour le bureau ou les soirées : derbies, mocassins ou bottines en cuir.', category: 'shoes', type: 'Derbies', colors: ['Marron', 'Noir'], priority: 2, query: 'derbies cuir' });
  if (wantsSmart && tops.length && !tops.some((t) => fOf(t) >= 3)) add({ title: 'Une chemise blanche ou bleu ciel', why: 'La pièce qui rend une tenue instantanément plus soignée.', category: 'top', type: 'Chemise', colors: ['Blanc', 'Bleu clair'], priority: 2, query: 'chemise oxford' });
  const hasBlazer = outers.some((o) => typeInfo(o.type, 'outer').shape === 'blazer');
  if (formalLife && !hasBlazer) add({ title: 'Un blazer marine', why: 'Il habille un jean comme un pantalon, du bureau au dîner.', category: 'outer', type: 'Blazer', colors: ['Marine'], priority: 3, query: 'blazer marine non doublé' });
  else if (!formalLife && wantsSmart && !hasBlazer && !outers.some((o) => o.type === 'Surchemise')) add({ title: 'Une surchemise', why: 'Plus décontractée qu’un blazer : ouverte sur un t-shirt ou un pull fin, elle rend une tenue soignée sans faire habillé.', category: 'outer', type: 'Surchemise', colors: ['Kaki', 'Marine', 'Écru'], priority: 3, query: 'surchemise laine coupe droite' });
  // Pièces dans l'air du temps, cohérentes avec un style décontracté ou minimaliste
  if (casualSide) {
    const warmBottom = bottoms.some((b) => b.type !== 'Jean' && wOf(b) >= 3 && fOf(b) <= 3 && !/\blin\b/i.test(b.material || ''));
    if (bottoms.length && !warmBottom) add({ title: 'Un pantalon en velours côtelé', why: 'Tendance cet hiver, plus chaud que le lin : il change du jean, avec un sweat comme avec une chemise.', category: 'bottom', type: 'Pantalon', colors: ['Écru', 'Marron', 'Chocolat'], priority: 3, query: 'pantalon velours côtelé coupe droite' });
    if (knits.length && !knits.some((k) => k.colors?.[0] && colorInfo(k.colors[0]).l > 0.7)) add({ title: 'Un pull écru', why: 'Tes pulls sont tous foncés : un écru en maille épaisse éclaire les tenues d’hiver et va avec tous tes jeans.', category: 'knit', type: 'Pull', colors: ['Écru'], priority: 3, query: 'pull grosse maille écru col rond' });
    if (shoes.length && !shoes.some((x) => ['boot', 'tallboot'].includes(typeInfo(x.type, 'shoes').shape))) add({ title: 'Des boots en daim', why: 'Pour la pluie et le froid, plus décontractées que des derbies : avec un jean ou un pantalon droit.', category: 'shoes', type: 'Boots', colors: ['Marron', 'Chocolat'], priority: 3, query: 'boots daim marron homme' });
  }
  if (bottoms.length && !bottoms.some((b) => b.colors?.[0] && colorInfo(b.colors[0]).neutral)) add({ title: 'Un bas neutre', why: 'Tes bas sont tous colorés : un noir, marine ou beige ouvrirait beaucoup d’associations.', category: 'bottom', type: 'Chino', colors: ['Beige', 'Marine', 'Noir'], priority: 2, query: 'chino coupe droite' });
  if (shoes.length >= 2 && shoes.every((s) => s.colors?.[0]?.name === 'Noir')) add({ title: 'Une paire marron ou blanche', why: 'Toutes tes chaussures sont noires : varier la couleur change toute la tenue.', category: 'shoes', type: 'Chelsea boots', colors: ['Marron', 'Blanc'], priority: 3, query: 'chelsea boots daim marron' });
  const accentTops = tops.filter((t) => t.colors?.[0] && !colorInfo(t.colors[0]).neutral);
  if (tops.length >= 4 && accentTops.length / tops.length > 0.7) add({ title: 'Des hauts unis neutres', why: 'Beaucoup de hauts colorés : quelques basiques les mettront en valeur.', category: 'top', type: 'T-shirt', colors: ['Blanc', 'Gris clair'], priority: 3, query: 't-shirt uni coton' });

  // Pièces orphelines : difficiles à associer avec le reste
  const partners = { top: bottoms, knit: bottoms, bottom: [...tops, ...knits], dress: shoes, outer: [...tops, ...knits], shoes: bottoms };
  for (const it of active) {
    // une pièce habillée sert peu par nature : inutile d'acheter pour elle si tu ne t'habilles pas
    if (!formalLife && fOf(it) >= 4) continue;
    const list = partners[it.category];
    if (!list || list.length < 3 || !it.colors?.[0]) continue;
    const good = list.filter((p) => p.colors?.[0] && harmony([it.colors[0], p.colors[0]]).score >= 0.3 && Math.abs(fOf(p) - fOf(it)) <= 1.5).length;
    if (good <= 1) {
      const col = it.colors[0].name.toLowerCase();
      const need = it.category === 'bottom' ? 'un haut neutre (blanc, gris ou marine)' : 'un bas neutre (beige, noir ou marine)';
      add({ id: 'orphan-' + it.id, title: `Associer : ${it.name}`, why: `Cette pièce ${col} va avec peu de choses. Avec ${need}, elle sortira plus souvent.`, category: it.category === 'bottom' ? 'top' : 'bottom', type: it.category === 'bottom' ? 'T-shirt' : 'Chino', colors: it.category === 'bottom' ? ['Blanc', 'Marine'] : ['Beige', 'Marine'], priority: 3, query: it.category === 'bottom' ? 't-shirt uni' : 'chino neutre', orphan: it.id });
    }
  }
  fitPalette(gaps, prefs);
  return applyHidden(gaps.sort((a, b) => a.priority - b.priority), prefs).slice(0, 8);
}

/**
 * Ta colorimétrie : pour les pièces portées près du visage, tes couleurs passent en premier et celles
 * qui te ternissent disparaissent (sauf si tu les aimes). Si plus rien ne reste, on prend la plus
 * proche dans ta palette, et le titre suit (« Un pull écru » devient « Un pull blanc »).
 */
function fitPalette(gaps, prefs) {
  const season = seasonOf(prefs);
  if (!season) return;
  const liked = new Set(prefs.likedColors || []);
  const fit = (c) => (liked.has(c) ? 1 : paletteFit(c, season));
  for (const g of gaps) {
    if (!['top', 'knit', 'outer', 'dress'].includes(g.category) || !g.colors?.length) continue;
    const ok = g.colors.filter((c) => fit(c) >= 0).sort((a, b) => fit(b) - fit(a));
    if (ok.length) { g.colors = ok; continue; }
    const from = g.colors[0];
    const l = colorInfo({ name: from }).l;
    const mine = [...season.best, ...season.neutrals];
    const to = mine.slice().sort((a, b) => Math.abs(colorInfo({ name: a }).l - l) - Math.abs(colorInfo({ name: b }).l - l))[0];
    if (!to) continue;
    const swap = (txt) => (txt || '').replace(new RegExp(from, 'gi'), (m) => (m[0] === m[0].toUpperCase() ? to : to.toLowerCase()));
    g.title = swap(g.title);
    g.why = swap(g.why);
    g.query = swap(g.query);
    g.colors = [to];
  }
}

/** Évalue un achat envisagé par rapport au dressing actuel. */
export function evaluatePurchase(candidate, items, ctxBase = {}) {
  const active = (items || []).filter((i) => (i.status || 'active') === 'active');
  const info = typeInfo(candidate.type, candidate.category);
  const cand = {
    id: '__candidate__',
    name: candidate.name || candidate.type || 'Pièce envisagée',
    category: candidate.category || info.cat,
    type: candidate.type,
    colors: (candidate.colors || []).map(normalizeColor).filter(Boolean),
    warmth: candidate.warmth ?? info.warmth,
    formality: candidate.formality ?? info.formality,
    styles: candidate.styles || [],
    pattern: candidate.pattern || 'Uni',
    rating: 4,
    status: 'active',
  };
  // Tenues possibles dans trois situations types
  const scenarios = [
    { w: 'cool', occasion: 'casual' },
    { w: 'mild', occasion: 'work' },
    { w: 'warm', occasion: 'casual' },
    { w: 'cold', occasion: 'evening' },
  ];
  const keys = new Set();
  const pairIds = new Map();
  const rels = [];
  for (const sc of scenarios) {
    const lock = cand.category === 'accessory' ? {} : { [cand.category]: cand.id };
    const base = { date: '2030-01-01', season: '', weather: manualWeather(sc.w), occasion: sc.occasion, history: [], memory: emptyMemory(), prefs: ctxBase.prefs || {}, seedExtra: 'buy' };
    const res = recommend({ ...base, items: [...active, cand], lock }, { count: 4 });
    const ref = recommend({ ...base, items: active }, { count: 1 })[0];
    if (res[0] && ref) rels.push(res[0].score - ref.score);
    for (const o of res) {
      if (!o.ids.includes(cand.id) || o.score < 0.9) continue;
      keys.add(o.key);
      for (const id of o.ids) if (id !== cand.id) pairIds.set(id, (pairIds.get(id) || 0) + 1);
    }
  }
  const outfits = keys.size;
  const pairsWith = [...pairIds.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => active.find((i) => i.id === id)).filter(Boolean);

  // Doublons
  const cLab = cand.colors[0] ? rgbToLab(hexToRgb(cand.colors[0].hex)) : null;
  const shape = info.shape;
  const redundant = active.filter((i) => {
    if (i.category !== cand.category) return false;
    const sameKind = i.type === cand.type || typeInfo(i.type, i.category).shape === shape;
    if (!sameKind) return false;
    if (!cLab || !i.colors?.[0]) return true;
    return deltaE(cLab, rgbToLab(hexToRgb(i.colors[0].hex))) < 16;
  });

  const liked = ctxBase.prefs?.likedStyles || [];
  const disliked = ctxBase.prefs?.dislikedStyles || [];
  const styleScore = !cand.styles.length ? 0.6 : cand.styles.some((s) => disliked.includes(s)) ? 0.1 : cand.styles.some((s) => liked.includes(s)) ? 1 : 0.55;
  const gaps = wardrobeGaps(active, ctxBase.prefs || {});
  const fillsGap = gaps.find((g) => !g.orphan && (g.type === cand.type || (g.category === cand.category && TYPES[g.type]?.shape === shape)));
  // Qualité des tenues obtenues comparée aux meilleures tenues actuelles
  const rel = rels.length ? rels.reduce((a, b) => a + b, 0) / rels.length : -0.6;
  const fitScore = Math.max(0, Math.min(1, 1 + rel / 1.2));
  // Cohérence avec ta palette
  const ci = cand.colors[0] ? colorInfo(cand.colors[0]) : null;
  const accents = active.filter((i) => i.colors?.[0] && !colorInfo(i.colors[0]).neutral);
  const neutralShare = active.length ? 1 - accents.length / active.length : 1;
  let paletteFit = 0.6;
  if (ci) {
    if (ci.neutral) paletteFit = 1;
    else if (accents.some((a) => Math.abs(((colorInfo(a.colors[0]).h - ci.h + 540) % 360) - 180) < 30)) paletteFit = 0.8;
    else paletteFit = neutralShare >= 0.7 ? 0.3 : 0.6;
  }
  // un accord qui marche avec ce que tu as déjà : ce n'est plus une couleur isolée
  const accord = ci ? paletteWith(ci.name, cand.category, active) : null;
  if (accord) paletteFit = Math.max(paletteFit, 0.9);
  const greys = ci && isGrey(ci.name) && cand.category !== 'shoes' ? active.filter((i) => !['shoes', 'accessory'].includes(i.category) && i.colors?.[0] && isGrey(colorInfo(i.colors[0]).name)).length : 0;
  if (greys >= 3) paletteFit = Math.min(paletteFit, 0.7);
  let versatility = Math.min(1, outfits / 10);
  if (ci && !ci.neutral && !accord && ci.s > 0.5 && ['bottom', 'outer', 'shoes'].includes(cand.category)) versatility *= 0.75;
  if (cand.pattern && !['Uni', 'Texturé'].includes(cand.pattern)) versatility *= 0.8;
  const raw = 0.3 * fitScore + 0.2 * versatility + 0.15 * Math.min(1, pairsWith.length / 8) + 0.15 * styleScore + 0.15 * paletteFit + (fillsGap ? 0.2 : 0) - (redundant.length ? 0.3 : 0) + 0.05;
  const adjusted = raw * (0.72 + 0.28 * paletteFit);
  const score = Math.round(Math.max(0, Math.min(1, adjusted)) * 100) / 10;
  const verdict = score >= 7 ? 'Fonce' : score >= 4.5 ? 'À réfléchir' : 'Passe ton tour';
  const pros = [];
  const cons = [];
  if (outfits >= 5) pros.push(`Se combine dans au moins ${outfits} tenues avec ce que tu as déjà`);
  else if (outfits >= 2) pros.push(`${outfits} tenues possibles avec ton dressing`);
  else cons.push('Peu de tenues possibles avec tes pièces actuelles');
  if (fillsGap) pros.push(`Comble un manque : ${fillsGap.title.toLowerCase()}`);
  if (redundant.length) cons.push(`Tu as déjà une pièce très proche : ${redundant[0].name}`);
  if (styleScore >= 1) pros.push('Colle à ton style');
  if (paletteFit <= 0.3) cons.push('Une couleur qu’on ne retrouve pas dans ta palette : pièce audacieuse');
  else if (paletteFit >= 1 && ci && !accord) pros.push('Couleur neutre, facile à associer');
  if (accord) pros.push(paletteWhy(accord).replace(/\.$/, ''));
  if (greys >= 3) cons.push(`Tu as déjà ${greys} pièces grises : une autre couleur éviterait le gris sur gris`);
  if (highWaist(cand)) pros.push('Taille haute : deux tiers de jambe, la silhouette s’allonge');
  else if (cand.category === 'outer' && shortUpper(cand) && active.some(highWaist)) pros.push('Veste courte : avec un pantalon taille haute, la jambe paraît plus longue');
  if (styleScore <= 0.1) cons.push('Dans un style que tu dis ne pas aimer');
  return { score, verdict, outfits, pairsWith: pairsWith.slice(0, 8), redundant, fillsGap: fillsGap || null, pros, cons, candidate: cand };
}
