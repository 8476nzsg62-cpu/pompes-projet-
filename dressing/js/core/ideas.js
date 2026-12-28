// Idées d'achat qui se renouvellent (« Actualiser ») : des pièces qui compléteraient ton dressing,
// choisies selon ce qu'elles vont avec tes pièces, tes couleurs, tes styles, tes réponses
// et ce que tu portes le plus. Tout est calculé sur l'appareil, sans IA ni service payant.

import { TYPES, typeInfo } from './taxonomy.js';
import { PALETTE, colorByName, colorInfo, harmony, deltaE, rgbToLab, hexToRgb } from './colors.js';
import { applyHidden, activeHidden } from './shopping.js';
import { paletteWith, paletteWhy, isGrey, highWaist, shortUpper } from './precepts.js';
import { wearCountMap } from './engine.js';
import { seasonOf, paletteFit } from './colorimetry.js';
import { morphoBonus } from './morpho.js';
import { TRENDS } from './trends.js';
import { BAGS, bagPic } from './bags.js';

const fOf = (it) => it.formality ?? typeInfo(it.type, it.category).formality ?? 2;

/*
 * Catalogue de pièces masculines. season : winter | mid | summer | all.
 * g : genre du nom (m/f), pl : pluriel, fixed : la couleur est déjà dans le titre.
 * match : reconnaît la même pièce dans ton dressing par son nom.
 */
