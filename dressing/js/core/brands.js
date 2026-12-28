// Où acheter une pièce conseillée : Vinted, plus 3 marques choisies pour toi parmi un catalogue
// (celles que tu portes déjà, celles qui font le mieux ce genre de pièce, et une à découvrir),
// selon ton style, ton budget et ta silhouette. Les liens ouvrent la recherche de la pièce sur le site.

import { silhouette } from './morpho.js';

const enc = encodeURIComponent;
/** Recherche limitée au site de la marque (quand son moteur de recherche n'a pas d'adresse stable). */
const site = (domain) => (q) => `https://www.google.com/search?q=${enc(`site:${domain} ${q} homme`)}`;

/*
 * g : ce que la marque fait bien (0 à 1) par famille de pièce. tier : 1 petit prix, 2 moyen,
 * 3 premium, 4 luxe accessible. own : reconnaît la marque sur tes pièces. discover : peu connue
 * du grand public mais excellente.
 */
export const BRANDS = [
  { id: 'uniqlo', name: 'Uniqlo', tier: 1, styles: ['Minimaliste', 'Casual', 'Classique'], own: /uniqlo/i, url: (q) => `https://www.uniqlo.com/fr/fr/search?q=${enc(q + ' homme')}`, hem: true,
    g: { bag: 0.7, roundbag: 1, laptopbag: 0.5, tee: 0.9, polo: 0.6, shirt: 0.8, knit: 0.9, sweat: 0.7, chino: 0.75, jeans: 0.6, shorts: 0.6, jacket: 0.5, coat: 0.6, puffer: 0.9, acc: 0.5 } },
  { id: 'zara', name: 'Zara', tier: 1.5, styles: ['Streetwear', 'Minimaliste', 'Chic', 'Casual'], own: /zara/i, url: (q) => `https://www.zara.com/fr/fr/search?searchTerm=${enc(q)}&section=MAN`,
    g: { bag: 0.5, leatherbag: 0.45, tee: 0.5, polo: 0.5, shirt: 0.6, knit: 0.5, sweat: 0.6, chino: 0.7, jeans: 0.6, cargo: 0.6, shorts: 0.5, jacket: 0.7, coat: 0.7, tailoring: 0.6, puffer: 0.5, shoes: 0.5, sneakers: 0.4, acc: 0.4 } },
  { id: 'hm', name: 'H&M', tier: 1, styles: ['Casual', 'Streetwear', 'Minimaliste'], own: /h\s?&\s?m\b/i, url: (q) => `https://www2.hm.com/fr_fr/search-results.html?q=${enc(q + ' homme')}`,
    g: { bag: 0.4, roundbag: 0.5, tee: 0.5, polo: 0.4, shirt: 0.4, knit: 0.4, sweat: 0.55, chino: 0.5, jeans: 0.4, cargo: 0.5, shorts: 0.5, jacket: 0.4, acc: 0.4 } },
  { id: 'asos', name: 'ASOS', tier: 1.5, styles: ['Streetwear', 'Casual', 'Minimaliste', 'Sportswear'], own: /asos/i, url: (q) => `https://www.asos.com/fr/search/?q=${enc(q)}`, tall: true,
    g: { bag: 0.5, roundbag: 0.55, laptopbag: 0.5, leatherbag: 0.45, tee: 0.55, polo: 0.5, shirt: 0.5, knit: 0.5, sweat: 0.55, chino: 0.6, jeans: 0.55, cargo: 0.6, shorts: 0.5, jacket: 0.55, coat: 0.55, tailoring: 0.5, sneakers: 0.6, shoes: 0.55, acc: 0.5 } },
  { id: 'levis', name: 'Levi’s', tier: 2, styles: ['Casual', 'Vintage', 'Workwear'], own: /levi/i, url: (q) => `https://www.levi.com/FR/fr_FR/search/${enc(q)}`, lengths: true,
    g: { jeans: 1, jacket: 0.75, shirt: 0.45, tee: 0.4, sweat: 0.4 } },
  { id: 'rl', name: 'Ralph Lauren', tier: 3, styles: ['Preppy', 'Classique'], own: /ralph|polo r\.?l/i, url: site('ralphlauren.fr'),
    g: { bag: 0.55, leatherbag: 0.6, polo: 1, shirt: 0.9, knit: 0.9, chino: 0.7, jacket: 0.6, sweat: 0.55, acc: 0.5 } },
  { id: 'lacoste', name: 'Lacoste', tier: 3, styles: ['Preppy', 'Classique', 'Sportswear'], own: /lacoste/i, url: site('lacoste.com'),
    g: { bag: 0.85, laptopbag: 0.75, leatherbag: 0.85, polo: 0.95, knit: 0.55, sweat: 0.5, sneakers: 0.45 } },
  { id: 'bonnegueule', name: 'BonneGueule', tier: 3, styles: ['Classique', 'Workwear', 'Minimaliste', 'Casual'], own: /bonne ?gueule/i, url: (q) => `https://bonnegueule.fr/search?q=${enc(q)}`, discover: true,
    note: 'Française, coupes et matières très soignées',
    g: { shirt: 0.9, knit: 0.9, chino: 0.9, jeans: 0.8, jacket: 0.9, coat: 0.75, tee: 0.6 } },
  { id: 'loom', name: 'Loom', tier: 2, styles: ['Minimaliste', 'Casual', 'Classique'], own: /\bloom\b/i, url: (q) => `https://www.loom.fr/search?q=${enc(q)}`, discover: true,
    note: 'Française, pensée pour durer',
    g: { tee: 0.9, knit: 0.9, sweat: 0.8, jeans: 0.7, chino: 0.7, shirt: 0.6 } },
  { id: 'asphalte', name: 'Asphalte', tier: 2, styles: ['Minimaliste', 'Casual', 'Classique'], own: /asphalte/i, url: site('asphalte.com'), discover: true,
    note: 'Française, pulls mérinos réputés',
    g: { knit: 0.95, jeans: 0.7, tee: 0.6, sweat: 0.6, jacket: 0.6, coat: 0.6 } },
  { id: 'cos', name: 'COS', tier: 2.5, styles: ['Minimaliste', 'Chic'], own: /\bcos\b/i, url: site('cos.com'), discover: true,
    note: 'Minimalisme et belles matières',
    g: { bag: 0.6, roundbag: 0.8, leatherbag: 0.75, knit: 0.8, chino: 0.8, coat: 0.9, tee: 0.7, shirt: 0.6, jacket: 0.6, tailoring: 0.6 } },
  { id: 'arket', name: 'Arket', tier: 2, styles: ['Minimaliste', 'Workwear', 'Casual', 'Classique'], own: /arket/i, url: site('arket.com'), discover: true,
    note: 'Basiques durables, esprit scandinave',
    g: { bag: 0.65, roundbag: 0.6, laptopbag: 0.7, leatherbag: 0.65, knit: 0.8, jacket: 0.8, tee: 0.8, sweat: 0.7, chino: 0.7, shirt: 0.7, coat: 0.7, acc: 0.6 } },
  { id: 'massimo', name: 'Massimo Dutti', tier: 2.5, styles: ['Classique', 'Chic', 'Preppy'], own: /massimo/i, url: site('massimodutti.com'),
    g: { leatherbag: 0.75, knit: 0.8, shirt: 0.8, coat: 0.8, tailoring: 0.8, chino: 0.7, jacket: 0.7, suede: 0.9, shoes: 0.7 } },
  { id: 'carhartt', name: 'Carhartt WIP', tier: 2.5, styles: ['Workwear', 'Streetwear'], own: /carhartt/i, url: site('carhartt-wip.com'),
    g: { bag: 0.95, roundbag: 0.6, laptopbag: 0.65, cargo: 0.9, jacket: 0.9, sweat: 0.8, tee: 0.7, chino: 0.6, acc: 0.8 } },
  { id: 'af', name: 'Abercrombie & Fitch', tier: 2, styles: ['Casual', 'Preppy'], own: /abercrombie/i, url: site('abercrombie.com'),
    g: { jeans: 0.8, sweat: 0.7, knit: 0.6, tee: 0.6, polo: 0.6, chino: 0.55 } },
  { id: 'saintjames', name: 'Saint James', tier: 3, styles: ['Classique', 'Preppy'], own: /saint[- ]james/i, url: site('saint-james.com'), discover: true,
    note: 'Marinières et pulls marins faits en Normandie',
    g: { knit: 0.75, tee: 0.6, coat: 0.5 } },
  { id: 'patagonia', name: 'Patagonia', tier: 3, styles: ['Workwear', 'Sportswear', 'Casual'], own: /patagonia/i, url: site('patagonia.com'),
    g: { bag: 0.6, fleece: 0.95, rain: 0.9, puffer: 0.8, coat: 0.6, acc: 0.6 } },
  { id: 'nike', name: 'Nike', tier: 2, styles: ['Sportswear', 'Streetwear', 'Casual'], own: /nike/i, url: (q) => `https://www.nike.com/fr/w?q=${enc(q)}`,
    g: { bag: 0.5, sneakers: 0.9, sweat: 0.5 } },
  { id: 'adidas', name: 'Adidas', tier: 2, styles: ['Sportswear', 'Streetwear', 'Casual', 'Vintage'], own: /adidas/i, url: (q) => `https://www.adidas.fr/search?q=${enc(q)}`,
    g: { sneakers: 0.9, retro: 1, sweat: 0.5 } },
  { id: 'nb', name: 'New Balance', tier: 2.5, styles: ['Sportswear', 'Casual', 'Streetwear'], own: /new ?balance/i, url: site('newbalance.fr'),
    g: { sneakers: 0.85, runner: 1 } },
  { id: 'veja', name: 'Veja', tier: 2.5, styles: ['Minimaliste', 'Casual'], own: /veja/i, url: site('veja-store.com'), discover: true,
    note: 'Baskets françaises, matières tracées',
    g: { sneakers: 0.85 } },
  { id: 'clarks', name: 'Clarks', tier: 2, styles: ['Classique', 'Casual', 'Vintage'], own: /clarks/i, url: site('clarks.com'),
    g: { shoes: 0.8, boots: 0.85 } },
  { id: 'eastpak', name: 'Eastpak', tier: 2, styles: ['Casual', 'Streetwear', 'Minimaliste'], own: /eastpak/i, url: site('eastpak.com'),
    g: { bag: 0.85, laptopbag: 0.95 } },
  { id: 'bleudechauffe', name: 'Bleu de Chauffe', tier: 4, styles: ['Workwear', 'Classique', 'Vintage'], own: /bleu de chauffe/i, url: site('bleu-de-chauffe.com'), discover: true,
    note: 'Sacs en cuir fabriqués en France',
    g: { leatherbag: 1 } },
  { id: 'paraboot', name: 'Paraboot', tier: 4, styles: ['Classique', 'Workwear'], own: /paraboot/i, url: site('paraboot.com'), discover: true,
    note: 'Chaussures françaises, cousu norvégien',
    g: { shoes: 1, boots: 0.9 } },
];

