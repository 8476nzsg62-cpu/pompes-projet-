// Comment porter la tenue : col, chemise rentrée ou non, manches, revers, ceinture, chaussettes.
// Des règles de mode classiques, appliquées aux pièces réellement choisies.
import { typeInfo } from './taxonomy.js';
import { dragsOnFloor, hemLong } from './hem.js';
import { highWaist, shortUpper } from './precepts.js';

const shape = (it) => (it ? typeInfo(it.type, it.category).shape : null);
const form = (it) => (it ? it.formality ?? typeInfo(it.type, it.category).formality ?? 2 : 0);
const txt = (it) => `${it?.type || ''} ${it?.name || ''}`;
const colorOf = (it) => it?.colors?.[0]?.name || '';

const isZip = (it) => /demi[- ]?zip|half[- ]?zip|quart(er)?[- ]?zip|1\/4 ?zip|camionneur|zipp/i.test(txt(it));
const isVNeck = (it) => /col v\b|v-neck/i.test(txt(it));
const isPleated = (it) => /pliss|pince|pleat/i.test(txt(it));
const isWide = (it) => shape(it) === 'widepants' || /large|wide|baggy|ample/i.test(txt(it)) || /ample|oversize/i.test(it?.fit || '');
const isCollared = (it) => ['shirt', 'polo', 'blouse'].includes(shape(it));
const isTee = (it) => ['tshirt', 'longsleeve', 'tank'].includes(shape(it));
const isSneaker = (it) => ['sneaker', 'runner'].includes(shape(it));
const isLeather = (it) => ['derby', 'loafer', 'boot'].includes(shape(it));
/** Bas « habillé » : on y rentre la chemise. */
const dressyBottom = (b) => !!b && (form(b) >= 3 || isPleated(b)) && !['jeans', 'cargo', 'joggers', 'shorts'].includes(shape(b));

const PRIO = { drag: -1, collar: 0, hem: 1, waist: 2, thirds: 2.5, outer: 3, hood: 3, buttons: 4, sleeves: 4, cuffs: 5, cuff: 5, belt: 6, scarf: 7, socks: 8 };

/**
 * Conseils de port, du plus utile au moins utile.
 * o : tenue (o.slots, o.accessories) ; P : plan météo (facultatif).
 * Renvoie [{ icon, text, key }] (au plus `max`).
 */
