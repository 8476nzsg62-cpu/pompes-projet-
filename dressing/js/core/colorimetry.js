// Colorimétrie : les 12 saisons, leurs couleurs (prises dans le nuancier de l'app), un test par
// questions pour trouver la tienne, et l'effet sur les tenues (les couleurs portées près du visage).

const opt = (value, label, sub = '') => ({ value, label, sub });

/*
 * Chaque saison se situe sur trois axes : t (sous-ton : -1 froid, +1 chaud), v (valeur :
 * -1 clair, +1 profond), c (intensité : -1 doux, +1 vif). best : couleurs qui t'illuminent ;
 * neutrals : tes bases ; avoid : couleurs qui ternissent le teint quand elles sont près du visage.
 */
export const SEASONS = [
  {
    id: 'hiver-froid', name: 'Hiver froid', family: 'Hiver', t: -1, v: 0.35, c: 0.4,
    desc: 'Sous-ton froid et contraste marqué : les couleurs franches et froides te vont, le noir et le blanc pur aussi.',
    best: ['Bleu roi', 'Bordeaux', 'Vert sapin', 'Fuchsia', 'Violet', 'Rouge', 'Bleu'],
    neutrals: ['Noir', 'Blanc', 'Marine', 'Anthracite', 'Gris', 'Gris clair'],
    avoid: ['Orange', 'Moutarde', 'Rouille', 'Camel', 'Beige', 'Kaki', 'Olive', 'Écru'],
    white: 'Blanc pur', dark: 'Noir', metal: 'Argent',
  },
  {
    id: 'hiver-profond', name: 'Hiver profond', family: 'Hiver', t: -0.4, v: 1, c: 0.35,
    desc: 'Cheveux et yeux foncés, teint plutôt froid : les couleurs sombres et intenses te donnent de l’allure.',
    best: ['Bordeaux', 'Vert sapin', 'Rouge', 'Bleu roi', 'Violet', 'Turquoise'],
    neutrals: ['Noir', 'Anthracite', 'Marine', 'Blanc', 'Chocolat'],
    avoid: ['Beige', 'Rose poudré', 'Lavande', 'Sauge', 'Gris clair', 'Bleu clair', 'Jaune', 'Orange'],
    white: 'Blanc pur', dark: 'Noir', metal: 'Argent',
  },
  {
    id: 'hiver-vif', name: 'Hiver vif', family: 'Hiver', t: -0.35, v: 0.2, c: 1,
    desc: 'Fort contraste et regard lumineux : les couleurs vives et nettes te réussissent, les tons ternes t’éteignent.',
    best: ['Bleu roi', 'Bleu', 'Turquoise', 'Fuchsia', 'Rouge', 'Vert', 'Violet'],
    neutrals: ['Noir', 'Blanc', 'Marine', 'Anthracite', 'Gris'],
    avoid: ['Beige', 'Camel', 'Kaki', 'Olive', 'Moutarde', 'Rouille', 'Sauge', 'Rose poudré', 'Marron'],
    white: 'Blanc pur', dark: 'Noir', metal: 'Argent',
  },
  {
    id: 'ete-froid', name: 'Été froid', family: 'Été', t: -1, v: -0.15, c: -0.3,
    desc: 'Sous-ton froid et contraste moyen : les bleus, gris et roses froids t’éclairent, le noir te durcit un peu.',
    best: ['Bleu', 'Denim', 'Bleu clair', 'Lavande', 'Rose', 'Bordeaux', 'Violet', 'Turquoise'],
    neutrals: ['Marine', 'Gris', 'Gris clair', 'Anthracite', 'Blanc'],
    avoid: ['Orange', 'Moutarde', 'Rouille', 'Camel', 'Jaune', 'Kaki', 'Noir', 'Doré'],
    white: 'Blanc doux', dark: 'Marine', metal: 'Argent',
  },
  {
    id: 'ete-clair', name: 'Été clair', family: 'Été', t: -0.4, v: -1, c: -0.2,
    desc: 'Teint clair, cheveux clairs, contraste doux : les tons clairs et frais te vont, les couleurs très foncées t’écrasent.',
    best: ['Bleu clair', 'Lavande', 'Rose poudré', 'Rose', 'Sauge', 'Turquoise', 'Denim'],
    neutrals: ['Gris clair', 'Gris', 'Blanc', 'Marine', 'Beige'],
    avoid: ['Noir', 'Chocolat', 'Bordeaux', 'Vert sapin', 'Orange', 'Rouille', 'Moutarde', 'Anthracite'],
    white: 'Blanc doux', dark: 'Marine', metal: 'Argent',
  },
  {
    id: 'ete-doux', name: 'Été doux', family: 'Été', t: -0.25, v: 0, c: -1,
    desc: 'Couleurs naturelles mêlées, contraste faible : les tons grisés et poudrés te subliment, les couleurs vives te volent la vedette.',
    best: ['Sauge', 'Rose poudré', 'Denim', 'Lavande', 'Bleu clair', 'Bordeaux', 'Kaki'],
    neutrals: ['Gris', 'Anthracite', 'Marine', 'Gris clair', 'Beige'],
    avoid: ['Noir', 'Blanc', 'Orange', 'Fuchsia', 'Jaune', 'Bleu roi', 'Turquoise', 'Rouge'],
    white: 'Blanc cassé', dark: 'Anthracite', metal: 'Argent mat',
  },
  {
    id: 'printemps-clair', name: 'Printemps clair', family: 'Printemps', t: 0.4, v: -1, c: 0.15,
    desc: 'Teint clair et lumineux, sous-ton doré : les couleurs claires et chaudes te donnent bonne mine.',
    best: ['Bleu clair', 'Turquoise', 'Rose', 'Jaune', 'Sauge', 'Vert', 'Camel'],
    neutrals: ['Écru', 'Beige', 'Gris clair', 'Denim', 'Marine'],
    avoid: ['Noir', 'Anthracite', 'Chocolat', 'Bordeaux', 'Vert sapin', 'Violet', 'Fuchsia'],
    white: 'Écru', dark: 'Marine', metal: 'Or',
  },
  {
    id: 'printemps-chaud', name: 'Printemps chaud', family: 'Printemps', t: 1, v: -0.3, c: 0.4,
    desc: 'Sous-ton nettement doré : les couleurs chaudes et claires (corail, turquoise, camel) te vont, les gris froids te ternissent.',
    best: ['Turquoise', 'Vert', 'Orange', 'Jaune', 'Rouge', 'Moutarde', 'Bleu', 'Camel'],
    neutrals: ['Camel', 'Beige', 'Écru', 'Marine', 'Marron'],
    avoid: ['Noir', 'Gris', 'Anthracite', 'Fuchsia', 'Bordeaux', 'Lavande', 'Gris clair'],
    white: 'Écru', dark: 'Marine', metal: 'Or',
  },
  {
    id: 'printemps-vif', name: 'Printemps vif', family: 'Printemps', t: 0.4, v: 0.05, c: 1,
    desc: 'Regard brillant et contraste net, sous-ton plutôt chaud : les couleurs vives et chaudes te réussissent, les tons poussiéreux beaucoup moins.',
    best: ['Bleu roi', 'Turquoise', 'Rouge', 'Vert', 'Orange', 'Bleu', 'Jaune'],
    neutrals: ['Marine', 'Blanc', 'Écru', 'Camel'],
    avoid: ['Beige', 'Kaki', 'Sauge', 'Rose poudré', 'Olive', 'Chocolat', 'Gris', 'Anthracite'],
    white: 'Blanc', dark: 'Marine', metal: 'Or',
  },
  {
    id: 'automne-doux', name: 'Automne doux', family: 'Automne', t: 0.3, v: 0.05, c: -1,
    desc: 'Couleurs naturelles chaudes et douces : les beiges, kakis et verts grisés te vont, le noir et les couleurs vives te durcissent.',
    best: ['Sauge', 'Kaki', 'Olive', 'Rose poudré', 'Camel', 'Denim', 'Moutarde'],
    neutrals: ['Beige', 'Écru', 'Camel', 'Marron', 'Gris'],
    avoid: ['Noir', 'Blanc', 'Fuchsia', 'Bleu roi', 'Turquoise', 'Rouge', 'Violet', 'Lavande'],
    white: 'Écru', dark: 'Marron', metal: 'Or mat',
  },
  {
    id: 'automne-chaud', name: 'Automne chaud', family: 'Automne', t: 1, v: 0.3, c: -0.3,
    desc: 'Sous-ton doré et couleurs riches : rouille, moutarde, olive et marrons te réchauffent, les gris et le noir t’éteignent.',
    best: ['Rouille', 'Moutarde', 'Olive', 'Kaki', 'Vert sapin', 'Orange', 'Bordeaux'],
    neutrals: ['Camel', 'Marron', 'Chocolat', 'Beige', 'Écru'],
    avoid: ['Noir', 'Blanc', 'Gris', 'Gris clair', 'Fuchsia', 'Rose', 'Lavande', 'Bleu roi'],
    white: 'Écru', dark: 'Chocolat', metal: 'Or',
  },
  {
    id: 'automne-profond', name: 'Automne profond', family: 'Automne', t: 0.4, v: 1, c: -0.2,
    desc: 'Cheveux et yeux foncés, sous-ton chaud : les couleurs profondes et chaudes (bordeaux, vert sapin, chocolat) te mettent en valeur.',
    best: ['Bordeaux', 'Vert sapin', 'Olive', 'Rouille', 'Moutarde', 'Kaki', 'Rouge'],
    neutrals: ['Chocolat', 'Marron', 'Camel', 'Marine', 'Noir', 'Écru'],
    avoid: ['Gris clair', 'Rose poudré', 'Lavande', 'Bleu clair', 'Rose', 'Fuchsia', 'Blanc'],
    white: 'Écru', dark: 'Chocolat', metal: 'Or',
  },
];
export const SEASON = Object.fromEntries(SEASONS.map((s) => [s.id, s]));