/** Famille d'une pièce (pour savoir quelles marques la font bien). */
export function familyOf({ type = '', category = '', kind = '' } = {}) {
  const t = type;
  if (kind === 'fleece' || t === 'Polaire') return ['fleece', 'sweat'];
  if (kind === 'rain' || t === 'Imperméable' || t === 'Coupe-vent') return ['rain', 'coat'];
  if (kind === 'gilet' || /Doudoune/.test(t)) return ['puffer', 'coat'];
  if (kind === 'suede' || /cuir/i.test(t)) return ['suede', 'jacket'];
  if (kind === 'retro' || t === 'Baskets') return ['retro', 'sneakers'];
  if (kind === 'runner' || t === 'Running') return ['runner', 'sneakers'];
  if (/Sneakers|Baskets/.test(t)) return ['sneakers'];
  if (/Boots|Bottines|Chelsea/.test(t)) return ['boots', 'shoes'];
  if (category === 'shoes') return ['shoes'];
  // les sacs : le cuir (lisse ou daim) n'est pas fait par les mêmes marques que le nylon et la toile
  if (['bag-leather', 'bag-suede'].includes(kind)) return ['leatherbag'];
  if (kind === 'bag-round') return ['roundbag'];
  if (kind === 'bag-laptop') return ['laptopbag'];
  if (['Sacoche', 'Sac', 'Sac à dos'].includes(t)) return ['bag', 'acc'];
  if (category === 'accessory') return ['acc'];
  if (t === 'Polo') return ['polo', 'tee'];
  if (/^T-shirt|Débardeur/.test(t)) return ['tee'];
  if (/Chemise/.test(t)) return ['shirt'];
  if (/Sweat|Hoodie/.test(t)) return ['sweat'];
  if (category === 'knit') return ['knit'];
  if (t === 'Jean') return ['jeans'];
  if (t === 'Cargo') return ['cargo', 'chino'];
  if (/Short|Bermuda/.test(t)) return ['shorts', 'chino'];
  if (category === 'bottom') return ['chino'];
  if (/Blazer|costume/i.test(t)) return ['tailoring'];
  if (/Manteau|Caban|Trench|Parka/.test(t)) return ['coat'];
  if (category === 'outer') return ['jacket'];
  return ['tee'];
}

