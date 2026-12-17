// Ajout « par référence » : « New Balance 2002R grise », « derbies noires en cuir »…
// On reconnaît la marque, le modèle, le type, les couleurs (dessus, logo, lacets, semelle) et la
// matière, et on prépare une fiche complète avec les détails du modèle 3D. Tout est local.

import { colorByName } from './colors.js';
import { TYPES, MATERIALS, typeInfo } from './taxonomy.js';
import { normalize } from './util.js';

/* ---------------- Couleurs en toutes lettres ---------------- */

// Formes écrites (normalisées, sans accents) → nom du nuancier. Les plus longues d'abord.
const COLOR_WORDS = [
  ['bleu marine', 'Marine'], ['bleu nuit', 'Marine'], ['marine', 'Marine'], ['navy', 'Marine'],
  ['bleu ciel', 'Bleu clair'], ['bleu clair', 'Bleu clair'], ['bleu roi', 'Bleu roi'], ['bleu jean', 'Denim'], ['denim', 'Denim'],
  ['bleue', 'Bleu'], ['bleus', 'Bleu'], ['bleu', 'Bleu'],
  ['gris clair', 'Gris clair'], ['gris perle', 'Gris clair'], ['gris fonce', 'Anthracite'], ['anthracite', 'Anthracite'],
  ['grises', 'Gris'], ['grise', 'Gris'], ['gris', 'Gris'], ['grey', 'Gris'], ['gray', 'Gris'],
  ['blanches', 'Blanc'], ['blanche', 'Blanc'], ['blancs', 'Blanc'], ['blanc', 'Blanc'], ['white', 'Blanc'],
  ['noires', 'Noir'], ['noire', 'Noir'], ['noirs', 'Noir'], ['noir', 'Noir'], ['black', 'Noir'],
  ['creme', 'Écru'], ['ecru', 'Écru'], ['ivoire', 'Écru'], ['sable', 'Beige'], ['beiges', 'Beige'], ['beige', 'Beige'],
  ['cognac', 'Camel'], ['camel', 'Camel'], ['fauve', 'Camel'], ['chocolat', 'Chocolat'], ['marron fonce', 'Chocolat'],
  ['marron', 'Marron'], ['brun', 'Marron'], ['brune', 'Marron'], ['taupe', 'Marron'], ['tabac', 'Marron'],
  ['kaki', 'Kaki'], ['olive', 'Olive'], ['vert sapin', 'Vert sapin'], ['vert fonce', 'Vert sapin'], ['sauge', 'Sauge'],
  ['vertes', 'Vert'], ['verte', 'Vert'], ['vert', 'Vert'], ['bordeaux', 'Bordeaux'], ['rouges', 'Rouge'], ['rouge', 'Rouge'],
  ['rose poudre', 'Rose poudré'], ['roses', 'Rose'], ['rose', 'Rose'], ['jaunes', 'Jaune'], ['jaune', 'Jaune'], ['moutarde', 'Moutarde'],
  ['orange', 'Orange'], ['rouille', 'Rouille'], ['violettes', 'Violet'], ['violet', 'Violet'], ['lavande', 'Lavande'],
  ['argentees', 'Argenté'], ['argente', 'Argenté'], ['argent', 'Argenté'], ['dorees', 'Doré'], ['dore', 'Doré'],
];

// Mot qui précède une couleur → partie de la chaussure qu'elle décrit
const PART_WORDS = [
  ['accent', /\b(logo|logos|virgule|swoosh|bandes?|band|n|marque|details?|accents?|empiecements?)\b/],
  ['laces', /\b(lacets?|laces?)\b/],
  ['sole', /\b(semelles?|sole)\b/],
];

// Teintes plus justes que le nuancier pour certaines références
const HEX = { Gris: '#8a8b8f', Blanc: '#f6f5f1', Marine: '#1f2a44', Noir: '#1c1c1e' };

