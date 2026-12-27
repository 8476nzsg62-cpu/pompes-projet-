// Vocabulaire du dressing : catégories, types de pièces, occasions, styles, matières.

export const CATEGORIES = [
  { id: 'top', label: 'Hauts', one: 'Haut', shape: 'tshirt' },
  { id: 'knit', label: 'Pulls & sweats', one: 'Pull ou sweat', shape: 'sweater' },
  { id: 'bottom', label: 'Bas', one: 'Bas', shape: 'pants' },
  { id: 'dress', label: 'Robes & combis', one: 'Robe ou combi', shape: 'dress' },
  { id: 'outer', label: 'Vestes & manteaux', one: 'Veste ou manteau', shape: 'jacket' },
  { id: 'shoes', label: 'Chaussures', one: 'Chaussures', shape: 'sneaker' },
  { id: 'accessory', label: 'Accessoires', one: 'Accessoire', shape: 'cap' },
];

export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// warmth : 0 (rien) à 5 (très chaud) — formality : 1 (sport/détente) à 5 (cérémonie)
// flags : rain (protège de la pluie), cold (accessoire de froid), sun (accessoire de soleil), sport
export const TYPES = {
  // Hauts
  'T-shirt': { cat: 'top', warmth: 1, formality: 1, shape: 'tshirt' },
  'T-shirt manches longues': { cat: 'top', warmth: 2, formality: 1, shape: 'longsleeve' },
  'Débardeur': { cat: 'top', warmth: 1, formality: 1, shape: 'tank' },
  'Top': { cat: 'top', warmth: 1, formality: 2, shape: 'tank' },
  'Polo': { cat: 'top', warmth: 1, formality: 2, shape: 'polo' },
  'Chemise': { cat: 'top', warmth: 2, formality: 3, shape: 'shirt' },
  'Chemise en lin': { cat: 'top', warmth: 1, formality: 3, shape: 'shirt' },
  'Blouse': { cat: 'top', warmth: 1, formality: 3, shape: 'blouse' },
  'Col roulé fin': { cat: 'top', warmth: 2, formality: 3, shape: 'turtleneck' },
  'Haut de sport': { cat: 'top', warmth: 1, formality: 1, shape: 'tshirt', sport: true },
  // Pulls & sweats
  'Pull': { cat: 'knit', warmth: 3, formality: 2, shape: 'sweater' },
  'Pull col roulé': { cat: 'knit', warmth: 3, formality: 3, shape: 'turtleneck' },
  'Pull col V': { cat: 'knit', warmth: 3, formality: 3, shape: 'sweater' },
  'Sweat': { cat: 'knit', warmth: 3, formality: 1, shape: 'sweater' },
  'Hoodie': { cat: 'knit', warmth: 3, formality: 1, shape: 'hoodie' },
  'Cardigan': { cat: 'knit', warmth: 2, formality: 2, shape: 'cardigan' },
  'Gilet sans manches': { cat: 'knit', warmth: 2, formality: 2, shape: 'vest' },
  'Polaire': { cat: 'knit', warmth: 3, formality: 1, shape: 'sweater' },
  // Bas
  'Jean': { cat: 'bottom', warmth: 2, formality: 2, shape: 'jeans' },
  'Chino': { cat: 'bottom', warmth: 2, formality: 3, shape: 'pants' },
  'Pantalon': { cat: 'bottom', warmth: 2, formality: 3, shape: 'pants' },
  'Pantalon de costume': { cat: 'bottom', warmth: 2, formality: 5, shape: 'pants' },
  'Pantalon large': { cat: 'bottom', warmth: 2, formality: 3, shape: 'widepants' },
  'Cargo': { cat: 'bottom', warmth: 2, formality: 1, shape: 'cargo' },
  'Jogging': { cat: 'bottom', warmth: 2, formality: 1, shape: 'joggers', sport: true },
  'Legging': { cat: 'bottom', warmth: 2, formality: 1, shape: 'leggings', sport: true },
  'Short': { cat: 'bottom', warmth: 1, formality: 1, shape: 'shorts' },
  'Bermuda': { cat: 'bottom', warmth: 1, formality: 2, shape: 'shorts' },
  'Jupe': { cat: 'bottom', warmth: 1, formality: 3, shape: 'skirt' },
  'Jupe longue': { cat: 'bottom', warmth: 2, formality: 3, shape: 'longskirt' },
  // Robes & combis
  'Robe': { cat: 'dress', warmth: 1, formality: 3, shape: 'dress' },
  'Robe longue': { cat: 'dress', warmth: 2, formality: 4, shape: 'longdress' },
  'Robe pull': { cat: 'dress', warmth: 3, formality: 2, shape: 'dress' },
  'Combinaison': { cat: 'dress', warmth: 2, formality: 3, shape: 'jumpsuit' },
  // Vestes & manteaux
  'Veste en jean': { cat: 'outer', warmth: 2, formality: 1, shape: 'jacket' },
  'Blouson': { cat: 'outer', warmth: 3, formality: 2, shape: 'jacket' },
  'Bomber': { cat: 'outer', warmth: 3, formality: 1, shape: 'bomber' },
  'Veste en cuir': { cat: 'outer', warmth: 3, formality: 2, shape: 'jacket' },
  'Surchemise': { cat: 'outer', warmth: 2, formality: 2, shape: 'overshirt' },
  'Blazer': { cat: 'outer', warmth: 2, formality: 4, shape: 'blazer' },
  'Veste de costume': { cat: 'outer', warmth: 2, formality: 5, shape: 'blazer' },
  'Trench': { cat: 'outer', warmth: 3, formality: 4, shape: 'coat', rain: true },
  'Manteau': { cat: 'outer', warmth: 4, formality: 4, shape: 'coat' },
  'Caban': { cat: 'outer', warmth: 4, formality: 3, shape: 'coat' },
  'Doudoune': { cat: 'outer', warmth: 5, formality: 1, shape: 'puffer', rain: true },
  'Doudoune légère': { cat: 'outer', warmth: 3, formality: 2, shape: 'puffer' },
  'Parka': { cat: 'outer', warmth: 5, formality: 2, shape: 'parka', rain: true },
  'Imperméable': { cat: 'outer', warmth: 2, formality: 2, shape: 'raincoat', rain: true },
  'Coupe-vent': { cat: 'outer', warmth: 1, formality: 1, shape: 'raincoat', rain: true },
  // Chaussures
  'Baskets': { cat: 'shoes', warmth: 1, formality: 1, shape: 'sneaker' },
  'Sneakers blanches': { cat: 'shoes', warmth: 1, formality: 2, shape: 'sneaker' },
  'Running': { cat: 'shoes', warmth: 1, formality: 1, shape: 'runner', sport: true },
  'Mocassins': { cat: 'shoes', warmth: 1, formality: 4, shape: 'loafer' },
  'Derbies': { cat: 'shoes', warmth: 1, formality: 4, shape: 'derby' },
  'Richelieus': { cat: 'shoes', warmth: 1, formality: 5, shape: 'derby' },
  'Boots': { cat: 'shoes', warmth: 2, formality: 3, shape: 'boot' },
  'Chelsea boots': { cat: 'shoes', warmth: 2, formality: 3, shape: 'boot' },
  'Bottines': { cat: 'shoes', warmth: 2, formality: 3, shape: 'boot' },
  'Bottes': { cat: 'shoes', warmth: 3, formality: 3, shape: 'tallboot' },
  'Ballerines': { cat: 'shoes', warmth: 1, formality: 3, shape: 'flat' },
  'Escarpins': { cat: 'shoes', warmth: 1, formality: 5, shape: 'heel' },
  'Sandales': { cat: 'shoes', warmth: 0, formality: 1, shape: 'sandal' },
  'Espadrilles': { cat: 'shoes', warmth: 0, formality: 2, shape: 'loafer' },
  'Claquettes': { cat: 'shoes', warmth: 0, formality: 1, shape: 'sandal' },
  // Accessoires
  'Écharpe': { cat: 'accessory', warmth: 1, formality: 2, shape: 'scarf', cold: true },
  'Bonnet': { cat: 'accessory', warmth: 1, formality: 1, shape: 'beanie', cold: true },
  'Gants': { cat: 'accessory', warmth: 0.5, formality: 2, shape: 'gloves', cold: true },
  'Casquette': { cat: 'accessory', warmth: 0, formality: 1, shape: 'cap', sun: true },
  'Chapeau': { cat: 'accessory', warmth: 0, formality: 3, shape: 'hat', sun: true },
  'Lunettes de soleil': { cat: 'accessory', warmth: 0, formality: 2, shape: 'sunglasses', sun: true },
  'Ceinture': { cat: 'accessory', warmth: 0, formality: 3, shape: 'belt' },
  'Montre': { cat: 'accessory', warmth: 0, formality: 3, shape: 'watch' },
  'Sac': { cat: 'accessory', warmth: 0, formality: 3, shape: 'bag' },
  'Sac à dos': { cat: 'accessory', warmth: 0, formality: 1, shape: 'backpack' },
  'Cravate': { cat: 'accessory', warmth: 0, formality: 5, shape: 'tie' },
  'Nœud papillon': { cat: 'accessory', warmth: 0, formality: 5, shape: 'tie' },
  'Sacoche': { cat: 'accessory', warmth: 0, formality: 2, shape: 'bag' },
  'Chaîne': { cat: 'accessory', warmth: 0, formality: 2, shape: 'jewel' },
  'Bracelet': { cat: 'accessory', warmth: 0, formality: 2, shape: 'jewel' },
  'Bague': { cat: 'accessory', warmth: 0, formality: 3, shape: 'jewel' },
  'Chevalière': { cat: 'accessory', warmth: 0, formality: 3, shape: 'jewel' },
  "Boucles d'oreilles": { cat: 'accessory', warmth: 0, formality: 2, shape: 'jewel' },
  'Bijou': { cat: 'accessory', warmth: 0, formality: 3, shape: 'jewel' },
};

