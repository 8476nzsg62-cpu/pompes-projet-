// Morphologie : tes mensurations, celles de tes vêtements, et ce qu'elles disent
// (trop court, trop long, serré…), tes tailles probables et les coupes qui te mettent en valeur.

/* ---------------- Tes mensurations ---------------- */

/** fig : repère dessiné sur la silhouette (voir ui/morpho.js). min/max : valeurs plausibles. */
export const BODY_FIELDS = [
  { id: 'height', label: 'Taille', unit: 'cm', min: 140, max: 215, fig: 'height', how: 'Pieds nus, dos contre un mur, talons collés au mur : marque le haut de ta tête avec un livre posé à plat, puis mesure jusqu’au sol.' },
  { id: 'weight', label: 'Poids', unit: 'kg', min: 40, max: 180, fig: null, optional: true, how: 'Facultatif. Il aide seulement à deviner ta taille de vêtement quand une mesure manque.' },
  { id: 'shoulders', label: 'Carrure', unit: 'cm', min: 34, max: 62, fig: 'shoulders', how: 'De dos, d’une pointe d’épaule à l’autre (l’os au bout de l’épaule), en passant par le haut du dos. Plus simple : mesure à plat, d’une couture d’épaule à l’autre, une chemise qui tombe parfaitement aux épaules.' },
  { id: 'chest', label: 'Tour de poitrine', unit: 'cm', min: 70, max: 150, fig: 'chest', how: 'Sous les aisselles, à l’endroit le plus large du torse, bras le long du corps, sans gonfler ni rentrer le ventre. Le mètre reste bien à l’horizontale.' },
  { id: 'waist', label: 'Tour de taille', unit: 'cm', min: 55, max: 150, fig: 'waist', how: 'Là où tu portes ton jean (souvent 2 à 3 cm sous le nombril), ventre relâché, sans serrer.' },
  { id: 'hips', label: 'Tour de bassin', unit: 'cm', min: 70, max: 150, fig: 'hips', how: 'Pieds joints, autour des fesses, à l’endroit le plus large.' },
  { id: 'neck', label: 'Tour de cou', unit: 'cm', min: 30, max: 52, fig: 'neck', how: 'Autour de la base du cou, là où se ferme un col de chemise, un doigt glissé sous le mètre.' },
  { id: 'arm', label: 'Longueur de bras', unit: 'cm', min: 48, max: 80, fig: 'arm', how: 'Bras le long du corps, légèrement plié : de la pointe de l’épaule jusqu’à l’os du poignet.' },
  { id: 'torso', label: 'Longueur de buste', unit: 'cm', min: 55, max: 90, fig: 'torso', how: 'Debout, du haut de l’épaule (juste à côté du cou) jusqu’au milieu de ta braguette, en suivant le corps. C’est la longueur idéale d’un t-shirt ou d’un pull.' },
  { id: 'inseam', label: 'Entrejambe', unit: 'cm', min: 60, max: 100, fig: 'inseam', how: 'Pieds nus, dos au mur : cale un livre en haut de l’entrejambe, bien horizontal, et mesure jusqu’au sol.' },
  { id: 'thigh', label: 'Tour de cuisse', unit: 'cm', min: 38, max: 85, fig: 'thigh', how: 'En haut de la cuisse, juste sous l’entrejambe, jambe détendue.' },
  { id: 'foot', label: 'Longueur de pied', unit: 'cm', min: 21, max: 34, fig: 'foot', optional: true, how: 'Talon contre un mur, sur une feuille : marque le bout du plus long orteil et mesure. Prends le plus grand des deux pieds.' },
];
export const BODY = Object.fromEntries(BODY_FIELDS.map((f) => [f.id, f]));

/** Nombre valide dans les bornes de la mesure, sinon null. */
export function cleanMeasure(field, value) {
  const n = Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  // field : la mesure elle-même, ou son id (celui du corps d'abord)
  const f = typeof field === 'object' ? field : BODY[field] || GARMENT[field];
  if (f && (n < f.min || n > f.max)) return null;
  return Math.round(n * 10) / 10;
}