/** Couleurs trouvées dans un texte, avec la partie de la chaussure qu'elles décrivent. */
export function colorsInText(text) {
  const t = ' ' + normalize(text).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const found = [];
  const taken = new Array(t.length).fill(false);
  for (const [w, name] of COLOR_WORDS) {
    const re = new RegExp(` ${w} `, 'g');
    let m;
    while ((m = re.exec(t))) {
      const s = m.index + 1, e = s + w.length;
      if (taken.slice(s, e).some(Boolean)) continue;
      for (let i = s; i < e; i++) taken[i] = true;
      // la partie décrite : le mot-clé le plus proche dans les 4 mots qui précèdent
      const before = t.slice(0, s).trim().split(' ').slice(-4).join(' ');
      let part = 'main';
      let best = -1;
      for (const [p, re2] of PART_WORDS) {
        const mm = [...before.matchAll(new RegExp(re2.source, 'g'))].pop();
        if (mm && mm.index > best) { best = mm.index; part = p; }
      }
      found.push({ name, part, at: s });
      re.lastIndex = e - 1;
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/* ---------------- Catalogue de références (homme) ---------------- */

const GUM = 'gum'; // semelle en gomme (teinte miel), rendue par le modèle 3D
// m : expression reconnue ; mesh : détails du modèle 3D ; color : couleur par défaut du dessus
const CATALOG = [
  {
    brand: 'New Balance', model: '2002R Protection Pack', m: /\bprotection ?pack\b/, formality: 2, type: 'Baskets', material: 'Daim', styles: ['Streetwear', 'Casual'], color: 'Gris', hex: '#b2ada5',
    rev: 2,
    mesh: { model: 'runner', layered: true, base: '#404246', overlayColor: '#7f7d79', darkColor: '#2c2e32', mid: '#dedad0', sole: '#4e4d4a', accent: 'nlogo', accentColor: '#2a2d32', accentOutline: '#e6e4de', pod: '#1d6a62', pods: 3, stripe: '#9f9e99', laces: '#ecebe5', collar: '#7b7f84', lining: '#6a6e73', tongue: '#62666a', toeLogo: '#eceae4', text: [{ t: '2002R', at: [[0.095, 0.5], [0.2, 0.53]], h: 0.0085, color: '#5d5f63' }] },
    was: { model: 'runner', layered: true, base: '#6e6c68', overlayColor: '#86817a', darkColor: '#55534f', mid: '#d6d4cd', sole: '#47474a', accent: 'nlogo', accentColor: '#7f8285', accentOutline: '#3b3b3d', pod: '#2c6f6a', stripe: '#7a4652', laces: '#e9e6de' },
  },
  { brand: 'New Balance', model: '2002R', formality: 2, m: /\b2002 ?r\b/, type: 'Baskets', material: 'Daim', styles: ['Streetwear', 'Casual'], color: 'Gris', mesh: { model: 'runner', mid: '#d6d4cd', sole: '#55555a', accent: 'nlogo', accentColor: '#a9acae', accentOutline: '#4a4b4f', overlay: true, laces: '#e9e6de' } },
  { brand: 'New Balance', model: '9060', m: /\b9060\b/, type: 'Baskets', material: 'Daim', styles: ['Streetwear'], color: 'Gris', mesh: { model: 'runner', mid: '#e8e6e1', sole: '#8a8a8e', soleH: 0.13, accent: 'nlogo', overlay: true } },
  { brand: 'New Balance', model: '990', formality: 2, m: /\b99[0-3] ?(v\d)?\b/, type: 'Baskets', material: 'Daim', styles: ['Casual'], color: 'Gris', mesh: { model: 'runner', mid: '#e4e3df', sole: '#8a8a8e', accent: 'nlogo', overlay: true } },
  { brand: 'New Balance', model: '530', m: /\b530\b/, type: 'Baskets', material: 'Synthétique', styles: ['Streetwear', 'Casual'], color: 'Blanc', mesh: { model: 'runner', mid: '#f1f0ec', sole: '#c9c9cc', accent: 'nlogo', accentColor: '#c0c3c8' } },
  { brand: 'New Balance', model: '550', m: /\b550\b/, type: 'Baskets', material: 'Cuir', styles: ['Streetwear', 'Casual'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.085, accent: 'nlogo', accentColor: '#2f6b46' } },
  { brand: 'New Balance', model: '327', m: /\b327\b/, type: 'Baskets', material: 'Daim', styles: ['Streetwear'], color: 'Gris', mesh: { model: 'runner', accent: 'nlogo', sole: GUM } },
  {
    brand: 'Nike', model: 'Killshot 2', formality: 2, m: /\bkill ?shot( ?2)?\b/, type: 'Baskets', material: 'Cuir', styles: ['Casual', 'Preppy'], color: 'Blanc',
    // semelle fine et tige basse : un pantalon un peu long traîne par terre
    low: true,
    rev: 2,
    mesh: { model: 'sneaker', soleH: 0.062, base: '#efede5', sole: GUM, accent: 'swoosh', accentColor: HEX.Marine, laces: '#ebe9e2', toeCap: '#99968f', eyestay: '#99968f', heelCap: '#99968f', lining: '#f3f2ed', collar: '#efede6', tongue: '#efede6', tongueLabel: { text: 'NIKE', bg: HEX.Marine, color: '#ffffff' } },
    was: { model: 'sneaker', soleH: 0.058, sole: GUM, accent: 'swoosh', accentColor: HEX.Marine, laces: '#f4f3ef' },
  },
  { brand: 'Nike', model: 'Air Force 1', m: /\b(air force( ?1| one)?|af ?1)\b/, type: 'Baskets', material: 'Cuir', styles: ['Streetwear'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.095, accent: 'swoosh' } },
  { brand: 'Nike', model: 'Dunk Low', m: /\bdunk\b/, type: 'Baskets', material: 'Cuir', styles: ['Streetwear'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.075, accent: 'swoosh', overlay: true } },
  { brand: 'Nike', model: 'Cortez', formality: 2, m: /\bcortez\b/, type: 'Baskets', material: 'Cuir', styles: ['Casual', 'Vintage'], color: 'Blanc', mesh: { model: 'runner', soleH: 0.08, accent: 'swoosh' } },
  { brand: 'Nike', model: 'Air Max 90', m: /\bair ?max ?90\b/, type: 'Baskets', material: 'Synthétique', styles: ['Streetwear', 'Sportswear'], color: 'Blanc', mesh: { model: 'runner', accent: 'swoosh', overlay: true } },
  { brand: 'Nike', model: 'Air Max 1', m: /\bair ?max ?(1|one)\b/, type: 'Baskets', material: 'Synthétique', styles: ['Streetwear'], color: 'Blanc', mesh: { model: 'runner', accent: 'swoosh', overlay: true } },
  { brand: 'Nike', model: 'Blazer Low', formality: 2, m: /\bblazer (low|77)\b/, type: 'Baskets', material: 'Cuir', styles: ['Casual', 'Vintage'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.06, accent: 'swoosh' } },
  {
    brand: 'Adidas', model: 'Gazelle', formality: 2, m: /\bgazelle\b/, type: 'Baskets', material: 'Daim', styles: ['Casual', 'Vintage'], color: 'Gris',
    low: true,
    rev: 2,
    mesh: { model: 'sneaker', soleH: 0.048, base: '#2f3235', accent: 'stripes', serrated: true, accentColor: '#f7f6f2', laces: '#1f2023', sole: '#d9d8d4', lining: '#f3f2ee', collar: '#f3f2ee', tongue: '#f1f0ec', heelTab: '#f6f5f1', text: [{ t: 'GAZELLE', at: [[0.262, 0.52], [0.418, 0.575]], h: 0.0125, color: '#d9b45c', metal: true, spacing: 0.04 }] },
    // autres coloris : lacets blancs
    alt: { laces: '#f6f5f1' },
    was: { model: 'sneaker', soleH: 0.05, accent: 'stripes', accentColor: '#f6f5f1', laces: '#f6f5f1', sole: '#f1efe9' },
  },
  { brand: 'Adidas', model: 'Samba', formality: 2, m: /\bsamba\b/, type: 'Baskets', material: 'Cuir', styles: ['Casual', 'Vintage'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.05, accent: 'stripes', accentColor: HEX.Noir, sole: GUM } },
  { brand: 'Adidas', model: 'Spezial', formality: 2, m: /\bspezial\b/, type: 'Baskets', material: 'Daim', styles: ['Casual', 'Vintage'], color: 'Bleu', mesh: { model: 'sneaker', soleH: 0.05, accent: 'stripes', accentColor: '#f6f5f1', sole: GUM } },
  { brand: 'Adidas', model: 'Campus', m: /\bcampus\b/, type: 'Baskets', material: 'Daim', styles: ['Streetwear', 'Casual'], color: 'Gris', mesh: { model: 'sneaker', soleH: 0.065, accent: 'stripes', accentColor: '#f6f5f1', sole: '#f1efe9' } },
  { brand: 'Adidas', model: 'Superstar', m: /\bsuperstar\b/, type: 'Baskets', material: 'Cuir', styles: ['Streetwear'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.075, accent: 'stripes', accentColor: HEX.Noir } },
  { brand: 'Adidas', model: 'Stan Smith', formality: 2, m: /\bstan ?smith\b/, type: 'Sneakers blanches', material: 'Cuir', styles: ['Minimaliste', 'Casual'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.065 } },
  { brand: 'Veja', model: 'V-10', formality: 2, m: /\bv ?-?10\b/, type: 'Baskets', material: 'Cuir', styles: ['Minimaliste', 'Casual'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.07, overlay: true } },
  { brand: 'Common Projects', model: 'Achilles', formality: 2, m: /\bachilles\b/, type: 'Sneakers blanches', material: 'Cuir', styles: ['Minimaliste', 'Chic'], color: 'Blanc', mesh: { model: 'sneaker', soleH: 0.065 } },
  { brand: 'Converse', model: 'Chuck 70', m: /\b(chuck( ?70| taylor)?|all ?star)\b/, type: 'Baskets', material: 'Toile', styles: ['Casual', 'Vintage'], color: 'Noir', mesh: { model: 'sneaker', soleH: 0.07, sole: '#f1efe9' } },
  { brand: 'Asics', model: 'Gel-1130', m: /\bgel ?-?1130\b/, type: 'Baskets', material: 'Synthétique', styles: ['Streetwear'], color: 'Blanc', mesh: { model: 'runner', overlay: true } },
  { brand: 'Salomon', model: 'XT-6', m: /\bxt ?-?6\b/, type: 'Baskets', material: 'Synthétique', styles: ['Streetwear', 'Workwear'], color: 'Noir', mesh: { model: 'runner', overlay: true } },
  { brand: 'Dr. Martens', model: '1461', m: /\b1461\b/, type: 'Derbies', material: 'Cuir', styles: ['Rock', 'Classique'], color: 'Noir', mesh: { model: 'derby' } },
  { brand: 'Dr. Martens', model: '1460', m: /\b1460\b/, type: 'Boots', material: 'Cuir', styles: ['Rock', 'Workwear'], color: 'Noir', mesh: { model: 'boot' } },
  { brand: 'Clarks', model: 'Desert Boot', m: /\bdesert ?boots?\b/, type: 'Boots', material: 'Daim', styles: ['Casual', 'Vintage'], color: 'Beige', mesh: { model: 'boot', sole: GUM } },
  { brand: 'Timberland', model: '6-Inch', m: /\b(6 ?inch|yellow ?boots?)\b/, type: 'Boots', material: 'Daim', styles: ['Workwear', 'Streetwear'], color: 'Camel', mesh: { model: 'boot' } },
  { brand: 'Paraboot', model: 'Michael', m: /\bmichael\b/, type: 'Derbies', material: 'Cuir', styles: ['Classique', 'Workwear'], color: 'Marron', mesh: { model: 'derby' } },
];

// Noms de coloris courants → couleur du nuancier et teinte réelle
const COLORWAYS = [
  [/\brain ?cloud\b/, 'Rain Cloud', 'Gris', '#b2ada5'], [/\bphantom\b/, 'Phantom', 'Noir', '#3b3b3e'],
  [/\bsea ?salt\b/, 'Sea Salt', 'Écru', '#ece6d8'], [/\bcastle ?rock\b/, 'Castlerock', 'Gris', '#8e8f92'],
  [/\bmarblehead\b/, 'Marblehead', 'Gris clair', '#c9c7c2'], [/\btriple (white|blanc)\b/, 'Triple White', 'Blanc', '#f6f5f1'],
  [/\btriple (black|noir)\b/, 'Triple Black', 'Noir', '#1c1c1e'], [/\bpanda\b/, 'Panda', 'Blanc', '#f6f5f1'],
];

const BRANDS = [
  'New Balance', 'Nike', 'Adidas', 'Puma', 'Reebok', 'Asics', 'Veja', 'Converse', 'Vans', 'Salomon', 'Hoka',
  'Common Projects', 'Autry', 'Dr. Martens', 'Clarks', 'Timberland', 'Paraboot', 'Church\'s', 'J.M. Weston', 'Sebago',
  'Birkenstock', 'Onitsuka Tiger', 'Lacoste', 'Zara', 'H&M', 'Uniqlo', 'Massimo Dutti', 'Celio', 'Jules', 'Bonobo',
  'Ralph Lauren', 'Levi\'s', 'Carhartt', 'The North Face', 'Patagonia', 'Abercrombie & Fitch', 'Sézane', 'Kiabi',
];

// Mots courants → type de la taxonomie (au singulier comme au pluriel)
const TYPE_WORDS = [
  [/\b(sneakers? blanches?)\b/, 'Sneakers blanches'], [/\b(baskets?|sneakers?|tennis)\b/, 'Baskets'], [/\brunning\b/, 'Running'],
  [/\bderbys?|derbies\b/, 'Derbies'], [/\brichelieus?\b/, 'Richelieus'], [/\bmocassins?|loafers?\b/, 'Mocassins'],
  [/\bchelsea\b/, 'Chelsea boots'], [/\bbottines?\b/, 'Bottines'], [/\bboots?\b/, 'Boots'], [/\bsandales?\b/, 'Sandales'],
  [/\bclaquettes?\b/, 'Claquettes'], [/\bespadrilles?\b/, 'Espadrilles'], [/\b(t ?shirts?|tee ?shirts?|tees?)\b/, 'T-shirt'],
];

const SHOE_ADJ = {
  Gris: 'grises', Blanc: 'blanches', Noir: 'noires', Beige: 'beiges', Bleu: 'bleues', Vert: 'vertes', Rouge: 'rouges',
  Rose: 'roses', Jaune: 'jaunes', Violet: 'violettes', Argenté: 'argentées', Doré: 'dorées', 'Bleu clair': 'bleu ciel',
};
const adjPlural = (name) => SHOE_ADJ[name] || name.toLowerCase();
// accord au féminin singulier (« Chemise blanche », « Veste grise »)
const FEM_ADJ = { Blanc: 'blanche', Gris: 'grise', Noir: 'noire', Bleu: 'bleue', Vert: 'verte', Violet: 'violette', Argenté: 'argentée', Doré: 'dorée', 'Gris clair': 'gris clair' };
const FEMININE = /^(Chemise|Veste|Surchemise|Doudoune|Parka|Polaire|Marinière|Casquette|Écharpe|Ceinture|Montre|Cravate|Chemisette|Jupe|Robe|Combinaison|Chemise en lin|Chemise en jean|Veste en jean|Veste en cuir|Veste de costume|Doudoune légère|Doudoune sans manches|Chaîne|Bague|Gourmette|Chevalière|Sacoche|Besace)\b/;

const colorObj = (name) => {
  const c = colorByName(name);
  return c ? { name: c.name, hex: HEX[c.name] || c.hex } : null;
};
const hexOf = (name) => colorObj(name)?.hex || null;

/** Sépare une liste de références : virgules, points-virgules, retours à la ligne, « + ». */
const COUNT_WORDS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6 };

export function splitRefs(text) {
  const out = [];
  for (const s of (text || '').split(/[\n;,+]|\s\/\s|\s+et\s+(?=(?:\d{1,2}|un|une|deux|trois|quatre|cinq|six)\s)/i)) {
    const t = s.trim();
    // « 2 t-shirts blancs Uniqlo » : autant de fiches que de pièces
    const m = t.match(/^(\d{1,2}|un|une|deux|trois|quatre|cinq|six)\s+(.{3,})$/i);
    const n = m ? Math.min(6, Number(m[1]) || COUNT_WORDS[m[1].toLowerCase()] || 1) : 1;
    const ref = m ? m[2].trim() : t;
    if (ref.length >= 3) for (let i = 0; i < Math.max(1, n); i++) out.push(ref);
  }
  return out;
}

/** Prépare une fiche à partir d'une référence écrite. Renvoie null si rien n'est reconnu. */
export function parseRef(text) {
  const raw = (text || '').trim();
  if (!raw) return null;
  const t = ' ' + normalize(raw).replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const ref = CATALOG.find((r) => r.m.test(t));
  const brand = ref?.brand || BRANDS.find((b) => new RegExp(`\\b${normalize(b).replace(/[.&']/g, '.?')}\\b`).test(t)) || '';
  let type = ref?.type || TYPE_WORDS.find(([re]) => re.test(t))?.[1] || '';
  if (!type) type = Object.keys(TYPES).sort((a, b) => b.length - a.length).find((ty) => t.includes(' ' + normalize(ty).replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' '))) || '';
  if (!type && brand && /\b(nike|adidas|new balance|asics|veja|puma|reebok|vans|converse|salomon|hoka|autry)\b/i.test(normalize(brand))) type = 'Baskets';
  if (!type) return { raw, ok: false };

  const cols = colorsInText(raw);
  const main = cols.filter((c) => c.part === 'main').map((c) => c.name);
  const accent = cols.find((c) => c.part === 'accent')?.name;
  const laces = cols.find((c) => c.part === 'laces')?.name;
  const sole = cols.find((c) => c.part === 'sole')?.name;
  const way = COLORWAYS.find(([re]) => re.test(t));
  const mainName = main[0] || way?.[2] || ref?.color || '';
  const colors = [mainName, ...main.slice(1), accent].filter(Boolean).filter((n, i, a) => a.indexOf(n) === i).map(colorObj).filter(Boolean);
  // teinte exacte du coloris ou de la référence quand aucune couleur n'est donnée en toutes lettres
  if (colors[0] && !main[0]) colors[0].hex = (way && way[2] === mainName ? way[3] : ref?.color === mainName && ref?.hex) || colors[0].hex;

  let material = MATERIALS.slice().sort((a, b) => b.length - a.length).find((m) => t.includes(' ' + normalize(m))) || '';
  if (!material && /\bnubuck\b/.test(t)) material = 'Daim';
  if (!material && /\bmesh\b/.test(t)) material = 'Synthétique';
  material = material || ref?.material || '';

  const info = typeInfo(type);
  const isShoe = info.cat === 'shoes';
  let name;
  if (ref) name = `${ref.brand} ${ref.model}${way && !main[0] ? ' ' + way[1] : mainName ? ' ' + adjPlural(mainName) : ''}`;
  else if (isShoe) name = `${type}${mainName ? ' ' + adjPlural(mainName) : ''}${material ? ' en ' + material.toLowerCase() : ''}${brand ? ' ' + brand : ''}`;
  else name = `${type}${mainName ? ' ' + (FEMININE.test(type) ? FEM_ADJ[mainName] || mainName.toLowerCase() : mainName.toLowerCase()) : ''}${brand ? ' ' + brand : ''}`;

  const item = {
    name,
    brand,
    type,
    category: info.cat,
    colors,
    material,
    warmth: info.warmth ?? 1,
    formality: ref?.formality ?? info.formality ?? 2,
    styles: ref?.styles || (isShoe && info.formality >= 4 ? ['Classique'] : []),
    notes: `Ajoutée depuis la référence « ${raw} ».`,
    ref: raw,
    refName: name,
  };
  if (isShoe) {
    const mesh = { ...(ref?.mesh || {}) };
    if (main[0] && mesh.base && main[0] !== ref?.color) {
      // autre couleur dite en toutes lettres : elle s'applique au dessus entier (mesh et empiècements)
      delete mesh.base;
      delete mesh.overlayColor;
      delete mesh.darkColor;
    }
    if (main[0] && main[0] !== ref?.color) Object.assign(mesh, ref?.alt || {});
    if (accent) mesh.accentColor = hexOf(accent);
    else if (mesh.accent && !mesh.accentColor) mesh.accentColor = mainName === 'Blanc' ? '#d9dad8' : null;
    if (laces) mesh.laces = hexOf(laces);
    if (sole) mesh.sole = hexOf(sole);
    if (/\bsemelle (en )?gomme|gum\b/.test(t)) mesh.sole = GUM;
    if (Object.keys(mesh).length) {
      item.mesh = mesh;
      if (ref?.rev) item.meshRev = ref.rev;
    }
  }
  return { raw, ok: true, ref: ref ? `${ref.brand} ${ref.model}` : null, item };
}

/**
 * Modèle 3D revu d'une référence connue (ex. refait d'après de vraies photos) pour une pièce ajoutée
 * avant la révision. Ce que la personne avait précisé (couleur du logo, des lacets…) et qui diffère de
 * l'ancien modèle est gardé ; le reste prend les nouveaux détails. Renvoie null si rien ne change.
 */
/** La pièce est-elle un modèle connu à semelle basse (ex. Killshot 2) ? */
export function refLow(item) {
  const src = item?.ref || item?.refName || item?.name;
  if (!src) return false;
  const t = ' ' + normalize(src).replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  return !!CATALOG.find((r) => r.m.test(t))?.low;
}

export function refMeshUpdate(item) {
  if (!item?.mesh || !item.ref) return null;
  const t = ' ' + normalize(item.ref).replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const ref = CATALOG.find((r) => r.m.test(t));
  if (!ref?.rev || (item.meshRev || 1) >= ref.rev) return null;
  const was = ref.was || {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const mesh = { ...ref.mesh };
  for (const [k, v] of Object.entries(item.mesh)) if (k !== 'model' && !same(v, was[k])) mesh[k] = v;
  // teintes retirées à l'ajout (autre couleur dite en toutes lettres) : elles restent retirées
  for (const k of Object.keys(was)) if (!(k in item.mesh)) delete mesh[k];
  // pièce d'un autre coloris que celui de la référence : la teinte du dessus reste celle de la fiche
  const main = item.colors?.[0]?.name;
  if (main && main !== ref.color) {
    for (const k of ['base', 'overlayColor', 'darkColor']) delete mesh[k];
    for (const [k, v] of Object.entries(ref.alt || {})) if (same(item.mesh[k], was[k]) || !(k in item.mesh)) mesh[k] = v;
  }
  return { mesh, meshRev: ref.rev };
}