export const TYPE_NAMES = Object.keys(TYPES);

export function typesOf(cat) {
  return TYPE_NAMES.filter((t) => TYPES[t].cat === cat);
}

export function typeInfo(type, cat) {
  return TYPES[type] || { cat: cat || 'top', warmth: 2, formality: 2, shape: (CAT[cat] || CAT.top).shape };
}

// dressy : y être très bien habillé n'est jamais un défaut
export const OCCASIONS = [
  { id: 'casual', label: 'Décontracté', icon: 'leaf', lo: 1, hi: 3, target: 2 },
  { id: 'work', label: 'Bureau', icon: 'briefcase', lo: 2, hi: 4, target: 3, dressy: true },
  { id: 'school', label: 'Cours', icon: 'book', lo: 1, hi: 3, target: 2.2 },
  { id: 'meeting', label: 'Réunion importante', icon: 'star', lo: 3, hi: 5, target: 4 },
  { id: 'date', label: 'Rendez-vous', icon: 'heart', lo: 2, hi: 4, target: 3.2 },
  { id: 'evening', label: 'Soirée', icon: 'moon', lo: 3, hi: 5, target: 3.6 },
  { id: 'event', label: 'Cérémonie', icon: 'sparkles', lo: 4, hi: 5, target: 4.6 },
  { id: 'sport', label: 'Sport', icon: 'run', lo: 1, hi: 1, target: 1, sport: true },
  { id: 'home', label: 'Maison', icon: 'house', lo: 1, hi: 2, target: 1.3 },
  { id: 'travel', label: 'Voyage', icon: 'plane', lo: 1, hi: 3, target: 2 },
];