/*
 * Test : chaque réponse déplace sur les trois axes (t, v, c). Plusieurs indices valent mieux
 * qu'un seul : on fait la moyenne pondérée de tout ce qui a été répondu.
 */
export const COLOR_QUESTIONS = [
  {
    id: 'veins', q: 'La couleur des veines à l’intérieur de ton poignet, à la lumière du jour ?',
    options: [opt('blue', 'Bleues ou violettes'), opt('green', 'Vertes ou olive'), opt('both', 'Un mélange, difficile à dire')],
    fx: { blue: { t: -1 }, green: { t: 1 }, both: { t: 0 } }, w: 1.2,
  },
  {
    id: 'metal', q: 'Quel métal te va le mieux près du visage (montre, chaîne, monture) ?',
    options: [opt('silver', 'L’argent'), opt('gold', 'L’or'), opt('both', 'Les deux, pareil')],
    fx: { silver: { t: -1 }, gold: { t: 1 }, both: { t: 0 } }, w: 1,
  },
  {
    id: 'white', q: 'Un t-shirt blanc pur ou un t-shirt écru : lequel t’éclaire le plus ?',
    sub: 'Mets-les sous ton menton devant un miroir, à la lumière du jour.',
    options: [opt('white', 'Le blanc pur'), opt('ecru', 'L’écru'), opt('both', 'Pas de différence')],
    fx: { white: { t: -0.7, c: 0.5 }, ecru: { t: 0.7, c: -0.3 }, both: { t: 0 } }, w: 1,
  },
  {
    id: 'sun', q: 'Au soleil, ta peau…',
    options: [opt('burn', 'Rougit et brûle vite'), opt('both', 'Rougit puis bronze'), opt('tan', 'Bronze facilement, dorée')],
    fx: { burn: { t: -0.4, v: -0.4 }, both: { t: 0 }, tan: { t: 0.4, v: 0.4 } }, w: 0.6,
  },
  {
    id: 'skin', q: 'Ta peau est plutôt…',
    options: [opt('vlight', 'Très claire', 'Porcelaine'), opt('light', 'Claire'), opt('medium', 'Mate'), opt('deep', 'Foncée')],
    fx: { vlight: { v: -0.9, c: -0.1 }, light: { v: -0.4 }, medium: { v: 0.4 }, deep: { v: 1, c: 0.3 } }, w: 1,
  },
  {
    id: 'hair', q: 'Ta couleur de cheveux naturelle (ou de barbe) ?',
    options: [opt('blond', 'Blond clair'), opt('lightbrown', 'Blond foncé ou châtain clair'), opt('brown', 'Châtain'), opt('dark', 'Brun foncé'), opt('black', 'Noir'), opt('red', 'Roux'), opt('grey', 'Poivre et sel, gris')],
    fx: { blond: { v: -1 }, lightbrown: { v: -0.4, c: -0.4 }, brown: { v: 0.2, c: -0.2 }, dark: { v: 0.75 }, black: { v: 1, c: 0.4 }, red: { t: 1, c: 0.3 }, grey: { t: -0.4, c: -0.4 } }, w: 1.2,
  },
  {
    id: 'hairTone', q: 'Au soleil, tes cheveux ont des reflets…',
    options: [opt('golden', 'Dorés, cuivrés ou roux'), opt('ash', 'Cendrés, sans reflet chaud'), opt('none', 'Je ne sais pas')],
    fx: { golden: { t: 0.8 }, ash: { t: -0.8, c: -0.3 }, none: {} }, w: 0.8,
  },
  {
    id: 'eyes', q: 'Tes yeux sont…',
    options: [opt('blue', 'Bleus ou gris'), opt('green', 'Verts'), opt('hazel', 'Noisette', 'Plusieurs couleurs mêlées'), opt('lightbrown', 'Marron clair'), opt('darkbrown', 'Marron foncé ou noirs')],
    fx: { blue: { t: -0.4, v: -0.3 }, green: { t: 0.2 }, hazel: { t: 0.4, c: -0.6 }, lightbrown: { t: 0.3, v: 0.2 }, darkbrown: { v: 0.8, c: 0.3 } }, w: 1,
  },
  {
    id: 'eyesLook', q: 'Ton regard paraît…',
    options: [opt('bright', 'Lumineux, très net', 'Le blanc de l’œil et l’iris tranchent'), opt('soft', 'Doux, couleurs fondues'), opt('deep', 'Profond, intense')],
    fx: { bright: { c: 1 }, soft: { c: -1 }, deep: { v: 0.6, c: 0.3 } }, w: 1,
  },
  {
    id: 'contrast', q: 'Entre tes cheveux et ta peau, le contraste est…',
    sub: 'Fais une photo de toi en noir et blanc : est-ce que tes cheveux tranchent sur ta peau ?',
    options: [opt('high', 'Fort', 'Cheveux foncés, peau claire'), opt('medium', 'Moyen'), opt('low', 'Faible', 'Tout est dans les mêmes tons')],
    fx: { high: { c: 0.9, v: 0.3 }, medium: { c: 0 }, low: { c: -0.9 } }, w: 1.1,
  },
  {
    id: 'black', q: 'Un pull noir près du visage…',
    options: [opt('good', 'Me va bien'), opt('harsh', 'Me durcit, marque les cernes'), opt('unsure', 'Je ne sais pas')],
    fx: { good: { v: 0.5, c: 0.4 }, harsh: { v: -0.5, c: -0.4 }, unsure: {} }, w: 0.8,
  },
];