/** Valeurs estimées d'après ta taille, quand une mesure manque (proportions moyennes masculines). */
const RATIO = { torso: 0.395, arm: 0.35, inseam: 0.455 };
export function bodyValue(body = {}, key) {
  if (body[key]) return { v: body[key], est: false };
  if (RATIO[key] && body.height) return { v: Math.round(body.height * RATIO[key]), est: true };
  return null;
}

/* ---------------- Les mesures d'un vêtement ---------------- */

export const GARMENT_FIELDS = {
  top: [
    { id: 'length', label: 'Longueur', unit: 'cm', min: 40, max: 130, fig: 'length', how: 'À plat, du haut de l’épaule (à côté du col) jusqu’en bas du vêtement.' },
    { id: 'chestW', label: 'Largeur de poitrine', unit: 'cm', min: 35, max: 85, fig: 'chestW', how: 'À plat, boutonné ou zippé : d’une aisselle à l’autre, en ligne droite.' },
    { id: 'shoulders', label: 'Carrure', unit: 'cm', min: 32, max: 70, fig: 'shoulders', how: 'À plat, d’une couture d’épaule à l’autre, en passant derrière le col.' },
    { id: 'sleeve', label: 'Longueur de manche', unit: 'cm', min: 10, max: 85, fig: 'sleeve', how: 'De la couture de l’épaule jusqu’au bout de la manche (poignet compris).' },
  ],
  bottom: [
    { id: 'waistW', label: 'Largeur de taille', unit: 'cm', min: 30, max: 75, fig: 'waistW', how: 'À plat, boutonné : d’un bord à l’autre de la ceinture.' },
    { id: 'inseam', label: 'Entrejambe', unit: 'cm', min: 10, max: 100, fig: 'inseam', how: 'De la couture de l’entrejambe jusqu’en bas de la jambe, le long de la couture intérieure.' },
    { id: 'rise', label: 'Montant', unit: 'cm', min: 15, max: 40, fig: 'rise', how: 'Devant, de la couture de l’entrejambe jusqu’en haut de la ceinture.' },
    { id: 'thighW', label: 'Largeur de cuisse', unit: 'cm', min: 20, max: 50, fig: 'thighW', how: 'À plat, en travers de la jambe, 2 à 3 cm sous l’entrejambe.' },
    { id: 'opening', label: 'Bas de jambe', unit: 'cm', min: 10, max: 40, fig: 'opening', how: 'À plat, la largeur de l’ouverture en bas de la jambe.' },
  ],
};
GARMENT_FIELDS.knit = GARMENT_FIELDS.top;
GARMENT_FIELDS.outer = GARMENT_FIELDS.top;
GARMENT_FIELDS.dress = GARMENT_FIELDS.top;
const GARMENT = Object.fromEntries([...GARMENT_FIELDS.top, ...GARMENT_FIELDS.bottom].map((f) => [f.id, f]));
export const garmentFields = (item) => GARMENT_FIELDS[item?.category] || [];

/* ---------------- Verdicts : le vêtement sur toi ---------------- */

const SHORT_SLEEVE = /^(T-shirt|Polo|Débardeur|Chemisette|Gilet sans manches|Doudoune sans manches)$/;
const SHIRT = /^(Chemise|Chemise en lin|Surchemise|Chemise en jean)$/;
const SHORT_JACKET = /^(Blouson|Bomber|Veste en jean|Teddy|Veste en cuir|Harrington|Coupe-vent|Doudoune légère)$/;
const LONG_COAT = /^(Manteau|Trench|Parka|Caban|Doudoune|Imperméable)$/;

/** Longueur visée selon la pièce, en écart avec ta longueur de buste (épaule → milieu de braguette). */
function lengthTarget(item, A) {
  const t = item.type || '';
  if (item.category === 'outer') {
    if (LONG_COAT.test(t)) return null; // manteaux : on dit seulement où ils s'arrêtent
    if (t === 'Blazer' || t === 'Veste de costume') return { lo: 5, hi: 14, word: 'couvre juste les fesses' };
    if (t === 'Surchemise') return { lo: -1, hi: 7, word: 'couvre la ceinture' };
    if (SHORT_JACKET.test(t)) return { lo: -9, hi: 0, word: 's’arrête à la taille' };
    return { lo: -2, hi: 8, word: 'couvre la ceinture' };
  }
  if (SHIRT.test(t)) return A.tuck === 'often' ? { lo: 3, hi: 14, word: 'reste rentrée' } : { lo: -2, hi: 5, word: 'tombe à mi-braguette' };
  return { lo: -3, hi: 3, word: 'tombe à mi-braguette' };
}