export const CATALOG = [
  // Hauts
  { key: 'tee', type: 'T-shirt', title: 'Un t-shirt épais', g: 'm', colors: ['Blanc', 'Gris clair', 'Écru', 'Gris', 'Marine', 'Noir', 'Kaki', 'Olive'], styles: ['Minimaliste', 'Casual', 'Streetwear', 'Workwear'], season: 'all', why: 'Un coton lourd tombe mieux et vieillit bien : la base de beaucoup de tenues.', query: 't-shirt coton épais' },
  { key: 'longsleeve', type: 'T-shirt manches longues', title: 'Un t-shirt manches longues', g: 'm', colors: ['Écru', 'Gris', 'Marine', 'Blanc', 'Olive'], styles: ['Casual', 'Minimaliste', 'Workwear', 'Streetwear'], season: 'mid', why: 'Seul ou sous une surchemise, il fait la transition entre deux saisons.', query: 't-shirt manches longues coton épais' },
  { key: 'knitpolo', type: 'Polo', title: 'Un polo en maille', g: 'm', colors: ['Écru', 'Marine', 'Marron', 'Vert sapin', 'Noir', 'Bordeaux'], styles: ['Classique', 'Preppy', 'Chic', 'Minimaliste'], season: 'all', why: 'Plus habillé qu’un t-shirt, plus souple qu’une chemise : parfait avec un chino.', query: 'polo maille', match: /maille/i },
  { key: 'oxford', type: 'Chemise', title: 'Une chemise oxford', g: 'f', colors: ['Blanc', 'Bleu clair', 'Rose poudré', 'Écru'], styles: ['Classique', 'Preppy', 'Casual'], season: 'all', why: 'Rentrée ou ouverte sur un t-shirt, elle rend une tenue soignée sans effort.', query: 'chemise oxford', match: /oxford/i },
  { key: 'flannel', type: 'Chemise', title: 'Une chemise en flanelle à carreaux', g: 'f', pattern: 'Carreaux', colors: ['Rouge', 'Vert sapin', 'Marine', 'Gris', 'Marron'], styles: ['Workwear', 'Casual', 'Vintage', 'Rock'], season: 'winter', why: 'Chaude et décontractée : boutonnée, ou ouverte comme une surchemise.', query: 'chemise flanelle carreaux', match: /flanelle|carreaux/i },
  { key: 'chambray', type: 'Chemise', title: 'Une chemise en denim', g: 'f', colors: ['Denim', 'Bleu clair'], styles: ['Workwear', 'Casual', 'Vintage'], season: 'all', why: 'Elle va avec un chino comme avec un jean noir, et vieillit très bien.', query: 'chemise denim chambray', match: /denim|chambray|jean/i },
  { key: 'linen', type: 'Chemise en lin', title: 'Une chemise en lin', g: 'f', colors: ['Blanc', 'Écru', 'Bleu clair', 'Beige', 'Sauge'], styles: ['Classique', 'Minimaliste', 'Casual', 'Bohème'], season: 'summer', why: 'La chemise des beaux jours : légère, et plus belle un peu froissée.', query: 'chemise lin' },
  { key: 'turtle', type: 'Col roulé fin', title: 'Un col roulé fin', g: 'm', colors: ['Noir', 'Écru', 'Marine', 'Gris', 'Camel'], styles: ['Minimaliste', 'Chic', 'Classique'], season: 'winter', why: 'Sous un manteau ou un blazer, il remplace la chemise avec beaucoup d’allure.', query: 'col roulé fin mérinos' },
  // Pulls et sweats
  { key: 'merino', type: 'Pull', title: 'Un pull col rond en mérinos', g: 'm', colors: ['Marine', 'Gris', 'Écru', 'Camel', 'Bordeaux', 'Vert sapin', 'Rouge', 'Moutarde'], styles: ['Classique', 'Minimaliste', 'Chic'], season: 'winter', why: 'Fin et chaud, il se glisse sous une veste et sur une chemise.', query: 'pull mérinos col rond', match: /m[ée]rinos/i },
  { key: 'chunky', type: 'Pull', title: 'Un pull en grosse maille', g: 'm', colors: ['Écru', 'Gris', 'Marron', 'Olive', 'Bordeaux', 'Vert sapin'], styles: ['Casual', 'Workwear', 'Vintage'], season: 'winter', why: 'Il donne du relief aux tenues d’hiver, avec un jean comme avec un velours.', query: 'pull grosse maille', match: /grosse maille|torsad/i },
  { key: 'halfzip', type: 'Pull', title: 'Un pull demi-zip', g: 'm', colors: ['Écru', 'Marine', 'Camel', 'Gris', 'Vert sapin'], styles: ['Classique', 'Preppy', 'Casual'], season: 'winter', why: 'Col montant zippé : chaud, net, et facile sur un t-shirt ou un polo.', query: 'pull demi zip', match: /demi[- ]?zip|camionneur/i },
  { key: 'cardigan', type: 'Cardigan', title: 'Un cardigan', g: 'm', colors: ['Écru', 'Marron', 'Marine', 'Gris', 'Vert sapin', 'Bordeaux'], styles: ['Classique', 'Vintage', 'Preppy', 'Casual'], season: 'mid', why: 'Ouvert sur un t-shirt, il remplace la veste à l’intérieur.', query: 'cardigan laine homme' },
  { key: 'sweat', type: 'Sweat', title: 'Un sweat col rond', g: 'm', colors: ['Gris', 'Écru', 'Marine', 'Kaki', 'Marron', 'Bordeaux', 'Rouge'], styles: ['Casual', 'Streetwear', 'Sportswear', 'Minimaliste'], season: 'all', why: 'Le confort du week-end, en plus net qu’un hoodie.', query: 'sweat col rond molleton épais', match: /col rond/i },
  { key: 'hoodie', type: 'Hoodie', title: 'Un hoodie', g: 'm', colors: ['Gris', 'Noir', 'Écru', 'Kaki', 'Marine'], styles: ['Streetwear', 'Casual', 'Sportswear'], season: 'all', why: 'Sous un manteau ou une veste en jean : la superposition décontractée par excellence.', query: 'hoodie molleton épais' },
  { key: 'knitvest', type: 'Gilet sans manches', title: 'Un pull sans manches', g: 'm', colors: ['Écru', 'Marine', 'Marron'], styles: ['Preppy', 'Vintage', 'Classique'], season: 'mid', why: 'Sur une chemise : une touche rétro qui structure la tenue.', query: 'pull sans manches maille' },
  { key: 'fleece', type: 'Polaire', title: 'Une polaire', g: 'f', colors: ['Écru', 'Kaki', 'Marron', 'Noir'], styles: ['Workwear', 'Casual', 'Streetwear', 'Sportswear'], season: 'winter', why: 'Chaude et légère, très tendance en version épaisse (sherpa).', query: 'polaire sherpa zippée' },
  // Bas
  { key: 'chino', type: 'Chino', title: 'Un chino droit', g: 'm', colors: ['Beige', 'Marine', 'Kaki', 'Écru', 'Gris'], styles: ['Classique', 'Casual', 'Preppy', 'Minimaliste'], season: 'all', why: 'L’alternative au jean : avec un pull, une chemise ou un sweat.', query: 'chino coupe droite' },
  { key: 'pleated', type: 'Pantalon', title: 'Un pantalon à pinces', g: 'm', colors: ['Gris', 'Marron', 'Beige', 'Noir', 'Écru'], styles: ['Chic', 'Classique', 'Minimaliste'], season: 'all', why: 'Coupe ample et tombé fluide : élégant avec des baskets comme avec des mocassins.', query: 'pantalon à pinces', match: /pinces/i, wide: true },
  { key: 'wide', type: 'Pantalon large', title: 'Un pantalon large', g: 'm', colors: ['Écru', 'Gris', 'Noir', 'Marron', 'Olive'], styles: ['Streetwear', 'Minimaliste', 'Casual'], season: 'all', why: 'La silhouette du moment, à équilibrer avec un haut plus court ou plus ajusté.', query: 'pantalon large taille haute homme', wide: true },
  { key: 'cord', type: 'Pantalon', title: 'Un pantalon en velours côtelé', g: 'm', colors: ['Écru', 'Marron', 'Chocolat', 'Vert sapin', 'Beige'], styles: ['Vintage', 'Workwear', 'Casual', 'Classique'], season: 'winter', why: 'Plus chaud qu’un chino et plein de texture : il change du jean tout l’hiver.', query: 'pantalon velours côtelé', match: /velours/i },
  { key: 'cargo', type: 'Cargo', title: 'Un pantalon cargo', g: 'm', colors: ['Kaki', 'Noir', 'Beige', 'Olive', 'Gris'], styles: ['Streetwear', 'Workwear'], season: 'all', why: 'Utilitaire et décontracté, avec un sweat ou un t-shirt épais.', query: 'pantalon cargo coupe droite' },
  { key: 'rawjean', type: 'Jean', title: 'Un jean brut', fixed: true, colors: ['Denim'], styles: ['Classique', 'Casual', 'Workwear', 'Minimaliste'], season: 'all', why: 'Foncé et uni, c’est le jean qui s’habille le plus facilement.', query: 'jean brut coupe droite', match: /brut|raw/i },
  { key: 'blackjean', type: 'Jean', title: 'Un jean noir', fixed: true, colors: ['Noir'], styles: ['Rock', 'Streetwear', 'Minimaliste', 'Casual'], season: 'all', why: 'Plus habillé qu’un bleu, il fait ressortir tout ce qui est clair.', query: 'jean noir coupe droite' },
  { key: 'ecrujean', type: 'Jean', title: 'Un jean écru', fixed: true, colors: ['Écru'], styles: ['Casual', 'Minimaliste', 'Vintage'], season: 'all', why: 'Il éclaire les tenues foncées et se porte toute l’année, même en hiver.', query: 'jean écru coupe droite' },
  { key: 'shorts', type: 'Short', title: 'Un short en coton', g: 'm', colors: ['Beige', 'Marine', 'Kaki', 'Écru'], styles: ['Casual', 'Classique', 'Preppy'], season: 'summer', why: 'Au-dessus du genou, avec un polo ou une chemise en lin.', query: 'short chino homme' },
  // Vestes et manteaux
  { key: 'overshirt', type: 'Surchemise', title: 'Une surchemise', g: 'f', colors: ['Kaki', 'Marine', 'Écru', 'Marron', 'Olive'], styles: ['Workwear', 'Casual', 'Minimaliste'], season: 'mid', why: 'Entre la chemise et la veste : ouverte sur un t-shirt ou un pull fin.', query: 'surchemise laine' },
  { key: 'chore', type: 'Blouson', title: 'Une veste de travail en toile', g: 'f', colors: ['Marine', 'Écru', 'Kaki', 'Marron'], styles: ['Workwear', 'Vintage', 'Casual'], season: 'mid', why: 'La « chore jacket » : poches plaquées, toile robuste, elle va avec tous les jeans.', query: 'chore jacket veste de travail', match: /chore|travail|worker/i },
  { key: 'bomber', type: 'Bomber', title: 'Un bomber', g: 'm', colors: ['Kaki', 'Noir', 'Marine', 'Olive'], styles: ['Streetwear', 'Casual'], season: 'mid', why: 'Court et net, il équilibre bien un pantalon droit ou large.', query: 'bomber homme' },
  { key: 'suede', type: 'Veste en cuir', title: 'Une veste en daim', g: 'f', colors: ['Marron', 'Camel', 'Chocolat', 'Beige'], styles: ['Vintage', 'Casual', 'Rock', 'Classique'], season: 'mid', why: 'Une matière chaleureuse qui réveille les tenues neutres.', query: 'veste daim homme', match: /daim|su[eè]de/i },
  { key: 'peacoat', type: 'Caban', title: 'Un caban', g: 'm', colors: ['Marine', 'Camel', 'Noir'], styles: ['Classique', 'Preppy'], season: 'winter', why: 'Chaud, intemporel, et plus décontracté qu’un manteau long.', query: 'caban laine' },
  { key: 'woolcoat', type: 'Manteau', title: 'Un manteau en laine', g: 'm', colors: ['Camel', 'Gris', 'Marine', 'Marron'], styles: ['Classique', 'Chic', 'Minimaliste'], season: 'winter', why: 'Un manteau long donne de l’allure à n’importe quelle tenue, même un jean et un sweat.', query: 'manteau laine long', match: /laine/i },
  { key: 'parka', type: 'Parka', title: 'Une parka', g: 'f', colors: ['Kaki', 'Marine', 'Noir', 'Olive'], styles: ['Casual', 'Workwear', 'Streetwear'], season: 'winter', why: 'Pour les vrais froids et la pluie, avec une capuche.', query: 'parka homme capuche' },
  { key: 'gilet', type: 'Doudoune légère', title: 'Une doudoune sans manches', g: 'f', colors: ['Noir', 'Marine', 'Kaki', 'Marron', 'Écru'], styles: ['Casual', 'Sportswear', 'Streetwear'], season: 'mid', why: 'Sur un sweat ou sous un manteau : de la chaleur sans encombrer les bras.', query: 'doudoune sans manches', match: /sans manches/i },
  { key: 'trench', type: 'Trench', title: 'Un trench', g: 'm', colors: ['Beige', 'Marine', 'Kaki'], styles: ['Classique', 'Chic', 'Minimaliste'], season: 'mid', why: 'Le classique de la mi-saison, qui protège aussi de la pluie.', query: 'trench homme' },
  { key: 'blazer', type: 'Blazer', title: 'Un blazer non doublé', g: 'm', colors: ['Marine', 'Gris', 'Marron', 'Beige'], styles: ['Chic', 'Classique', 'Preppy'], season: 'all', why: 'Souple et sans épaulettes, il se porte sur un t-shirt avec un jean.', query: 'blazer déstructuré non doublé' },
  { key: 'rain', type: 'Imperméable', title: 'Une veste imperméable', g: 'f', colors: ['Kaki', 'Marine', 'Noir', 'Jaune', 'Olive'], styles: ['Casual', 'Minimaliste', 'Sportswear'], season: 'mid', why: 'Légère et pliable : la pluie ne gâchera plus une tenue.', query: 'veste imperméable légère' },
  { key: 'denimjacket', type: 'Veste en jean', title: 'Une veste en jean', g: 'f', colors: ['Denim', 'Écru', 'Noir'], styles: ['Casual', 'Vintage', 'Workwear'], season: 'mid', why: 'Sur un hoodie ou un pull : la veste décontractée par excellence.', query: 'veste en jean' },
  // Chaussures
  { key: 'whitesneakers', type: 'Sneakers blanches', title: 'Des baskets blanches en cuir', fixed: true, colors: ['Blanc'], styles: ['Minimaliste', 'Casual', 'Classique'], season: 'all', why: 'Elles vont avec tout, du jean au pantalon à pinces.', query: 'baskets blanches cuir', match: /blanc|white|killshot|stan smith|common projects|air force/i },
  { key: 'retro', type: 'Baskets', title: 'Des baskets rétro en daim', g: 'f', pl: true, colors: ['Gris', 'Marine', 'Vert', 'Marron', 'Beige', 'Bordeaux'], styles: ['Casual', 'Streetwear', 'Vintage'], season: 'all', why: 'Une touche de couleur ou de matière au pied, sans en faire trop.', query: 'baskets rétro daim', match: /gazelle|samba|daim|su[eè]de/i },
  { key: 'runner', type: 'Running', title: 'Des baskets running', g: 'f', pl: true, colors: ['Gris', 'Beige', 'Noir', 'Écru'], styles: ['Sportswear', 'Streetwear', 'Casual'], season: 'all', why: 'Les silhouettes running rétro sont partout, même avec un pantalon droit.', query: 'baskets running lifestyle', match: /2002|1906|990|running|runner/i },
  { key: 'loafers', type: 'Mocassins', title: 'Des mocassins', g: 'm', pl: true, colors: ['Marron', 'Noir', 'Chocolat'], styles: ['Classique', 'Chic', 'Preppy'], season: 'all', why: 'Avec un chino ou un jean : élégant sans être strict.', query: 'mocassins cuir homme' },
  { key: 'chelsea', type: 'Chelsea boots', title: 'Des chelsea boots en daim', g: 'f', pl: true, colors: ['Marron', 'Chocolat', 'Noir', 'Beige'], styles: ['Classique', 'Casual', 'Rock'], season: 'winter', why: 'Faciles à enfiler, elles habillent un jean et tiennent chaud.', query: 'chelsea boots daim' },
  { key: 'workboots', type: 'Boots', title: 'Des boots à lacets', g: 'f', pl: true, colors: ['Marron', 'Noir', 'Camel'], styles: ['Workwear', 'Rock', 'Vintage', 'Casual'], season: 'winter', why: 'Robustes pour la pluie et le froid, avec un jean à revers.', query: 'boots lacets cuir homme' },
  { key: 'suedederby', type: 'Derbies', title: 'Des derbies en daim', g: 'm', pl: true, colors: ['Marron', 'Chocolat', 'Beige'], styles: ['Classique', 'Chic', 'Casual'], season: 'all', why: 'Plus décontractées que le cuir lisse : avec un chino ou un jean brut.', query: 'derbies daim', match: /daim|su[eè]de/i },
  { key: 'espadrilles', type: 'Espadrilles', title: 'Des espadrilles', g: 'f', pl: true, colors: ['Écru', 'Marine', 'Beige'], styles: ['Casual', 'Bohème', 'Classique'], season: 'summer', why: 'Légères et faciles avec un short ou un chino retroussé.', query: 'espadrilles homme' },
  // Accessoires
  { key: 'scarf', type: 'Écharpe', title: 'Une écharpe en laine', g: 'f', colors: ['Camel', 'Gris', 'Bordeaux', 'Écru', 'Marine', 'Vert sapin', 'Rouge'], styles: ['Classique', 'Casual', 'Chic'], season: 'winter', why: 'L’accessoire qui apporte une couleur ou une matière à un manteau sombre.', query: 'écharpe laine' },
  { key: 'beanie', type: 'Bonnet', title: 'Un bonnet côtelé', g: 'm', colors: ['Gris', 'Écru', 'Marine', 'Marron', 'Kaki', 'Bordeaux', 'Rouge', 'Moutarde'], styles: ['Casual', 'Streetwear', 'Workwear'], season: 'winter', why: 'Chaud et facile, il ajoute une couleur sans risque.', query: 'bonnet côtelé laine' },
  { key: 'cap', type: 'Casquette', title: 'Une casquette', g: 'f', colors: ['Marine', 'Beige', 'Noir', 'Vert sapin'], styles: ['Casual', 'Streetwear', 'Sportswear'], season: 'all', why: 'La finition décontractée d’une tenue de week-end.', query: 'casquette coton' },
  { key: 'belt', type: 'Ceinture', title: 'Une ceinture en cuir', g: 'f', colors: ['Marron', 'Noir'], styles: ['Classique', 'Chic', 'Casual'], season: 'all', why: 'À accorder avec tes chaussures : marron avec marron, noir avec noir.', query: 'ceinture cuir homme' },
  { key: 'backpack', type: 'Sac à dos', title: 'Un sac à dos', g: 'm', colors: ['Noir', 'Kaki', 'Marine'], styles: ['Casual', 'Workwear', 'Minimaliste'], season: 'all', why: 'Sobre et pratique, il ne casse pas une tenue soignée.', query: 'sac à dos minimaliste' },
  { key: 'watch', type: 'Montre', title: 'Une montre', g: 'f', colors: ['Argenté', 'Doré'], styles: ['Classique', 'Minimaliste', 'Chic'], season: 'all', why: 'Une montre simple sur bracelet cuir ou acier : la finition d’une tenue.', query: 'montre minimaliste' },
];