/** Position sur les trois axes d'après les réponses (null tant qu'il y a trop peu de réponses). */
export function axes(answers = {}) {
  const sum = { t: 0, v: 0, c: 0 };
  const wt = { t: 0, v: 0, c: 0 };
  let n = 0;
  for (const q of COLOR_QUESTIONS) {
    const fx = q.fx[answers[q.id]];
    if (!fx) continue;
    n++;
    for (const k of ['t', 'v', 'c']) {
      if (fx[k] == null) continue;
      sum[k] += fx[k] * q.w;
      wt[k] += q.w;
    }
  }
  if (n < 4) return null;
  return { t: wt.t ? sum.t / wt.t : 0, v: wt.v ? sum.v / wt.v : 0, c: wt.c ? sum.c / wt.c : 0, n };
}

/** Ta saison d'après le test, la plus proche d'abord, avec la deuxième pour nuancer. */
export function seasonFromAnswers(answers) {
  const a = axes(answers);
  if (!a) return null;
  // le sous-ton compte un peu plus : c'est lui qui sépare les familles
  const ranked = SEASONS.map((s) => ({ s, d: Math.hypot((s.t - a.t) * 1.25, s.v - a.v, s.c - a.c) })).sort((x, y) => x.d - y.d);
  return { season: ranked[0].s, second: ranked[1].s, axes: a, sure: ranked[1].d - ranked[0].d > 0.12 };
}