const PRICE = { 1: 25, 1.5: 40, 2: 60, 2.5: 90, 3: 140, 4: 320 };
const priceOf = (tier, fam) => PRICE[tier] * (fam.some((f) => ['coat', 'shoes', 'boots', 'puffer', 'rain', 'tailoring', 'suede', 'leatherbag'].includes(f)) ? 2.2 : fam.some((f) => ['sneakers', 'retro', 'runner', 'jacket', 'jeans'].includes(f)) ? 1.5 : 1);

/** « 50 € par pièce » → 50 */
export function budgetOf(prefs = {}) {
  const m = String(prefs.budget || '').replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Tes marques (d'après tes pièces) : nombre, note moyenne. */
export function ownedBrands(items = []) {
  const out = {};
  for (const b of BRANDS) {
    const mine = items.filter((i) => (i.status || 'active') !== 'archived' && b.own.test(`${i.brand || ''} ${i.name || ''}`));
    if (mine.length) out[b.id] = { n: mine.length, rating: mine.reduce((s, i) => s + (i.rating || 3), 0) / mine.length };
  }
  return out;
}

/**
 * Les 3 meilleures marques pour une pièce conseillée : { brand, url, why }.
 * advice : { id, type, category, kind, query } ; ctx : { items, prefs }.
 */
export function brandPicks(advice, { items = [], prefs = {} } = {}) {
  const fam = familyOf(advice);
  const owned = ownedBrands(items);
  const budget = budgetOf(prefs);
  const liked = prefs.likedStyles || [];
  const body = prefs.body || {};
  const sil = silhouette(body);
  const bottom = advice.category === 'bottom';
  const top = ['top', 'knit', 'outer'].includes(advice.category);
  const scored = [];
  for (const b of BRANDS) {
    const strength = Math.max(0, ...fam.map((f) => b.g[f] || 0));
    if (strength < 0.4) continue;
    const own = owned[b.id];
    const aff = own ? Math.min(1, 0.55 + 0.12 * own.n + 0.12 * (own.rating - 3)) : 0;
    const styleMatch = liked.length ? b.styles.filter((s) => liked.includes(s)).length / Math.min(2, liked.length) : 0.5;
    const price = priceOf(b.tier, fam);
    const ratio = budget ? price / budget : null;
    const budgetFit = ratio == null ? (b.tier >= 4 ? 0.4 : 0.8) : ratio <= 1.25 ? (ratio < 0.35 ? 0.75 : 1) : ratio <= 2 ? 0.55 : 0.15;
    let morph = 0;
    let morphWhy = '';
    if (sil?.height === 'grand' && b.tall && (top || bottom)) { morph = 0.14; morphWhy = 'Gamme Tall pour ta taille'; }
    if (bottom && (sil?.legs === 'courtes' || sil?.height === 'petit') && (b.lengths || b.hem)) { morph = 0.12; morphWhy = b.lengths ? 'Longueurs de jambe au choix' : 'Ourlet possible en magasin'; }
    if (bottom && sil?.height === 'grand' && b.lengths) { morph = 0.12; morphWhy = 'Longueurs de jambe au choix'; }
    const score = 0.42 * strength + 0.26 * aff + 0.14 * Math.min(1, styleMatch) + 0.14 * budgetFit + morph + (hash(`${advice.id || advice.query}|${b.id}`) - 0.5) * 0.05;
    scored.push({ b, score, own, strength, morphWhy, tier: b.tier });
  }
  scored.sort((x, y) => y.score - x.score);
  const picks = [];
  for (const s of scored) {
    if (picks.length >= 3) break;
    // au moins une marque à découvrir : la 3e place lui revient si les deux premières sont déjà à toi
    if (picks.length === 2 && picks.every((p) => p.own) && s.own && scored.some((x) => !x.own && !picks.includes(x) && x.strength >= 0.6)) continue;
    picks.push(s);
  }
  const q = (advice.query || advice.title || '').trim();
  return picks.map((s) => {
    const tallQ = s.morphWhy.startsWith('Gamme Tall') ? `${q} tall` : q;
    const why = s.own ? (s.own.n > 1 ? `Tu en as ${s.own.n}` : 'Tu en as déjà') : s.morphWhy || (s.b.tier <= 1.5 ? 'Petit prix' : s.b.discover ? 'À découvrir' : s.b.tier >= 3 ? 'Belle qualité' : 'Bon rapport qualité-prix');
    return { id: s.b.id, label: s.b.name, url: s.b.url(tallQ), why, note: s.b.note || '' };
  });
}

/**
 * Prix conseillé d'une pièce d'occasion : { min, max } en euros. max vaut un peu moins de la moitié du
 * neuf d'une marque moyenne, sans dépasser ton budget ; min écarte les annonces à 1 €, souvent abîmées.
 */
export function usedPrice(advice, prefs = {}) {
  const fam = familyOf(advice);
  // un t-shirt ou un accessoire se trouve pour bien moins cher
  const share = ['tee', 'acc'].includes(fam[0]) ? 0.25 : 0.45;
  const fair = Math.round((priceOf(2, fam) * share) / 5) * 5;
  const budget = budgetOf(prefs);
  const max = budget ? Math.min(fair, budget) : fair;
  return { min: Math.max(1, Math.round(max * 0.2)), max };
}

/** Recherche Vinted de la pièce : au bon prix, en très bon état ou neuve, la moins chère d'abord. */
export function vintedUrl(advice, prefs = {}) {
  const q = (advice.query || advice.title || '').trim();
  const dep = prefs.department === 'femme' ? 'femme' : 'homme';
  const text = q.split(/\s+/).includes(dep) ? q : `${q} ${dep}`;
  const { min, max } = usedPrice(advice, prefs);
  const p = new URLSearchParams({ search_text: text, price_from: min, price_to: max, currency: 'EUR', order: 'price_low_to_high' });
  // états Vinted : 6 neuf avec étiquette, 1 neuf sans étiquette, 2 très bon état
  for (const id of [6, 1, 2]) p.append('status_ids[]', id);
  return `https://www.vinted.fr/catalog?${p}`;
}

/** Vinted d'abord (seconde main), puis les 3 marques choisies. */
export function shopLinks(advice, ctx = {}) {
  return [{ id: 'vinted', label: 'Vinted', url: vintedUrl(advice, ctx.prefs), why: `Jusqu’à ${fmtEuro(usedPrice(advice, ctx.prefs).max)}` }, ...brandPicks(advice, ctx)];
}

const fmtEuro = (n) => `${String(n).replace('.', ',')} €`;

/** Avis sur le prix d'une envie trouvée sur Vinted : { tone, text }, ou null sans prix. */
export function usedPriceVerdict(wish, prefs = {}) {
  const price = Number(wish.price);
  if (!price) return null;
  const { max } = usedPrice(wish, prefs);
  if (price <= max * 0.6) return { tone: 'good', text: `Très bon prix : je conseille jusqu’à ${fmtEuro(max)}` };
  if (price <= max) return { tone: 'good', text: `Bon prix : je conseille jusqu’à ${fmtEuro(max)}` };
  return { tone: 'warn', text: `Un peu cher d’occasion : vise ${fmtEuro(max)}, ou fais une offre` };
}
