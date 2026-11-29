// Dressing d'exemple (capsule de basiques) pour essayer l'application avant d'ajouter tes pièces.

import { colorByName } from './colors.js';
import { typeInfo } from './taxonomy.js';

const D = (id, name, type, colors, extra = {}) => {
  const info = typeInfo(type);
  return {
    id: 'demo-' + id,
    demo: true,
    name,
    category: info.cat,
    type,
    colors: colors.map((n) => ({ name: n, hex: colorByName(n)?.hex || '#999999' })),
    pattern: 'Uni',
    material: '',
    warmth: info.warmth,
    formality: info.formality,
    seasons: [],
    occasions: [],
    styles: [],
    fit: 'Droite',
    rating: 3,
    brand: '',
    notes: '',
    status: 'active',
    createdAt: Date.now(),
    ...extra,
  };
};

export function demoItems() {
  return [
    D('tee-white', 'T-shirt blanc', 'T-shirt', ['Blanc'], { material: 'Coton', styles: ['Minimaliste', 'Casual'], rating: 4 }),
    D('tee-black', 'T-shirt noir', 'T-shirt', ['Noir'], { material: 'Coton', styles: ['Minimaliste', 'Streetwear'] }),
    D('tee-grey', 'T-shirt gris chiné', 'T-shirt', ['Gris clair'], { material: 'Coton', styles: ['Casual'] }),
    D('oxford', 'Chemise oxford bleu ciel', 'Chemise', ['Bleu clair'], { material: 'Coton', styles: ['Classique', 'Preppy'], rating: 4, occasions: ['work', 'date'] }),
    D('linen', 'Chemise en lin écrue', 'Chemise en lin', ['Écru'], { material: 'Lin', styles: ['Casual', 'Minimaliste'], seasons: ['printemps', 'été'] }),
    D('polo', 'Polo marine', 'Polo', ['Marine'], { material: 'Coton', styles: ['Preppy', 'Classique'], seasons: ['printemps', 'été'] }),
    D('merino', 'Pull marine en mérinos', 'Pull', ['Marine'], { material: 'Laine mérinos', styles: ['Classique', 'Minimaliste'], rating: 5, seasons: ['automne', 'hiver', 'printemps'] }),
    D('turtle', 'Col roulé camel', 'Pull col roulé', ['Camel'], { material: 'Laine', warmth: 3, styles: ['Chic', 'Classique'], seasons: ['automne', 'hiver'], rating: 4 }),
    D('sweat', 'Sweat gris', 'Sweat', ['Gris'], { material: 'Coton', styles: ['Casual', 'Streetwear'], fit: 'Ample' }),
    D('hoodie', 'Hoodie kaki', 'Hoodie', ['Kaki'], { material: 'Coton', styles: ['Streetwear', 'Casual'], fit: 'Oversize' }),
    D('cardigan', 'Cardigan écru', 'Cardigan', ['Écru'], { material: 'Laine', styles: ['Classique', 'Romantique'] }),
    D('jean-raw', 'Jean brut', 'Jean', ['Denim'], { material: 'Denim', styles: ['Casual', 'Minimaliste', 'Workwear'], rating: 5 }),
    D('jean-light', 'Jean délavé', 'Jean', ['Bleu clair'], { material: 'Denim', styles: ['Casual', 'Vintage'] }),
    D('chino', 'Chino beige', 'Chino', ['Beige'], { material: 'Coton', styles: ['Classique', 'Preppy'], occasions: ['work'] }),
    D('trousers', 'Pantalon noir', 'Pantalon', ['Noir'], { material: 'Laine', styles: ['Chic', 'Minimaliste', 'Business'], occasions: ['work', 'evening'] }),
    D('shorts', 'Short beige', 'Short', ['Beige'], { material: 'Coton', styles: ['Casual'], seasons: ['été'] }),
    D('jogger', 'Jogging gris', 'Jogging', ['Gris'], { material: 'Coton', styles: ['Sportswear'], occasions: ['sport', 'home'] }),
    D('coat', 'Manteau camel', 'Manteau', ['Camel'], { material: 'Laine', styles: ['Chic', 'Classique'], seasons: ['automne', 'hiver'], rating: 5 }),
    D('trench', 'Trench beige', 'Trench', ['Beige'], { material: 'Coton', rainOk: true, styles: ['Classique', 'Chic'], seasons: ['printemps', 'automne'] }),
    D('denim-jacket', 'Veste en jean', 'Veste en jean', ['Denim'], { material: 'Denim', styles: ['Casual', 'Vintage'], seasons: ['printemps', 'été', 'automne'] }),
    D('puffer', 'Doudoune noire', 'Doudoune', ['Noir'], { material: 'Nylon', rainOk: true, styles: ['Streetwear', 'Sportswear'], seasons: ['hiver'] }),
    D('blazer', 'Blazer marine', 'Blazer', ['Marine'], { material: 'Laine', styles: ['Business', 'Chic', 'Classique'], occasions: ['work', 'meeting', 'evening'] }),
    D('sneakers', 'Sneakers blanches', 'Sneakers blanches', ['Blanc'], { material: 'Cuir', styles: ['Minimaliste', 'Casual'], rating: 5 }),
    D('boots', 'Chelsea boots marron', 'Chelsea boots', ['Marron'], { material: 'Cuir', styles: ['Classique', 'Rock'], seasons: ['automne', 'hiver', 'printemps'] }),
    D('derbies', 'Derbies noires', 'Derbies', ['Noir'], { material: 'Cuir', styles: ['Business', 'Classique'], occasions: ['work', 'meeting', 'event'] }),
    D('runners', 'Running grises', 'Running', ['Gris'], { material: 'Synthétique', styles: ['Sportswear'], occasions: ['sport'] }),
    D('scarf', 'Écharpe grise en laine', 'Écharpe', ['Gris'], { material: 'Laine', seasons: ['hiver', 'automne'] }),
    D('beanie', 'Bonnet noir', 'Bonnet', ['Noir'], { material: 'Laine', seasons: ['hiver'] }),
    D('sunglasses', 'Lunettes de soleil', 'Lunettes de soleil', ['Noir'], {}),
    D('belt', 'Ceinture en cuir marron', 'Ceinture', ['Marron'], { material: 'Cuir' }),
  ];
}