const ROUND = (n) => (Math.abs(n) < 0.5 ? 0 : Math.round(n));
const cm = (n) => `${ROUND(Math.abs(n))} cm`;

/**
 * Ce que les mesures d'un vêtement disent sur toi : liste de { key, label, text, tone }
 * (tone : good, warn, bad, info). est : la mesure du corps a été estimée d'après ta taille.
 */
export function garmentFit(item, body = {}, answers = {}) {
  const m = item?.measures || {};
  const out = [];
  if (!m || !Object.keys(m).length) return out;
  const loose = /ample|oversize/i.test(item.fit || '');
  if (['top', 'knit', 'outer', 'dress'].includes(item.category)) {
    // Longueur
    const torso = bodyValue(body, 'torso');
    if (m.length && torso) {
      const d = m.length - torso.v;
      const tg = lengthTarget(item, answers);
      if (!tg) {
        const where = d < 12 ? 'aux hanches' : d < 28 ? 'à mi-cuisse' : d < 42 ? 'au-dessus du genou' : 'au genou ou plus bas';
        out.push({ key: 'length', label: 'Longueur', text: `S’arrête ${where}.`, tone: 'info', est: torso.est });
      } else {
        const lo = tg.lo, hi = tg.hi + (loose ? 3 : 0);
        let text, tone;
        if (d < lo - 3) [text, tone] = [`Trop court de ${cm(lo - d)} : il découvre la ceinture quand tu lèves les bras.`, 'bad'];
        else if (d < lo) [text, tone] = [`Un peu court (${cm(lo - d)}).`, 'warn'];
        else if (d <= hi) [text, tone] = [`Bonne longueur : il ${tg.word}.`, 'good'];
        else if (d <= hi + 4) [text, tone] = [`Un peu long (${cm(d - hi)}).`, 'warn'];
        else [text, tone] = [`Trop long de ${cm(d - hi)} : il raccourcit tes jambes.`, 'bad'];
        out.push({ key: 'length', label: 'Longueur', text, tone, est: torso.est });
      }
    }
    // Manches (sauf manches courtes)
    const arm = bodyValue(body, 'arm');
    const shortSleeves = SHORT_SLEEVE.test(item.type || '') || item.isoSpec?.sleeves === 'short' || (m.sleeve && m.sleeve < 35);
    if (m.sleeve && arm && !shortSleeves) {
      // une épaule tombante allonge la manche d'autant : on compare du milieu du dos au poignet
      const drop = m.shoulders && body.shoulders ? (m.shoulders - body.shoulders) / 2 : 0;
      const d = m.sleeve + drop - arm.v;
      const tg = item.category === 'outer' ? (LONG_COAT.test(item.type || '') ? [1, 6] : [0, 4]) : SHIRT.test(item.type || '') ? [0, 4] : [-1, 4];
      let text, tone;
      if (d < tg[0] - 3) [text, tone] = [`Manches trop courtes de ${cm(tg[0] - d)} : elles remontent sur l’avant-bras.`, 'bad'];
      else if (d < tg[0]) [text, tone] = [`Manches un peu courtes (${cm(tg[0] - d)}).`, 'warn'];
      else if (d <= tg[1]) [text, tone] = ['Manches à la bonne longueur : elles s’arrêtent au poignet.', 'good'];
      else if (d <= tg[1] + 4) [text, tone] = [`Manches un peu longues (${cm(d - tg[1])}) : elles plissent au poignet.`, 'warn'];
      else [text, tone] = [`Manches trop longues de ${cm(d - tg[1])} : elles couvrent la main.`, 'bad'];
      out.push({ key: 'sleeve', label: 'Manches', text, tone, est: arm.est });
    }
    // Épaules
    if (m.shoulders && body.shoulders) {
      const d = m.shoulders - body.shoulders;
      let text, tone;
      if (d < -1.5) [text, tone] = [`Épaules trop étroites de ${cm(-d)} : ça tire dans le dos.`, 'bad'];
      else if (d <= 2.5) [text, tone] = ['Épaules à ta carrure.', 'good'];
      else if (d <= 6) [text, tone] = loose ? ['Épaules tombantes, normal pour une coupe ample.', 'good'] : [`Épaules un peu larges (${cm(d)}) : la couture tombe sur le bras.`, 'warn'];
      else [text, tone] = loose ? ['Épaules très tombantes : effet oversize marqué.', 'info'] : [`Épaules trop larges de ${cm(d)}.`, 'bad'];
      out.push({ key: 'shoulders', label: 'Épaules', text, tone });
    }
    // Poitrine : l'aisance (tour du vêtement moins ton tour de poitrine)
    if (m.chestW && body.chest) {
      const ease = m.chestW * 2 - body.chest;
      const outer = item.category === 'outer';
      const shirt = SHIRT.test(item.type || '');
      const [tight, fitted, straight, wide] = outer ? [10, 18, 28, 40] : shirt ? [6, 12, 20, 30] : [2, 8, 16, 26];
      const want = answers.fitTop;
      let text, tone;
      if (ease < tight) [text, tone] = [outer ? 'Serré : pas de place pour un pull dessous.' : shirt ? 'Serré : les boutons tirent sur la poitrine.' : 'Très près du corps, presque moulant.', outer || shirt ? 'bad' : 'warn'];
      else if (ease < fitted) [text, tone] = ['Coupe ajustée au torse.', want === 'loose' ? 'info' : 'good'];
      else if (ease < straight) [text, tone] = [outer ? 'Coupe droite : de la place pour un pull.' : 'Coupe droite, confortable.', 'good'];
      else if (ease < wide) [text, tone] = ['Coupe ample.', want === 'fitted' ? 'warn' : 'good'];
      else [text, tone] = ['Très ample, effet oversize.', want === 'loose' ? 'good' : 'info'];
      out.push({ key: 'chest', label: 'Poitrine', text, tone });
    }
  }
  if (item.category === 'bottom') {
    const shorts = /short|bermuda/i.test(item.type || '');
    const inseam = bodyValue(body, 'inseam');
    const shape = m.opening ? (m.opening < 16.5 ? 'slim' : m.opening <= 20 ? 'straight' : 'wide') : /ajust|slim/i.test(item.fit || '') ? 'slim' : /ample|large|oversize/i.test(`${item.fit} ${item.type}`) ? 'wide' : 'straight';
    if (m.inseam && inseam && !shorts) {
      const d = m.inseam - inseam.v;
      const [lo, hi] = shape === 'slim' ? [-4, 0] : shape === 'wide' ? [0, 4] : [-2, 2];
      const cuff = answers.cuff === 'yes';
      let text, tone;
      if (d < lo - 5) [text, tone] = [`Court de ${cm(lo - d)} : chevilles bien visibles, effet « cropped ».`, 'warn'];
      else if (d < lo) [text, tone] = [`Un peu court (${cm(lo - d)}) : sans cassure, les chevilles se voient en marchant.`, shape === 'slim' ? 'good' : 'warn'];
      else if (d <= hi) [text, tone] = [shape === 'slim' ? 'Bonne longueur : il effleure la chaussure, sans cassure.' : 'Bonne longueur : une légère cassure sur la chaussure.', 'good'];
      else if (d <= hi + 5) [text, tone] = cuff ? [`Un peu long (${cm(d - hi)}) : parfait avec un petit revers.`, 'good'] : [`Un peu long (${cm(d - hi)}) : il plisse sur la chaussure.`, 'warn'];
      else [text, tone] = [`Trop long de ${cm(d - hi)} : un ourlet ou un double revers.`, 'bad'];
      out.push({ key: 'inseam', label: 'Longueur', text, tone, est: inseam.est });
    }
    if (m.waistW && body.waist) {
      const d = m.waistW * 2 - body.waist;
      let text, tone;
      if (d < -3) [text, tone] = [`Trop serré à la taille (${cm(-d)}).`, 'bad'];
      else if (d <= 3) [text, tone] = ['Taille ajustée.', 'good'];
      else if (d <= 6) [text, tone] = [`Un peu grand à la taille (${cm(d)}) : ceinture conseillée.`, 'warn'];
      else [text, tone] = [`Trop grand à la taille de ${cm(d)}.`, 'bad'];
      out.push({ key: 'waist', label: 'Taille', text, tone });
    }
    if (m.thighW && body.thigh) {
      const ease = m.thighW * 2 - body.thigh;
      const [text, tone] = ease < 2 ? ['Serré aux cuisses.', 'warn'] : ease < 8 ? ['Ajusté aux cuisses.', 'good'] : ease < 16 ? ['Droit aux cuisses, confortable.', 'good'] : ['Large aux cuisses.', 'info'];
      out.push({ key: 'thigh', label: 'Cuisses', text, tone });
    }
    if (m.rise) {
      const r = m.rise * (body.height ? 178 / body.height : 1);
      out.push({ key: 'rise', label: 'Montant', text: r < 24 ? 'Taille basse.' : r <= 28.5 ? 'Taille moyenne.' : 'Taille haute.', tone: 'info' });
    }
    if (m.opening && !shorts) {
      out.push({ key: 'opening', label: 'Coupe', text: shape === 'slim' ? 'Jambe fuselée (slim).' : shape === 'straight' ? 'Jambe droite.' : m.opening > 23 ? 'Jambe très large.' : 'Jambe large.', tone: 'info' });
    }
  }
  return out;
}

