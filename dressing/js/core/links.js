// Liens d'articles collés par toi (Uniqlo, Zara, Vinted…) : on garde l'adresse propre, on reconnaît le
// site et, quand l'adresse le permet, on en tire un nom lisible (« pantalon large plisse »).

const SITES = [
  [/uniqlo/, 'Uniqlo'], [/(^|\.)zara\./, 'Zara'], [/(^|\.)hm\.com$/, 'H&M'], [/asos/, 'ASOS'], [/levi/, 'Levi’s'],
  [/ralphlauren/, 'Ralph Lauren'], [/lacoste/, 'Lacoste'], [/bonnegueule/, 'BonneGueule'], [/(^|\.)loom\.fr$/, 'Loom'],
  [/asphalte/, 'Asphalte'], [/(^|\.)cos(stores)?\.com$/, 'COS'], [/arket/, 'Arket'], [/massimodutti/, 'Massimo Dutti'],
  [/carhartt/, 'Carhartt WIP'], [/abercrombie/, 'Abercrombie & Fitch'], [/saint-?james/, 'Saint James'], [/patagonia/, 'Patagonia'],
  [/(^|\.)nike\./, 'Nike'], [/adidas/, 'Adidas'], [/newbalance/, 'New Balance'], [/(^|\.)veja-?store|(^|\.)veja\./, 'Veja'],
  [/clarks/, 'Clarks'], [/paraboot/, 'Paraboot'], [/vinted/, 'Vinted'], [/zalando/, 'Zalando'], [/kiabi/, 'Kiabi'],
  [/decathlon/, 'Decathlon'], [/celio/, 'Celio'], [/(^|\.)jules\.com$/, 'Jules'], [/bershka/, 'Bershka'], [/pullandbear/, 'Pull&Bear'],
  [/mango/, 'Mango'], [/galerieslafayette/, 'Galeries Lafayette'], [/laredoute/, 'La Redoute'], [/(^|\.)amazon\./, 'Amazon'],
  [/leboncoin/, 'leboncoin'], [/sezane/, 'Sézane'], [/ami-?paris/, 'Ami Paris'], [/(^|\.)apc\.fr$|apcstore/, 'A.P.C.'],
  [/sandro/, 'Sandro'], [/thekooples/, 'The Kooples'], [/gap\.(fr|com)$/, 'Gap'], [/tommy/, 'Tommy Hilfiger'],
];
/** Sites qui vendent plusieurs marques : leur nom n'est pas celui de la pièce. */
const MARKETPLACES = new Set(['Vinted', 'Zalando', 'ASOS', 'Galeries Lafayette', 'La Redoute', 'Amazon', 'leboncoin']);
const NOISE = new Set(['fr', 'en', 'us', 'gb', 'uk', 'de', 'products', 'product', 'produit', 'produits', 'catalog', 'catalogue', 'items', 'item', 'shop', 'store', 'collections', 'collection', 'men', 'man', 'mens', 'homme', 'hommes', 'women', 'woman', 'femme', 'femmes', 'prd', 'html']);

/** La première adresse web d'un texte (un partage iPhone ajoute souvent du texte autour). */
export function extractUrl(text) {
  const s = String(text || '');
  const m = s.match(/https?:\/\/[^\s<>"'«»]+/i) || s.match(/\bwww\.[^\s<>"'«»]+/i);
  return m ? m[0].replace(/[),.;!?]+$/, '') : '';
}

/** { url, host, site, title, brand } ou null si ce n'est pas un lien web. */
export function linkInfo(text) {
  const raw = extractUrl(text);
  if (!raw) return null;
  let u;
  try {
    u = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  const host = u.hostname.toLowerCase().replace(/^(www\d?|m)\./, '');
  const known = SITES.find(([re]) => re.test(host))?.[1];
  const label = host.split('.').slice(-2)[0] || host;
  const site = known || label.charAt(0).toUpperCase() + label.slice(1);
  return { url: u.href, host, site, brand: known && !MARKETPLACES.has(known) ? known : '', title: slugTitle(u.pathname) };
}

/** Le passage le plus lisible de l'adresse : « /fr/pantalon-large-plisse-p0123.html » → « Pantalon large plisse ». */
function slugTitle(path) {
  let best = '';
  for (const seg of path.split('/').filter(Boolean)) {
    let s = seg;
    try { s = decodeURIComponent(seg); } catch { /* adresse mal encodée : on garde tel quel */ }
    const words = s.replace(/\.(html?|php|aspx?)$/i, '').split(/[-_+\s]+/).filter((w) => /^[a-zà-ÿ]{2,}$/i.test(w) && !NOISE.has(w.toLowerCase()));
    if (words.length >= 2 && words.join(' ').length > best.length) best = words.join(' ');
  }
  return best ? best.charAt(0).toUpperCase() + best.slice(1).toLowerCase() : '';
}
