// Les sacoches homme proposées dans Shopping. Chacune est notée comme une idée d'achat (voir bagIdeas
// dans ideas.js) : seules les couleurs qui vont avec ton dressing apparaissent.
//
// Même format que le catalogue des idées, plus :
//   leather : sac en cuir, à accorder avec la ceinture et les chaussures,
//   tail    : la fin du titre, après la couleur,
//   use     : l'occasion pour laquelle il est fait (il monte si elle fait partie de tes journées),
//   tag     : l'usage, en deux mots.

export const BAGS = [
  { key: 'bag-nylon', type: 'Sacoche', title: 'Une sacoche en nylon', g: 'f', tag: 'Tous les jours', use: 'casual', colors: ['Noir', 'Marine', 'Kaki', 'Gris', 'Anthracite'], styles: ['Minimaliste', 'Casual', 'Streetwear', 'Sportswear'], season: 'all', why: 'Petite, plate et zippée : téléphone, clés, portefeuille, et elle ne craint pas la pluie.', query: 'sacoche bandoulière nylon' },
  { key: 'bag-leather', type: 'Sacoche', title: 'Une sacoche en cuir lisse', g: 'f', tag: 'La plus élégante', leather: true, colors: ['Noir', 'Marron', 'Chocolat', 'Camel'], styles: ['Classique', 'Minimaliste', 'Chic', 'Casual'], season: 'all', why: 'Sans gros logo, elle finit une tenue avec un manteau comme avec une surchemise, et elle se patine.', query: 'sacoche bandoulière cuir' },
  { key: 'bag-round', type: 'Sacoche', title: 'Un petit sac arrondi', g: 'm', tag: 'Petit prix', use: 'casual', colors: ['Noir', 'Écru', 'Marine', 'Gris', 'Kaki', 'Beige'], styles: ['Casual', 'Minimaliste', 'Streetwear'], season: 'all', why: 'En demi-lune, porté haut sur la poitrine ou dans le dos : léger, il se met au-dessus du manteau.', query: 'petit sac bandoulière arrondi demi-lune' },
  { key: 'bag-suede', type: 'Sacoche', title: 'Une sacoche en daim', g: 'f', tag: 'De saison', leather: true, colors: ['Chocolat', 'Marron', 'Camel', 'Beige'], styles: ['Casual', 'Vintage', 'Classique', 'Bohème'], season: 'mid', why: 'Le daim réchauffe les tenues neutres. À protéger de la pluie avec un imperméabilisant.', query: 'sacoche bandoulière daim' },
  { key: 'bag-laptop', type: 'Sacoche', title: 'Une besace', tail: ' pour l’ordinateur', g: 'f', tag: 'Bureau et cours', use: 'work', colors: ['Noir', 'Marine', 'Kaki', 'Gris'], styles: ['Minimaliste', 'Classique', 'Workwear', 'Casual'], season: 'all', why: 'Format A4 avec une poche rembourrée : à prendre si tu transportes un ordinateur ou des cours.', query: 'besace ordinateur bandoulière' },
];

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** La photo d'un modèle dans sa couleur. */
export const bagPic = (key, color) => `img/bags/${key.slice(4)}-${slug(color)}.webp`;