/** Centimètres de trop à l'entrejambe par rapport à la bonne longueur pour sa coupe (null si inconnu). */
export function inseamExcess(item, body = {}) {
  const m = item?.measures || {};
  const inseam = bodyValue(body, 'inseam');
  if (item?.category !== 'bottom' || !m.inseam || !inseam || /short|bermuda/i.test(item.type || '')) return null;
  const shape = m.opening ? (m.opening < 16.5 ? 'slim' : m.opening <= 20 ? 'straight' : 'wide') : /ajust|slim/i.test(item.fit || '') ? 'slim' : /ample|large|oversize/i.test(`${item.fit} ${item.type}`) ? 'wide' : 'straight';
  const hi = shape === 'slim' ? 0 : shape === 'wide' ? 4 : 2;
  return m.inseam - inseam.v - hi;
}

/** Pénalité légère pour le moteur : un vêtement trop court, trop long ou trop serré sort moins. */
export function fitPenalty(item, body, answers) {
  if (!item?.measures || !body || !Object.keys(body).length) return 0;
  const v = garmentFit(item, body, answers);
  const p = v.reduce((s, x) => s + (x.tone === 'bad' ? 0.12 : x.tone === 'warn' ? 0.04 : 0), 0);
  return Math.min(0.28, p);
}