export const OCC = Object.fromEntries(OCCASIONS.map((o) => [o.id, o]));

const LOUNGE = /^(Hoodie|Sweat|Polaire|Jogging|Legging|T-shirt|T-shirt manches longues|Débardeur|Short|Cardigan|Robe pull)$/;
const NO_TRAVEL = /^(Pantalon de costume|Veste de costume|Richelieus|Escarpins|Cravate)$/;

/**
 * Occasions proposées automatiquement d'après le type, l'élégance et la catégorie.
 * L'utilisateur peut ensuite les ajuster ; on ne les recalcule plus dès qu'il y touche.
 */
export function suggestOccasions(item) {
  const info = TYPES[item?.type] || {};
  const cat = info.cat || item?.category;
  const f = Math.max(1, Math.min(5, Math.round(item?.formality || info.formality || 2)));
  if (info.sport) return cat === 'shoes' ? ['sport', 'casual'] : ['sport', 'home'];
  const out = OCCASIONS.filter((o) => !o.sport && o.id !== 'home' && o.id !== 'travel' && f >= o.lo && f <= o.hi).map((o) => o.id);
  if (f <= 1 && cat !== 'shoes' && cat !== 'outer' && cat !== 'accessory') out.push('home');
  else if (LOUNGE.test(item?.type || '') && f <= 2) out.push('home');
  if (f <= 3 && !NO_TRAVEL.test(item?.type || '')) out.push('travel');
  // Un vêtement de pluie ou très chaud sert aussi bien au bureau qu'en week-end.
  if (cat === 'outer' && (info.rain || (item?.warmth || info.warmth) >= 4)) out.push('casual', 'work');
  return [...new Set(out)];
}

// Version de la liste des occasions : 2 = ajout de « Cours ».
export const OCC_V = 2;

/** Pièce sans occasion : on les remplit automatiquement (sans toucher à celles choisies). */
export function withOccasions(it) {
  if (!it.type) return it;
  if (!it.occasions?.length && it.occasionsAuto !== false) return { ...it, occasions: suggestOccasions(it), occasionsAuto: true, occV: OCC_V };
  if ((it.occV || 1) >= OCC_V) return it;
  // Pièce enregistrée avant « Cours » : automatique, on recalcule ; choisie à la main, on ajoute « Cours »
  // là où elle allait déjà en décontracté ou au bureau (et seulement si son élégance s'y prête).
  if (it.occasionsAuto === true) return { ...it, occasions: suggestOccasions(it), occV: OCC_V };
  const fits = suggestOccasions(it).includes('school');
  const add = fits && !it.occasions.includes('school') && it.occasions.some((o) => o === 'casual' || o === 'work');
  return { ...it, occasions: add ? [...it.occasions, 'school'] : it.occasions, occV: OCC_V };
}