export function wearTips(o, P = {}, max = 4, prefs = {}) {
  const s = o?.slots || {};
  const { top, knit, bottom, outer, shoes } = s;
  const acc = o?.accessories || [];
  const out = [];
  const add = (key, icon, text) => out.push({ key, icon, text });
  const t = P?.known ? P.t : null;
  const ks = shape(knit);
  const knitIsOuter = knit?.category === 'outer';

  // 1. Le col, quand une chemise ou un polo passe sous un pull
  if (knit && !knitIsOuter && isCollared(top)) {
    const what = shape(top) === 'polo' ? 'du polo' : 'de la chemise';
    if (isZip(knit)) add('collar', 'tshirt', `Ouvre le zip à mi-hauteur et sors le col ${what} dans l'ouverture, pointes à plat.`);
    else if (isVNeck(knit)) add('collar', 'tshirt', `Col ${what} à l'intérieur du col V, bien à plat : seules les pointes se voient.`);
    else if (ks === 'cardigan') add('collar', 'tshirt', `Col ${what} sorti par-dessus le cardigan ; boutonne tout sauf le dernier bouton.`);
    else if (ks === 'vest') add('collar', 'tshirt', `Col ${what} sorti, gilet boutonné : la chemise se voit aux bras et au col.`);
    else if (ks === 'turtleneck') add('collar', 'tshirt', `Col roulé et col ${what} ne vont pas ensemble : garde un t-shirt dessous.`);
    else add('collar', 'tshirt', `Sors complètement le col ${what} par-dessus le col du pull, pointes à plat sur le tricot.`);
  } else if (knit && !knitIsOuter && isTee(top) && ['sweater', 'hoodie'].includes(ks) && !isZip(knit)) {
    const light = /blanc|écru|ivoire/i.test(colorOf(top));
    add('collar', 'tshirt', light ? 'Un liseré de t-shirt blanc de quelques millimètres au col, c’est voulu : ça éclaire le visage.' : 'Le t-shirt ne doit pas dépasser du col : rentre-le bien sous le pull.');
  } else if (knit && isZip(knit) && isTee(top)) {
    add('collar', 'tshirt', 'Zip fermé jusqu’en haut ou ouvert de 5 cm : le t-shirt ne doit presque pas se voir.');
  }

  // 2. Le bas : rentré, qui dépasse, ou sorti
  if (knit && !knitIsOuter && top) {
    if (isCollared(top) && shape(top) !== 'polo') {
      if (dressyBottom(bottom)) add('hem', 'layers', 'Chemise rentrée dans le pantalon : le pull tombe net sur la ceinture, sans plis qui dépassent.');
      else add('hem', 'layers', 'La chemise peut dépasser de 1 à 2 cm sous le pull, pas plus. Si elle dépasse davantage, rentre-la.');
      if (ks !== 'vest') add('cuffs', 'tshirt', 'Laisse dépasser les poignets de la chemise d’1 cm au bout des manches du pull.');
    } else if (isTee(top) || shape(top) === 'polo') {
      add('hem', 'layers', `Rentre le ${shape(top) === 'polo' ? 'polo' : 't-shirt'} : il ne doit pas dépasser sous le pull.`);
    }
  } else if (top && !knit) {
    const sh = shape(top);
    if (sh === 'shirt') {
      if (dressyBottom(bottom)) add('hem', 'layers', 'Chemise rentrée dans le pantalon, avec une ceinture.');
      else if (isWide(bottom)) add('hem', 'layers', 'Rentre la chemise, au moins devant : avec un bas large, ça marque la taille.');
      else add('hem', 'layers', 'Chemise sortie si elle s’arrête à mi-braguette, sinon rentrée juste devant.');
      if (t != null && t >= 19) add('sleeves', 'sun', 'Manches retroussées en deux larges revers, juste sous le coude.');
      add('buttons', 'tshirt', form(bottom) >= 4 ? 'Seul le bouton du col reste ouvert.' : 'Ouvre les deux premiers boutons, pas plus.');
    } else if (sh === 'polo') {
      add('buttons', 'tshirt', 'Polo : un bouton ouvert sur deux, jamais tout fermé sans cravate. Col bien à plat, jamais relevé.');
      if (dressyBottom(bottom)) add('hem', 'layers', 'Rentre le polo dans un pantalon habillé ; sur un jean, laisse-le sorti.');
    } else if (isTee(top) && (isPleated(bottom) || dressyBottom(bottom) && isWide(bottom))) {
      add('hem', 'layers', 'Rentre le t-shirt dans le pantalon : avec un bas large à pinces, ça équilibre la silhouette.');
    }
  }

  // 3. La veste
  if (outer) {
    const os = shape(outer);
    if (knitIsOuter) add('outer', 'layers', `${knit.name} sous le manteau : col du manteau par-dessus, la surchemise ouverte en dessous.`);
    if (os === 'overshirt') add('outer', 'layers', 'Surchemise portée ouverte, comme une veste, sur ce qu’il y a dessous.');
    else if (os === 'blazer') add('outer', 'layers', 'Veste : ferme le bouton du haut debout, ouvre-le assis. Jamais le bouton du bas.');
    else if (['jacket', 'bomber'].includes(os) && (knit || top)) add('outer', 'layers', t != null && t <= 5 ? 'Ferme la veste dehors ; à l’intérieur, ouvre-la pour montrer ce qu’il y a dessous.' : 'Veste ouverte, zip baissé : on doit voir ce qu’il y a dessous.');
    else if (['coat', 'parka', 'puffer'].includes(os) && t != null && t <= 8) add('outer', 'layers', 'Manteau fermé dehors, col relevé s’il y a du vent.');
    if (ks === 'hoodie') add('hood', 'layers', 'Capuche du sweat sortie par-dessus le col de la veste.');
  }

  // 4. Le pantalon
  if (bottom) {
    const bs = shape(bottom);
    if (isPleated(bottom) || bs === 'widepants' || (form(bottom) >= 4 && bs === 'pants')) {
      add('waist', 'ruler', isPleated(bottom) || bs === 'widepants'
        ? 'Pantalon porté à la taille, au niveau du nombril, avec la ceinture : un tiers en haut, deux tiers en bas, la jambe paraît plus longue.'
        : 'Pantalon porté à la taille avec une ceinture, pas sur les hanches.');
    }
    // un pull qui descend sur les hanches coupe la silhouette en deux moitiés égales
    if (knit && !knitIsOuter && highWaist(bottom) && !shortUpper(knit) && (!outer || shortUpper(outer))) add('thirds', 'ruler', `${/sweat|hoodie/i.test(txt(knit)) ? 'Le sweat' : 'Le pull'} s’arrête à la ceinture, pas sur les hanches : s’il descend plus bas, replie le bord vers l’intérieur.`);
    const what = bs === 'jeans' ? 'le jean' : 'le pantalon';
    if (dragsOnFloor(bottom, shoes, prefs)) add('drag', 'ruler', `Avec ces chaussures basses, ${what} traîne par terre : fais un revers de 3 à 4 cm, ou prends une paire plus haute.`);
    // (les mesures du vêtement n'entrent pas dans les conseils de la tenue : seulement ce que tu as dit)
    else if (hemLong(bottom, prefs, { measures: false }) && isSneaker(shoes)) add('cuff', 'ruler', `${what[0].toUpperCase() + what.slice(1)} est un peu long : laisse-le casser sur la basket, ou fais un petit revers.`);
    else if (bs === 'jeans' && isSneaker(shoes) && !isWide(bottom)) add('cuff', 'ruler', 'Si le jean plisse sur la chaussure, fais un petit revers d’1 à 2 cm.');
    if (bs === 'jeans' && shape(shoes) === 'boot') add('cuff', 'ruler', 'Pas de revers avec des boots : le jean tombe juste sur la tige.');
  }

  // 5. Ceinture et chaussettes
  if (isLeather(shoes)) {
    const belt = acc.find((a) => shape(a) === 'belt');
    const c = colorOf(shoes).toLowerCase();
    add('belt', 'sparkles', `${belt ? 'Ceinture' : 'Une ceinture'} en cuir ${c || 'de la même couleur que les chaussures'}, assortie aux chaussures ; chaussettes foncées, de la couleur du pantalon.`);
  } else if (isSneaker(shoes)) {
    const light = /blanc|gris|écru|beige|crème/i.test(colorOf(shoes));
    add('socks', 'sparkles', bottom && shape(bottom) === 'shorts' ? 'Chaussettes invisibles avec un short.' : light ? 'Chaussettes blanches, ou de la couleur du pantalon : jamais noires avec des baskets claires.' : 'Chaussettes de la couleur du pantalon ou des baskets.');
  }
  const scarf = acc.find((a) => shape(a) === 'scarf');
  if (scarf) add('scarf', 'sparkles', 'Écharpe pliée en deux, passée dans sa propre boucle autour du cou.');

  return out.sort((a, b) => (PRIO[a.key] ?? 9) - (PRIO[b.key] ?? 9)).slice(0, max);
}