/* ---------------- Ta silhouette, tes tailles ---------------- */

const LETTER = [['XS', 88], ['S', 94], ['M', 101], ['L', 108], ['XL', 116], ['XXL', 124], ['3XL', 999]];

/** Tailles probables (elles varient selon les marques : à vérifier sur leur guide). */
export function sizesFor(body = {}) {
  const out = {};
  let chest = body.chest;
  if (!chest && body.height && body.weight) {
    // repli : poitrine estimée d'après la taille et le poids (indice de masse corporelle)
    const bmi = body.weight / Math.pow(body.height / 100, 2);
    chest = 52 + bmi * 1.9 + (body.height - 175) * 0.12;
    out.topEstimated = true;
  }
  if (chest) {
    const i = LETTER.findIndex(([, max]) => chest < max);
    out.top = LETTER[i][0];
    const next = LETTER[i + 1]?.[0];
    // entre deux tailles, ou buste long : la taille au-dessus peut mieux aller (longueur)
    const longTorso = body.height && ((body.torso && body.torso / body.height >= 0.405) || (body.inseam && body.inseam / body.height <= 0.44));
    if (next && LETTER[i][1] - chest <= 1.5) [out.topAlt, out.topWhy] = [next, 'Tu es entre deux tailles.'];
    else if (next && longTorso && i <= 1) [out.topAlt, out.topWhy] = [next, `Ton buste est long : en ${out.top}, vérifie que le haut couvre bien la ceinture, sinon prends du ${next}.`];
  }
  if (body.waist) out.w = Math.round(body.waist / 2.54);
  const ins = body.inseam;
  // longueurs vendues : L28, L30, L32, L34, L36 (la plus proche)
  if (ins) out.l = Math.max(28, Math.min(36, Math.round(ins / 2.54 / 2) * 2));
  // col de chemise : tour de cou + 1 cm, 36 étant la plus petite taille courante
  if (body.neck) out.collar = Math.max(36, Math.round(body.neck + 1));
  if (body.foot) out.shoes = Math.round(((body.foot + 1.5) * 1.5) * 2) / 2;
  return out;
}