/** La saison retenue dans le profil : choisie à la main, sinon celle du test. */
export function seasonOf(profile) {
  const c = profile?.colorimetry;
  if (!c) return null;
  if (c.season && SEASON[c.season]) return SEASON[c.season];
  return seasonFromAnswers(c.answers || {})?.season || null;
}

/** +1 : une de tes couleurs ; -1 : à éviter près du visage ; 0 : neutre pour toi. */
export function paletteFit(colorName, season) {
  if (!season || !colorName) return 0;
  if (season.best.includes(colorName) || season.neutrals.includes(colorName)) return 1;
  if (season.avoid.includes(colorName)) return -1;
  return 0;
}

/** Pièces qui se portent près du visage : ce sont elles qui comptent pour la colorimétrie. */
export const NEAR_FACE = new Set(['top', 'knit', 'outer', 'dress']);
const FACE_ACC = /^(Écharpe|Foulard|Bonnet|Casquette|Chapeau|Bob|Snood)$/;
export const nearFace = (item) => NEAR_FACE.has(item?.category) || (item?.category === 'accessory' && FACE_ACC.test(item.type || ''));

/** Part de tes pièces « près du visage » qui sont dans tes couleurs, et celles à éviter. */
export function wardrobeMatch(items, season) {
  const face = (items || []).filter((i) => (i.status || 'active') !== 'archived' && nearFace(i) && i.colors?.[0]?.name);
  const good = face.filter((i) => paletteFit(i.colors[0].name, season) > 0);
  const bad = face.filter((i) => paletteFit(i.colors[0].name, season) < 0);
  return { total: face.length, good, bad, share: face.length ? good.length / face.length : 0 };
}

/** Conseil pour une pièce dans une couleur à éviter : comment la porter quand même. */
export function avoidTip(season) {
  if (!season) return '';
  return `Porte-la plutôt loin du visage, ou avec ${season.white === 'Blanc pur' ? 'un col blanc' : 'un col ' + season.white.toLowerCase()} ou ${deArticle(season.best[0])} près du visage.`;
}
const deArticle = (name) => (/^[aeiouyéèêàâ]/i.test(name) ? 'de l’' : 'du ') + name.toLowerCase();