export const CATS = Object.fromEntries(CATALOG.map((e) => [e.key, TYPES[e.type]?.cat || 'top']));

/* -------- Accord des couleurs en français -------- */

const AGREE = {
  Blanc: ['blanc', 'blanche', 'blancs', 'blanches'],
  Noir: ['noir', 'noire', 'noirs', 'noires'],
  Gris: ['gris', 'grise', 'gris', 'grises'],
  Vert: ['vert', 'verte', 'verts', 'vertes'],
  Bleu: ['bleu', 'bleue', 'bleus', 'bleues'],
  Denim: ['bleu', 'bleue', 'bleus', 'bleues'],
  Écru: ['écru', 'écrue', 'écrus', 'écrues'],
  Violet: ['violet', 'violette', 'violets', 'violettes'],
  Doré: ['doré', 'dorée', 'dorés', 'dorées'],
  Argenté: ['argenté', 'argentée', 'argentés', 'argentées'],
  Beige: ['beige', 'beige', 'beiges', 'beiges'],
  Rose: ['rose', 'rose', 'roses', 'roses'],
  Jaune: ['jaune', 'jaune', 'jaunes', 'jaunes'],
  Rouge: ['rouge', 'rouge', 'rouges', 'rouges'],
};
/** « marine », « blanche », « grises »… selon le genre et le nombre. */
export function colorAdj(name, g = 'm', pl = false) {
  const forms = AGREE[name];
  if (!forms) return name.toLowerCase(); // marine, camel, kaki, bleu clair… : invariables
  return forms[(g === 'f' ? 1 : 0) + (pl ? 2 : 0)];
}