/** « M · jean W32 L32 · col 40 » */
export function sizesLabel(sizes) {
  if (!sizes) return '';
  return [sizes.top ? sizes.top + (sizes.topAlt ? ' ou ' + sizes.topAlt : '') : '', sizes.w ? `jean W${sizes.w}${sizes.l ? ' L' + sizes.l : ''}` : '', sizes.collar ? `col ${sizes.collar}` : '', sizes.shoes ? `pointure ${String(sizes.shoes).replace('.', ',')}` : ''].filter(Boolean).join(' · ');
}

const SHAPES = {
  V: { name: 'En V', sub: 'Épaules et torse plus larges que la taille', tips: ['Les hauts près du corps et les t-shirts épais mettent ton torse en valeur.', 'Équilibre avec des pantalons droits plutôt que très slims.', 'Évite les épaulettes marquées : tu n’en as pas besoin.'] },
  H: { name: 'Rectangle', sub: 'Épaules, taille et bassin alignés', tips: ['Presque toutes les coupes te vont.', 'Crée de la structure : vestes aux épaules nettes, surchemises, superpositions.', 'Une ceinture ou un haut rentré dessine la taille.'] },
  O: { name: 'Ronde', sub: 'Taille plus large que la poitrine', tips: ['Des coupes droites qui tombent sans coller : chemises, surchemises, mailles épaisses.', 'Plus foncé en haut, cols ouverts ou en V : ça allonge.', 'Évite les hauts moulants et les pantalons slims.'] },
  A: { name: 'En A', sub: 'Bassin plus large que les épaules', tips: ['Élargis le haut : vestes structurées, épaules nettes, couches en haut.', 'Pantalons droits et foncés.', 'Les rayures horizontales en haut équilibrent.'] },
};