export const STYLES = [
  'Minimaliste', 'Classique', 'Casual', 'Chic', 'Streetwear', 'Sportswear', 'Business',
  'Preppy', 'Bohème', 'Vintage', 'Rock', 'Workwear', 'Romantique', 'Avant-garde',
];

export const FITS = ['Ajustée', 'Droite', 'Ample', 'Oversize'];

export const PATTERNS = ['Uni', 'Rayé', 'À carreaux', 'Imprimé', 'Fleuri', 'À pois', 'Logo', 'Texturé', 'Camouflage'];

export const SEASONS = ['printemps', 'été', 'automne', 'hiver'];

export const MATERIALS = [
  'Coton', 'Coton bio', 'Lin', 'Laine', 'Laine mérinos', 'Cachemire', 'Soie', 'Denim', 'Cuir',
  'Daim', 'Velours', 'Velours côtelé', 'Tweed', 'Jersey', 'Maille', 'Polaire', 'Viscose',
  'Polyester', 'Nylon', 'Gore-Tex', 'Toile', 'Synthétique',
];

/** Ajustement de chaleur selon la matière. */
export function materialWarmthDelta(material) {
  const m = (material || '').toLowerCase();
  if (/lin|soie/.test(m)) return -0.5;
  if (/cachemire|polaire|tweed/.test(m)) return 0.5;
  if (/laine|velours/.test(m)) return 0.3;
  return 0;
}

export function fearsRain(item) {
  const m = (item.material || '').toLowerCase();
  return /daim|suede|velours/.test(m);
}

/** Mots-clés pour reconnaître une occasion dans une phrase libre. */
const OCC_WORDS = [
  ['event', ['mariage', 'ceremonie', 'bapteme', 'gala', 'communion', 'enterrement', 'obseques', 'remise de diplome']],
  ['meeting', ['entretien', 'reunion importante', 'client', 'presentation', 'oral', 'jury', 'conference', 'board', 'comite', 'signature']],
  ['sport', ['sport', 'salle', 'muscu', 'footing', 'running', 'courir', 'yoga', 'pilates', 'foot', 'tennis', 'velo', 'randonnee', 'rando', 'crossfit', 'pompes', 'escalade', 'boxe', 'danse', 'natation', 'piscine', 'judo', 'karate', 'badminton', 'padel', 'squash', 'golf', 'ski']],
  ['date', ['rencard', 'rendez-vous galant', 'premier rendez-vous', 'date', 'diner a deux', 'tete a tete', 'en amoureux']],
  ['evening', ['soiree', 'apero', 'aperitif', 'bar', 'diner', 'concert', 'anniversaire', 'fete', 'club', 'theatre', 'opera', 'vernissage']],
  ['work', ['bureau', 'travail', 'boulot', 'taf', 'reunion', 'meeting', 'job', 'stage', 'teletravail']],
  ['school', ['cours', 'fac', 'ecole', 'lycee', 'college', 'universite', 'univ', 'campus', 'amphi', 'classe', 'td', 'tp', 'partiel', 'examen', 'exam', 'controle', 'revision', 'prepa', 'iut', 'bts', 'etudes', 'bibliotheque']],
  ['travel', ['voyage', 'train', 'avion', 'aeroport', 'gare', 'road trip', 'valise']],
  ['home', ['maison', 'chez moi', 'canape', 'repos', 'glande', 'flemme']],
  ['casual', ['balade', 'courses', 'shopping', 'brunch', 'cafe', 'amis', 'promenade', 'marche', 'cine', 'cinema', 'musee', 'week-end', 'weekend', 'tous les jours', 'quotidien']],
];

const OCC_RE = OCC_WORDS.map(([id, words]) => [
  id,
  new RegExp('\\b(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|') + ')s?\\b'),
]);

// « cours de yoga », « cours de tennis » : c'est du sport, pas l'école.
const SPORT_CLASS_RE = new RegExp("\\bcours (?:de |d'|du )(?:la |l')?(?=(?:" + OCC_WORDS.find(([id]) => id === 'sport')[1].join('|') + ')s?\\b)', 'g');

export function detectOccasions(text) {
  const t = (text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").replace(SPORT_CLASS_RE, '');
  return OCC_RE.filter(([, re]) => re.test(t)).map(([id]) => id);
}

/** Choisit l'occasion qui guide la tenue quand la journée en combine plusieurs. */
export function dominantOccasion(ids) {
  const order = ['event', 'meeting', 'evening', 'date', 'work', 'school', 'travel', 'casual', 'sport', 'home'];
  for (const o of order) if (ids.includes(o)) return o;
  return 'casual';
}