/* -------- Outils -------- */

const COLOR_WORDS = new Set(
  [...PALETTE.flatMap((p) => p.name.toLowerCase().split(' ')), ...Object.values(AGREE).flat(), 'claire', 'clairs', 'foncé', 'foncée', 'délavé', 'délavée', 'chiné', 'chinée', 'ciel'],
);
/** « Pull demi-zip anthracite Ralph Lauren » → « Pull demi-zip Ralph Lauren ». */
export function stripColors(name) {
  return String(name || '').split(/\s+/).filter((w) => !COLOR_WORDS.has(w.toLowerCase())).join(' ').trim();
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function seasonNow(now) {
  const m = now.getMonth() + 1;
  return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : m <= 10 ? 'autumn' : 'late';
}
const SEASON_FIT = {
  winter: { winter: 1, mid: 0.55, summer: 0.1, all: 0.8 },
  late: { winter: 1, mid: 0.65, summer: 0.1, all: 0.8 }, // novembre
  spring: { winter: 0.3, mid: 1, summer: 0.75, all: 0.8 },
  summer: { winter: 0.1, mid: 0.5, summer: 1, all: 0.8 },
  autumn: { winter: 0.75, mid: 1, summer: 0.2, all: 0.8 },
};

const PARTNERS = { top: ['bottom', 'knit', 'outer'], knit: ['bottom', 'top', 'outer'], bottom: ['top', 'knit', 'shoes'], outer: ['top', 'knit', 'bottom'], shoes: ['bottom'], accessory: ['outer', 'knit', 'shoes'] };
const BROAD = ['sweater', 'shirt', 'pants', 'tshirt', 'sneaker'];

/** Contexte commun (calculé une fois) : ton dressing, tes goûts, ce que tu portes. */
function context(items, prefs, { memory = {}, history = [], wishlist = [], gaps = [], now = new Date() } = {}) {
  const active = (items || []).filter((i) => (i.status || 'active') === 'active');
  const clothes = active.filter((i) => ['top', 'knit', 'bottom', 'outer', 'dress'].includes(i.category));
  const infos = clothes.filter((i) => i.colors?.[0]).map((i) => colorInfo(i.colors[0]));
  const darkShare = infos.length ? infos.filter((c) => c.l < 0.38).length / infos.length : 0;
  const colorCount = {};
  for (const i of active) if (i.colors?.[0]?.name) colorCount[i.colors[0].name] = (colorCount[i.colors[0].name] || 0) + 1;
  const catCount = {};
  for (const i of active) catCount[i.category] = (catCount[i.category] || 0) + 1;
  const fs = clothes.map(fOf).sort((a, b) => a - b);
  const hidden = activeHidden(prefs, now);
  const noColors = new Set([...(prefs.dislikedColors || []), ...hidden.filter((e) => e.reason === 'color').flatMap((e) => e.colors)]);
  return {
    active,
    prefs,
    A: prefs.answers || {},
    liked: prefs.likedStyles || [],
    disliked: prefs.dislikedStyles || [],
    likedColors: new Set(prefs.likedColors || []),
    noColors,
    // une tendance écartée écarte aussi la pièce du catalogue la plus proche (blouson en daim → veste en daim)
    hiddenKinds: new Set(hidden.filter((e) => e.kind && e.reason !== 'color').flatMap((e) => [e.kind, TRENDS.find((t) => t.key === e.kind)?.base].filter(Boolean))),
    memColor: memory.color || {},
    memStyle: memory.style || {},
    wear: wearCountMap(history),
    darkShare,
    colorCount,
    catCount,
    medianF: fs.length ? fs[Math.floor(fs.length / 2)] : 2,
    season: seasonNow(now),
    wishes: new Set((wishlist || []).map((w) => `${w.type}|${w.colors?.[0]?.name || ''}`)),
    gapTypes: new Set((gaps || []).filter((g) => !String(g.id).startsWith('orphan-')).map((g) => g.type)),
    palette: seasonOf(prefs),
    body: prefs.body || {},
    uses: new Set([...(prefs.occasions || []), ...(prefs.answers?.occasions || [])]),
    podium: podiumTaste(prefs),
  };
}

/**
 * Ce que tes notes du podium disent de tes goûts : la note de chaque sorte de pièce, et une
 * tendance par catégorie et par style (de -1 à 1), pour orienter les pièces que tu n'as pas notées.
 */
export function podiumTaste(prefs = {}) {
  const ratings = prefs.podium?.ratings || {};
  const cat = {}, style = {}, n = {}, ns = {};
  for (const [kind, r] of Object.entries(ratings)) {
    const e = CATALOG.find((x) => x.key === kind);
    if (!e || !r) continue;
    const v = (r - 3) / 2;
    const c = CATS[kind];
    cat[c] = (cat[c] || 0) + v;
    n[c] = (n[c] || 0) + 1;
    for (const st of e.styles) {
      style[st] = (style[st] || 0) + v;
      ns[st] = (ns[st] || 0) + 1;
    }
  }
  for (const c in cat) cat[c] /= n[c] + 1;
  for (const st in style) style[st] /= ns[st] + 1;
  return { ratings, cat, style };
}

/** Effet de tes notes sur une sorte de pièce : multiplicateur (0 = écartée). */
export function tasteFactor(taste, kind) {
  const r = taste.ratings[kind];
  if (r) return [0, 0, 0.55, 0.9, 1.15, 1.3][r];
  const e = CATALOG.find((x) => x.key === kind);
  if (!e) return 1;
  const st = e.styles.reduce((a, x) => a + (taste.style[x] || 0), 0) / e.styles.length;
  return Math.max(0.7, Math.min(1.25, 1 + 0.18 * (taste.cat[CATS[kind]] || 0) + 0.2 * st));
}

/*
 * Pièces qui font le même travail : un pull écru, qu'il soit en mérinos, en grosse maille ou à demi-zip,
 * reste un pull écru. `color` = groupes où avoir déjà la couleur suffit à écarter l'idée ;
 * `kin` = groupes où chaque pièce déjà là rend la suivante moins utile, même dans une autre couleur.
 */
const ALIKE = {
  color: [
    ['Pull', 'Pull col V', 'Pull col roulé', 'Sweat', 'Hoodie', 'Cardigan', 'Polaire', 'Gilet sans manches'],
    ['T-shirt', 'T-shirt manches longues'],
    ['Chemise', 'Chemise en lin'],
    ['Pantalon', 'Pantalon large', 'Pantalon de costume', 'Chino', 'Cargo'],
    ['Baskets', 'Sneakers blanches', 'Running'],
    ['Boots', 'Chelsea boots', 'Bottines'],
    ['Surchemise', 'Blouson', 'Bomber'],
    ['Manteau', 'Caban', 'Parka'],
    ['Imperméable', 'Coupe-vent'],
  ],
  kin: [
    ['Pull', 'Pull col V'],
    ['Pantalon', 'Pantalon large', 'Pantalon de costume', 'Chino'],
    ['Chemise', 'Chemise en lin'],
    ['Baskets', 'Sneakers blanches', 'Running'],
  ],
};
const groupOf = (kind, type) => ALIKE[kind].find((g) => g.includes(type)) || [type];
const plain = (p) => !p || p === 'Uni';
// Les t-shirts se rachètent dans la même couleur (jusqu'à trois) : on en change tous les jours.
const DOUBLES = ['T-shirt', 'T-shirt manches longues'];
// Les bas : la même couleur n'a d'intérêt que dans une autre coupe.
const WIDE = ['Pantalon large', 'Cargo'];
const cutOf = (type, fit, wide) => (wide || WIDE.includes(type) || ['Ample', 'Oversize'].includes(fit) ? 'large' : fit === 'Ajustée' ? 'ajustée' : 'droite');

/** Une pièce de cette sorte et de cette couleur est-elle déjà dans ton dressing ? */
function ownership(ctx, e, color, cat) {
  const shape = TYPES[e.type]?.shape;
  const lab = rgbToLab(hexToRgb(color.hex));
  const same = ctx.active.filter((i) => {
    if (i.category !== cat) return false;
    if (e.match) return e.match.test(i.name || '') || (!BROAD.includes(shape) && typeInfo(i.type, i.category).shape === shape && i.type === e.type);
    return i.type === e.type || (!BROAD.includes(shape) && typeInfo(i.type, i.category).shape === shape);
  });
  // noir et anthracite dans la même pièce : de loin, c'est la même
  const near = (i) => {
    if (!i.colors?.[0]) return false;
    const l = rgbToLab(hexToRgb(i.colors[0].hex));
    return i.colors[0].name === color.name || deltaE(lab, l) < 15 || (cat === 'outer' && lab.L < 32 && l.L < 32 && Math.hypot(l.a, l.b) < 6 && Math.hypot(lab.a, lab.b) < 6);
  };
  // la même couleur dans une pièce qui fait le même travail : tu l'as déjà (un haut à motif ne remplace pas un uni)
  const alike = groupOf('color', e.type);
  const matches = [...new Set([...same.filter(near), ...ctx.active.filter((i) => i.category === cat && alike.includes(i.type) && plain(i.pattern) === plain(e.pattern) && near(i))])];
  const cut = cutOf(e.type, null, e.wide);
  const other = cat === 'bottom' && matches.length > 0 && matches.every((i) => cutOf(i.type, i.fit) !== cut);
  const close = DOUBLES.includes(e.type) ? matches.length >= 3 : matches.length > 0 && !other;
  const twin = other ? `Même couleur que « ${matches[0].name} », mais en coupe ${cut}.` : '';
  const kinds = groupOf('kin', e.type);
  return { same: same.length, close, twin, kin: ctx.active.filter((i) => i.category === cat && kinds.includes(i.type)).length };
}

/** Note d'une pièce envisagée (0 à ~1,2) et les raisons qui la justifient pour toi. */
function scoreIdea(ctx, e, colorName, cat) {
  const color = colorByName(colorName);
  if (!color || ctx.noColors.has(colorName)) return null;
  const ci = colorInfo(color);
  const f = TYPES[e.type]?.formality ?? 2;
  const A = ctx.A;
  // Filtres : ce que tu as dit ne pas vouloir
  if (e.styles.every((s) => ctx.disliked.includes(s))) return null;
  // un accord qui marche avec ce que tu as déjà (bordeaux et marine ; rouge, bleu et noir…)
  const accord = paletteWith(colorName, cat, ctx.active);
  // tu préfères les neutres : une couleur vive n'est proposée que si elle réunit un de ces accords, et
  // seulement en haut ou en accessoire (jamais un manteau jaune ni des chaussures rouges)
  if (A.colors === 'neutral' && !ci.neutral && !(accord && ['top', 'knit', 'accessory'].includes(cat))) return null;
  if (A.patterns === 'plain' && e.pattern) return null;
  if (cat === 'accessory' && A.accessories === 'rarely') return null;
  if (A.fitBottom === 'slim' && e.wide) return null;
  // Un manteau ou un trench se porte sur tout, même un sweat : seules les pièces habillées
  // (blazer, mocassins…) sont écartées si tu t'habilles décontracté.
  const coat = cat === 'outer' && TYPES[e.type]?.shape === 'coat';
  if (A.workDress === 'casual' && f >= 4 && !coat && !ctx.liked.some((s) => ['Chic', 'Business'].includes(s))) return null;
  // Ta colorimétrie : près du visage, on écarte les couleurs qui te ternissent (sauf si tu les aimes)
  const face = ['top', 'knit', 'outer'].includes(cat) || (cat === 'accessory' && /Écharpe|Bonnet|Casquette/.test(e.type));
  const pf = face ? paletteFit(colorName, ctx.palette) : 0;
  if (pf < 0 && !ctx.likedColors.has(colorName)) return null;
  const seasonHit = pf > 0 && ctx.palette.best.includes(colorName);
  const own = ownership(ctx, e, color, cat);
  if (own.close) return null; // tu l'as déjà
  const taste = tasteFactor(ctx.podium, e.key);
  if (taste === 0) return null; // noté 1 sur 5 dans le podium : plus proposé
  if (ctx.wishes.has(`${e.type}|${colorName}`)) return null; // déjà dans tes envies

  // Va avec combien de tes pièces ?
  const partners = ctx.active.filter((i) => PARTNERS[cat]?.includes(i.category) && i.colors?.[0]);
  const BROWN = ['Marron', 'Chocolat', 'Camel'];
  const fits = [];
  for (const p of partners) {
    const pc = p.colors[0].name;
    // chaussures marron et pantalon noir : un accord à éviter
    if ((cat === 'shoes' && BROWN.includes(colorName) && pc === 'Noir' && p.category === 'bottom') || (cat === 'bottom' && colorName === 'Noir' && BROWN.includes(pc) && p.category === 'shoes')) continue;
    // du gris sur du gris n'apporte rien (sauf le t-shirt, qui se glisse sous un pull)
    if (isGrey(colorName) && isGrey(pc) && cat !== 'top' && p.category !== 'top') continue;
    const h = harmony([color, p.colors[0]]).score;
    if (h >= 0.3 && Math.abs(f - fOf(p)) <= (coat ? 3 : 1.6)) fits.push({ p, w: h + (ctx.wear[p.id] || 0) * 0.05 + (p.rating >= 5 ? 0.1 : 0) + (p.rating === 4 ? 0.04 : 0) });
  }
  fits.sort((a, b) => b.w - a.w);
  const good = fits.length;
  const bests = fits.slice(0, 4).map((x) => x.p);
  const complement = partners.length ? Math.min(1, good / Math.max(4, partners.length * 0.5)) : 0.5;
  // Nouveauté : une sorte de pièce ou une couleur qui manque
  const typeNovelty = own.twin ? 0.25 : own.same === 0 ? (own.kin >= 3 ? 0.6 : own.kin ? 0.8 : 1) : own.same === 1 ? 0.5 : 0.25;
  const n = ctx.colorCount[colorName] || 0;
  let colorNovelty = n === 0 ? 0.85 : n === 1 ? 0.7 : n === 2 ? 0.45 : 0.2;
  const brightens = ctx.darkShare >= 0.5 && ci.l >= 0.7 && cat !== 'accessory';
  if (brightens) colorNovelty = 1;
  const catNeed = Math.max(0, 1 - (ctx.catCount[cat] || 0) / 8);
  // Tes styles
  const styleHit = e.styles.find((s) => ctx.liked.includes(s));
  const memS = Math.max(0, ...e.styles.map((s) => ctx.memStyle[s] || 0));
  const style = (styleHit ? 1 : ctx.liked.length ? 0.35 : 0.6) + Math.tanh(memS / 4) * 0.2;
  // Tes couleurs
  const memC = ctx.memColor[colorName] || 0;
  let colorPref = ctx.likedColors.has(colorName) ? 1 : ci.neutral ? 0.7 : A.colors === 'bold' ? 0.85 : A.colors === 'touch' ? 0.6 : 0.45;
  colorPref += Math.tanh(memC / 4) * 0.25;
  if (seasonHit) colorPref = Math.max(colorPref, 1) + 0.15;
  else if (pf > 0) colorPref = Math.max(colorPref, 0.8);
  // Saison, élégance, coupe, occasions
  const seasonFit = SEASON_FIT[ctx.season][e.season] ?? 0.8;
  let formFit = Math.abs(f - ctx.medianF) <= (coat ? 2.5 : 1.5) ? 1 : 0.5;
  if (A.workDress === 'formal' && f <= 1) formFit *= 0.7;
  let bonus = 0;
  if (A.fitBottom === 'wide' && e.wide) bonus += 0.08;
  if (A.fitTop === 'loose' && ['Hoodie', 'Sweat'].includes(e.type)) bonus += 0.04;
  if (A.patterns === 'love' && e.pattern) bonus += 0.06;
  if (A.accessories === 'often' && cat === 'accessory') bonus += 0.05;
  if ((ctx.prefs.occasions || []).includes('sport') && e.type === 'Running') bonus += 0.05;
  if (A.workDress === 'smart' && ['oxford', 'merino', 'chino', 'pleated', 'loafers', 'knitpolo'].includes(e.key)) bonus += 0.05;
  if (A.commute === 'bike' && ['rain', 'parka', 'gilet'].includes(e.key)) bonus += 0.05;
  // Un accord de couleurs complet, ou une pièce qui aide à couper la tenue en tiers (pantalon taille haute, veste courte)
  if (accord) bonus += ci.neutral ? 0.03 : 0.09;
  const probe = { type: e.type, category: cat, name: `${e.title} ${e.query}` };
  const lift = cat === 'bottom' && highWaist(probe) && ctx.active.filter(highWaist).length < 3 ? 'legs' : cat === 'outer' && shortUpper(probe) && ctx.active.filter((i) => i.category === 'outer' && shortUpper(i)).length < 2 ? 'top' : '';
  if (lift) bonus += 0.04;
  const morph = morphoBonus(e.key, ctx.body);
  bonus += morph.bonus;
  if (ctx.gapTypes.has(e.type)) bonus -= 0.3; // déjà dans « Ce qui manque »
  if (seasonFit <= 0.1) bonus -= 0.18; // pas d'espadrilles en décembre
  else if (seasonFit <= 0.3) bonus -= 0.07;
  let score = 0.3 * complement + 0.12 * typeNovelty + 0.12 * colorNovelty + 0.06 * catNeed + 0.16 * style + 0.1 * colorPref + 0.09 * seasonFit + 0.05 * formFit + bonus;
  if (cat === 'accessory') score *= 0.85;
  // Tes notes du podium orientent aussi les idées
  score *= 0.75 + 0.25 * taste;
  return { score, accord, lift, same: own.same, kin: own.kin, twin: own.twin, color, good, bests, brightens, styleHit, liked: ctx.likedColors.has(colorName) || memC >= 3, f, seasonHit, season: ctx.palette?.name, morphWhy: morph.bonus > 0 ? morph.why : '' };
}

export const LIFT_WHY = {
  legs: 'Taille haute : un tiers en haut, deux tiers en bas, la jambe paraît plus longue.',
  top: 'Elle s’arrête à la taille : avec un pantalon taille haute, la jambe paraît plus longue.',
};

/** Les raisons propres à toi, sans répéter la même phrase ni la même pièce d'une carte à l'autre (used). */
function personalWhy(s, colorName, used = new Set()) {
  const out = s.twin ? [s.twin] : [];
  const accord = s.accord && !used.has('a:' + s.accord.palette.id) ? s.accord : null;
  const ex = s.bests.find((p) => !used.has('p:' + p.id)) || null;
  if (accord) {
    // l'accord cite déjà des pièces : pas besoin d'un autre exemple
    used.add('a:' + accord.palette.id);
    out.push(paletteWhy(accord));
    if (s.good >= 2) out.push(`Va avec ${s.good} de tes pièces.`);
  } else if (s.good >= 2 && ex) {
    used.add('p:' + ex.id);
    out.push(`Va avec ${s.good} de tes pièces, par exemple « ${ex.name} ».`);
  }
  if (s.lift && !used.has('lift')) {
    used.add('lift');
    out.push(LIFT_WHY[s.lift]);
  }
  if (s.seasonHit && !used.has('season:' + colorName)) {
    used.add('season:' + colorName);
    out.push(`${/^[aeiouyéèêàâ]/i.test(colorName) ? 'L’' : 'Le '}${colorName.toLowerCase()} fait partie de tes meilleures couleurs (${s.season}).`);
  } else if (s.brightens && !used.has('light')) {
    used.add('light');
    out.push('Une couleur claire pour éclairer tes tenues, souvent foncées.');
  } else if (s.liked && !used.has('c:' + colorName)) {
    used.add('c:' + colorName);
    out.push(`Du ${colorName.toLowerCase()}, une couleur que tu aimes.`);
  } else if (s.styleHit && !accord && !used.has('s:' + s.styleHit)) {
    used.add('s:' + s.styleHit);
    out.push(`Dans l’esprit ${s.styleHit.toLowerCase()} que tu aimes.`);
  }
  if (s.morphWhy && !used.has('m:' + s.morphWhy)) {
    used.add('m:' + s.morphWhy);
    out.push(`Pour ta silhouette : ${s.morphWhy}.`);
  }
  return out.join(' ');
}

function tagOf(s, fav) {
  if (fav) return 'D’après tes favoris';
  if (s.seasonHit) return 'Ta colorimétrie';
  if (s.accord && !s.color.neutral) return 'Accord de couleurs';
  if (s.morphWhy) return 'Ta silhouette';
  if (s.good >= 12) return 'Va avec tout';
  if (s.brightens) return 'Plus de lumière';
  if (s.liked) return 'Tes couleurs';
  if (s.styleHit) return `Esprit ${s.styleHit.toLowerCase()}`;
  return 'Pour toi';
}

/** Toutes les idées possibles pour toi, une par sorte de pièce, triées de la plus pertinente à la moins. */
export function ideaCandidates(items, prefs = {}, opts = {}) {
  const ctx = context(items, prefs, opts);
  if (!ctx.active.length) return [];
  const out = [];
  for (const e of CATALOG) {
    if (ctx.hiddenKinds.has(e.key)) continue;
    const cat = CATS[e.key];
    const scored = e.colors.map((c) => ({ c, s: scoreIdea(ctx, e, c, cat) })).filter((x) => x.s).sort((a, b) => b.s.score - a.s.score);
    if (!scored.length) continue;
    out.push({ kind: e.key, cat, e, scored });
  }
  // Tes pièces préférées dans une autre couleur
  const favs = ctx.active
    .filter((i) => i.category !== 'accessory' && ((ctx.wear[i.id] || 0) >= 3 || i.rating >= 5))
    .sort((a, b) => (ctx.wear[b.id] || 0) - (ctx.wear[a.id] || 0) || (b.rating || 0) - (a.rating || 0))
    .slice(0, 3);
  for (const it of favs) {
    if (ctx.hiddenKinds.has('fav:' + it.id)) continue;
    const base = stripColors(it.name) || it.type;
    const e = { key: 'fav:' + it.id, type: it.type, title: base, colors: ['Écru', 'Marine', 'Gris', 'Camel', 'Kaki', 'Marron', 'Noir', 'Blanc', 'Beige', 'Vert sapin', 'Bordeaux', 'Bleu clair', 'Denim'], styles: it.styles?.length ? it.styles : ['Casual'], season: 'all', match: null, fav: it };
    const sameType = ctx.active.filter((i) => i.category === it.category && i.type === it.type && i.colors?.[0]);
    const scored = e.colors
      .filter((c) => {
        const col = colorByName(c);
        return col && !sameType.some((i) => deltaE(rgbToLab(hexToRgb(col.hex)), rgbToLab(hexToRgb(i.colors[0].hex))) < 15);
      })
      .map((c) => ({ c, s: scoreIdea(ctx, { ...e, match: /^$/ }, c, it.category) }))
      .filter((x) => x.s)
      .map((x) => ({ ...x, s: { ...x.s, score: x.s.score + 0.12 } }))
      .sort((a, b) => b.s.score - a.s.score);
    if (scored.length) out.push({ kind: e.key, cat: it.category, e, scored });
  }
  return out.sort((a, b) => b.scored[0].s.score - a.scored[0].s.score);
}

/** Les pièces montrées à côté d'une idée : celles de l'accord d'abord, puis celles qui vont le mieux avec. */
export const pairsOf = (s) => [...new Set([...(s.accord?.pieces || []), ...(s.bests || [])])];

/** Met en forme une idée comme un conseil (même carte, même suppression que « Ce qui manque »). */
function toAdvice(cand, pickIndex = 0, used = new Set(), calm = false) {
  const { e, cat, scored } = cand;
  const main = scored[Math.min(pickIndex, scored.length - 1)];
  // en neutre, la seule couleur vive est celle qui réunit l'accord
  const alts = scored.filter((x) => x !== main && !(calm && !colorInfo(x.s.color).neutral) && x.s.score >= main.s.score - 0.12).slice(0, 2).map((x) => x.c);
  const fav = e.fav;
  const colorWord = fav ? colorAdj(main.c, 'm') : colorAdj(main.c, e.g, e.pl);
  const title = fav ? `${e.title} en ${main.c.toLowerCase()}` : e.fixed ? e.title : `${e.title} ${colorWord}`;
  const n = cand.wearCount;
  const why = fav
    ? `Tu ${n >= 3 ? `l’as porté ${n} fois` : 'l’adores'} : le même en ${main.c.toLowerCase()} te donnerait encore plus de tenues. ${personalWhy(main.s, main.c, used)}`.trim()
    : `${e.why} ${personalWhy(main.s, main.c, used)}`.trim();
  return {
    id: `idea:${e.key}:${main.c}`,
    kind: e.key,
    idea: true,
    title,
    why,
    category: cat,
    type: e.type,
    colors: [main.c, ...alts],
    query: fav ? `${e.title} ${main.c}`.toLowerCase() : `${e.query} ${main.c.toLowerCase()}`,
    priority: 3,
    tag: tagOf(main.s, !!fav),
    ref: fav ? fav.id : null,
    score: main.s.score,
    source: 'idea',
    pairs: pairsOf(main.s).slice(0, 3).map((p) => p.id),
  };
}

/**
 * Le lot d'idées affiché : les plus pertinentes, variées (une par famille), qui changent
 * à chaque « Actualiser » (round), sans reproposer tout de suite ce que tu viens de voir (seen).
 */
export function shoppingIdeas(items, prefs = {}, opts = {}) {
  const { round = 0, seen = [], count = 4 } = opts;
  const skip = new Set(opts.skipKinds || []);
  // les sortes de pièces que tu as écartées sont retirées avant de choisir, pour garder `count` idées
  const all = ideaCandidates(items, prefs, opts).filter((c) => !skip.has(c.kind) && applyHidden([{ id: `idea:${c.kind}:${c.scored[0].c}`, kind: c.kind, type: c.e.type, colors: [c.scored[0].c] }], prefs, opts.now).length);
  const wear = wearCountMap(opts.history || []);
  for (const c of all) if (c.e.fav) c.wearCount = wear[c.e.fav.id] || 0;
  // Un peu de hasard (stable pour un même lot) pour renouveler sans perdre la pertinence
  const ranked = all
    .map((c) => ({ c, r: c.scored[0].s.score + (hash(`${round}:${c.kind}`) - 0.5) * 0.28 }))
    .sort((a, b) => b.r - a.r)
    .map((x) => x.c);
  const seenSet = new Set(seen);
  const fresh = ranked.filter((c) => !seenSet.has(c.kind));
  const pool = fresh.length >= count ? fresh : [...fresh, ...ranked.filter((c) => seenSet.has(c.kind))];
  // tu préfères les neutres : une seule idée en couleur vive par lot
  const calm = prefs.answers?.colors === 'neutral';
  const vivid = (x) => !!x && !colorInfo(x.s.color).neutral;
  const picks = [];
  const usedCats = new Set();
  for (const pass of [0, 1]) {
    for (const c of pool) {
      if (picks.length >= count) break;
      if (picks.includes(c)) continue;
      if (calm && vivid(c.scored[0]) && picks.some((p) => vivid(p.scored[0]))) continue;
      const famille = c.cat === 'top' || c.cat === 'knit' ? 'haut' : c.cat;
      if (pass === 0 && usedCats.has(famille)) continue;
      if (c.cat === 'accessory' && picks.some((p) => p.cat === 'accessory')) continue;
      picks.push(c);
      usedCats.add(famille);
    }
  }
  // La couleur principale tourne aussi d'un lot à l'autre
  const used = new Set();
  const advice = picks.map((c) => {
    // couleur principale : tourne d'un lot à l'autre, et varie d'une carte à l'autre
    let i = Math.floor(hash(`${round}|${c.kind}`) * Math.min(2, c.scored.length));
    for (let k = 0; k < Math.min(3, c.scored.length); k++) {
      const j = (i + k) % Math.min(3, c.scored.length);
      if (!used.has('main:' + c.scored[j].c)) { i = j; break; }
    }
    if (calm && vivid(c.scored[i]) && used.has('vivid')) i = Math.max(0, c.scored.findIndex((x) => !vivid(x)));
    if (vivid(c.scored[i])) used.add('vivid');
    used.add('main:' + c.scored[i].c);
    return toAdvice(c, i, used, calm);
  });
  return applyHidden(advice, prefs);
}

/** Nouvel état après « Actualiser » : on retient les dernières idées vues pour ne pas les remontrer tout de suite. */
export function nextIdeasState(state = {}, shown = []) {
  const seen = [...shown.map((a) => a.kind), ...(state.seen || [])].filter((k, i, arr) => arr.indexOf(k) === i).slice(0, 12);
  return { round: (state.round || 0) + 1, seen };
}

/**
 * Les tendances de la saison qui vont avec TON dressing : chaque pièce tendance est notée comme
 * une idée (avec combien de tes vêtements elle va, tes styles, tes couleurs, ta colorimétrie,
 * ce que tu as déjà) et n'est gardée que si elle s'accorde avec au moins 3 de tes pièces.
 * Une tendance déjà couverte par « Ce qui manque » (même sorte, même couleur) n'est pas répétée.
 */
export function trendIdeas(items, prefs = {}, opts = {}) {
  const { count = 4, gaps = [] } = opts;
  const ctx = context(items, prefs, { ...opts, gaps: [] });
  if (!ctx.active.length) return [];
  const gapList = (gaps || []).filter((g) => !g.orphan);
  const cands = [];
  for (const t of TRENDS) {
    if (ctx.hiddenKinds.has(t.key) || (t.base && ctx.hiddenKinds.has(t.base))) continue;
    const cat = TYPES[t.type]?.cat || 'top';
    // la note de la pièce du catalogue la plus proche (podium, silhouette) vaut pour sa tendance
    const e = { ...t, key: t.base || t.key, why: t.trend };
    const scored = t.colors
      .map((c) => ({ c, s: scoreIdea(ctx, e, c, cat) }))
      .filter((x) => x.s && x.s.good >= 3)
      .sort((a, b) => b.s.score - a.s.score);
    if (!scored.length) continue;
    if (gapList.some((g) => (t.base && g.kind === t.base) || (g.type === t.type && g.colors?.includes(scored[0].c)))) continue;
    const probe = { id: `trend:${t.key}:${scored[0].c}`, kind: t.key, base: t.base, type: t.type, colors: [scored[0].c] };
    if (!applyHidden([probe], prefs, opts.now).length) continue;
    cands.push({ kind: t.key, cat, e: t, scored });
  }
  // une pièce que tu as déjà (même sorte) passe après les vraies nouveautés
  const rank = (c) => c.scored[0].s.score - 0.08 * Math.min(2, c.scored[0].s.same || 0);
  cands.sort((a, b) => rank(b) - rank(a));
  // Variété : d'abord une pièce par famille (haut, bas, veste, chaussures…) parmi les plus
  // pertinentes, puis les suivantes dans l'ordre
  const picks = [];
  const fam = (c) => (c.cat === 'top' || c.cat === 'knit' ? 'haut' : c.cat);
  const top = cands.length ? rank(cands[0]) : 0;
  for (const pass of [0, 1]) {
    for (const c of cands) {
      if (picks.length >= count) break;
      if (picks.includes(c)) continue;
      if (pass === 0 && (picks.some((p) => fam(p) === fam(c)) || rank(c) < top - 0.15)) continue;
      if (ctx.A.colors === 'neutral' && [c, ...picks].filter((x) => !colorInfo(x.scored[0].s.color).neutral).length > 1) continue;
      picks.push(c);
    }
  }
  const used = new Set();
  return picks.map((c) => {
    const t = c.e;
    const main = c.scored[0];
    const alts = c.scored.filter((x) => x !== main && !(ctx.A.colors === 'neutral' && !colorInfo(x.s.color).neutral) && x.s.score >= main.s.score - 0.12).slice(0, 2).map((x) => x.c);
    return {
      id: `trend:${t.key}:${main.c}`,
      kind: t.key,
      base: t.base || null,
      idea: true,
      trend: true,
      title: t.fixed ? t.title : `${t.title} ${colorAdj(main.c, t.g, t.pl)}`,
      why: `${t.trend} ${personalWhy(main.s, main.c, used)}`.trim(),
      category: c.cat,
      type: t.type,
      colors: [main.c, ...alts],
      query: `${t.query} ${main.c.toLowerCase()}`,
      priority: 3,
      tag: 'Tendance',
      score: main.s.score,
      source: 'trend',
      pairs: pairsOf(main.s).slice(0, 3).map((p) => p.id),
    };
  });
}

/** Déjà une sacoche (ou un sac porté à l'épaule) dans ton dressing ? */
export const hasBag = (items) => (items || []).some((i) => (i.status || 'active') === 'active' && ['Sacoche', 'Sac'].includes(i.type));

/**
 * Les sacoches qui iraient avec TON dressing, de la plus à la moins adaptée. Même note que les idées
 * (tes vestes, tes pulls, tes chaussures, tes styles, tes couleurs), avec une règle en plus : un sac en
 * cuir reprend la couleur de ta ceinture ou de tes chaussures en cuir. Rien si tu as déjà une sacoche.
 */
export function bagIdeas(items, prefs = {}, opts = {}) {
  const { count = 5 } = opts;
  if (!items?.length || hasBag(items)) return [];
  // une envie retire ce modèle-là, pas toutes les sacoches de la même couleur
  const wished = (b) => (opts.wishlist || []).some((w) => String(w.name || '').startsWith(b.title));
  const ctx = context(items, prefs, { ...opts, gaps: [], wishlist: [] });
  if (!ctx.active.length) return [];
  const leather = leatherOf(ctx.active);
  const tones = [];
  const cands = [];
  for (const b of BAGS) {
    if (ctx.hiddenKinds.has(b.key) || wished(b)) continue;
    const scored = b.colors
      .map((c) => {
        const s = scoreIdea(ctx, b, c, 'accessory');
        if (!s) return null;
        const twin = leather ? leatherMatch(c, leather.color) : 0;
        if (b.leather && twin < 0) return null; // cuir marron avec une ceinture noire : à éviter
        s.leather = b.leather && twin > 0 ? leather.item : null;
        // une seule sacoche, portée tous les jours : la couleur qui va avec tout passe avant la nouveauté
        s.score += (b.leather ? 0.1 : 0.05) * twin + (EVERYDAY[c] || 0) + (b.use && ctx.uses.has(b.use) ? 0.05 : 0) + (SEASON_FIT[ctx.season][b.season] < 0.6 ? -0.05 : 0);
        return { c, s };
      })
      .filter(Boolean)
      .sort((x, y) => y.s.score - x.s.score);
    if (!scored.length) continue;
    if (!applyHidden([{ id: `bag:${b.key}:${scored[0].c}`, kind: b.key, type: b.type, colors: [scored[0].c] }], prefs, opts.now).length) continue;
    cands.push({ b, scored });
  }
  cands.sort((x, y) => y.scored[0].s.score - x.scored[0].s.score);
  const used = new Set();
  return cands.slice(0, count).map(({ b, scored }) => {
    // la couleur varie d'un modèle à l'autre quand elle va presque aussi bien
    const main = scored.find((x) => !tones.includes(x.c) && x.s.score >= scored[0].s.score - 0.05) || scored[0];
    tones.push(main.c);
    const calm = ctx.A.colors === 'neutral';
    const alts = scored.filter((x) => x !== main && !(calm && !colorInfo(x.s.color).neutral) && x.s.score >= main.s.score - 0.12).slice(0, 2).map((x) => x.c);
    const it = main.s.leather;
    const lead = it && !used.has('leather') ? (used.add('leather'), `Même couleur que « ${it.name} » : ceinture, chaussures et sac en cuir s’accordent toujours.`) : '';
    return {
      id: `bag:${b.key}:${main.c}`,
      kind: b.key,
      idea: true,
      pic: bagPic(b.key, main.c),
      title: `${b.title} ${colorAdj(main.c, b.g)}${b.tail || ''}`,
      why: [b.why, lead, personalWhy(main.s, main.c, used)].filter(Boolean).join(' '),
      category: 'accessory',
      type: b.type,
      colors: [main.c, ...alts],
      query: `${b.query} ${colorAdj(main.c, b.g)}`,
      priority: 3,
      tag: b.tag,
      score: main.s.score,
      source: 'bag',
      pairs: pairsOf(main.s).slice(0, 3).map((p) => p.id),
    };
  });
}

const EVERYDAY = { Noir: 0.13, Marine: 0.06, Anthracite: 0.04, Gris: 0.04, Écru: 0.03 };

/** La couleur de tes cuirs : la ceinture d'abord, sinon les chaussures habillées. */
function leatherOf(active) {
  const belt = active.find((i) => i.type === 'Ceinture' && i.colors?.[0]);
  const shoes = active.find((i) => ['Mocassins', 'Derbies', 'Richelieu', 'Boots', 'Chelsea boots', 'Bottines'].includes(i.type) && i.colors?.[0]);
  const item = belt || shoes;
  return item ? { item, color: item.colors[0] } : null;
}
const BROWNS = ['Marron', 'Chocolat', 'Camel', 'Beige'];
/** 1 : même famille de cuir ; -1 : noir avec marron ; 0 : sans avis. */
function leatherMatch(name, ref) {
  const dark = (n) => ['Noir', 'Anthracite'].includes(n);
  if (dark(name) && dark(ref.name)) return 1;
  if (BROWNS.includes(name) && BROWNS.includes(ref.name)) return 1;
  if ((dark(name) && BROWNS.includes(ref.name)) || (BROWNS.includes(name) && dark(ref.name))) return -1;
  return 0;
}