/** Ta silhouette et ce qui te met en valeur. null tant qu'il manque l'essentiel. */
export function silhouette(body = {}) {
  if (!body.height && !body.chest) return null;
  const out = { tips: [], tags: [] };
  const bmi = body.weight && body.height ? body.weight / Math.pow(body.height / 100, 2) : null;
  // silhouette fine : peu de poids pour la taille, ou un torse étroit
  out.slim = (bmi != null && bmi < 19.5) || (!!body.chest && body.chest < 88 && (body.height || 175) >= 170);
  if (body.chest && body.waist) {
    const drop = body.chest - body.waist;
    // en V : un vrai torse large, pas seulement une taille très fine
    const broad = body.chest >= 92 || (body.shoulders >= 47 && !out.slim);
    const key = body.hips && body.hips - body.chest > 4 ? 'A' : drop >= 14 && broad ? 'V' : drop < 1 ? 'O' : 'H';
    out.shape = { key, ...SHAPES[key] };
    // silhouette fine : ses conseils de structure sont repris plus bas, sans doublon
    out.tips.push(...(out.slim && key === 'H' ? SHAPES.H.tips.slice(0, 1) : SHAPES[key].tips));
  }
  if (out.slim) {
    out.tags.push('Silhouette fine');
    out.tips.push(
      'Donne du volume : superpositions (surchemise ouverte, chemise sur t-shirt) et matières épaisses (maille côtelée, molleton, flanelle, velours).',
      'Ajusté sans être moulant : trop ample, tu flottes dedans ; trop serré, tu parais encore plus fin.',
      'Des épaules nettes (couture d’épaule au bon endroit, vestes un peu structurées) et du clair en haut élargissent la carrure.',
    );
  }
  if (body.height) {
    out.height = body.height < 170 ? 'petit' : body.height > 184 ? 'grand' : 'moyen';
    if (out.height === 'petit') {
      out.tags.push('Petit gabarit');
      out.tips.push('Allonge : pantalon et chaussures de la même couleur, hauts qui couvrent juste la ceinture, vestes courtes plutôt que manteaux très longs.');
    } else if (out.height === 'grand') {
      out.tags.push('Grand gabarit');
      out.tips.push('Les manteaux longs et les superpositions te vont bien ; surveille les manches et les hauts trop courts : les gammes « Tall » sont faites pour toi.');
    }
  }
  if (body.height && body.inseam) {
    const r = body.inseam / body.height;
    out.legs = r >= 0.475 ? 'longues' : r <= 0.44 ? 'courtes' : 'équilibrées';
    if (out.legs === 'courtes') {
      out.tags.push('Buste long');
      out.tips.push('Taille moyenne à haute, hauts rentrés ou qui s’arrêtent à mi-braguette, pas de grand revers : tes jambes paraîtront plus longues.');
    } else if (out.legs === 'longues') {
      out.tags.push('Jambes longues');
      out.tips.push('Hauts un peu plus longs, taille basse ou moyenne ; les revers et les ceintures contrastées te vont bien.');
    }
  }
  return out;
}

/**
 * Ajustement d'une idée d'achat à ta silhouette : { bonus, why }.
 * kind : la sorte de pièce du catalogue (ideas.js).
 */
export function morphoBonus(kind, body = {}) {
  const sil = silhouette(body);
  if (!sil) return { bonus: 0, why: '' };
  const k = String(kind || '');
  let bonus = 0;
  const why = [];
  const shape = sil.shape?.key;
  if (shape === 'V' && ['tee', 'knitpolo', 'longsleeve', 'chino', 'rawjean'].includes(k)) { bonus += 0.06; why.push('met en valeur ton torse'); }
  if (shape === 'V' && k === 'blazer') bonus -= 0.03;
  if (shape === 'O' && ['overshirt', 'chore', 'oxford', 'chunky', 'cardigan', 'peacoat', 'woolcoat'].includes(k)) { bonus += 0.07; why.push('tombe droit sans coller'); }
  if (shape === 'O' && ['turtle', 'merino'].includes(k)) bonus -= 0.06;
  if (shape === 'A' && ['blazer', 'chore', 'overshirt', 'denimjacket', 'bomber'].includes(k)) { bonus += 0.06; why.push('élargit le haut de ta silhouette'); }
  if (shape === 'H' && ['overshirt', 'blazer', 'chore', 'cardigan'].includes(k)) { bonus += 0.04; why.push('structure ta silhouette'); }
  if (sil.slim && ['overshirt', 'chore', 'chunky', 'cardigan', 'denimjacket', 'bomber'].includes(k)) { bonus += 0.06; why.push('donne du volume à ta silhouette fine'); }
  if (sil.height === 'petit' && ['bomber', 'denimjacket', 'chore', 'gilet'].includes(k)) { bonus += 0.06; why.push('une veste courte qui allonge'); }
  if (sil.height === 'petit' && ['woolcoat', 'trench', 'wide', 'pleated'].includes(k)) bonus -= 0.06;
  if (sil.height === 'grand' && ['woolcoat', 'trench', 'wide', 'pleated', 'peacoat'].includes(k)) { bonus += 0.05; why.push('ta taille la porte bien'); }
  if (sil.legs === 'courtes' && ['pleated', 'chino', 'rawjean'].includes(k)) { bonus += 0.04; why.push('taille plus haute : jambes plus longues'); }
  if (sil.legs === 'courtes' && ['cargo'].includes(k)) bonus -= 0.04;
  return { bonus, why: why[0] || '' };
}
