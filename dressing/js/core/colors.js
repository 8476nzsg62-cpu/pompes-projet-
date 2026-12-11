// Couleurs : nuancier mode, reconnaissance du nom le plus proche, harmonie d'une tenue.

export const PALETTE = [
  { name: 'Noir', hex: '#1d1d1f', neutral: true },
  { name: 'Anthracite', hex: '#3d3d40', neutral: true },
  { name: 'Gris', hex: '#8e8e93', neutral: true },
  { name: 'Gris clair', hex: '#cfd0d4', neutral: true },
  { name: 'Blanc', hex: '#f7f7f5', neutral: true },
  { name: 'Écru', hex: '#eee6d6', neutral: true },
  { name: 'Beige', hex: '#d6c2a4', neutral: true },
  { name: 'Camel', hex: '#bf9563', neutral: true },
  { name: 'Marron', hex: '#6e4b33', neutral: true },
  { name: 'Chocolat', hex: '#432c20', neutral: true },
  { name: 'Marine', hex: '#1e2a45', neutral: true },
  { name: 'Denim', hex: '#3c5a80', neutral: true },
  { name: 'Bleu clair', hex: '#a9c5e6', neutral: true },
  { name: 'Kaki', hex: '#7a7350', neutral: true },
  { name: 'Olive', hex: '#5a6236', neutral: true },
  { name: 'Bleu', hex: '#2f6bd3' },
  { name: 'Bleu roi', hex: '#2443a6' },
  { name: 'Turquoise', hex: '#26a9a6' },
  { name: 'Vert', hex: '#3d8c4f' },
  { name: 'Vert sapin', hex: '#1e4a39' },
  { name: 'Sauge', hex: '#a2b199' },
  { name: 'Jaune', hex: '#f1c84b' },
  { name: 'Moutarde', hex: '#c69c26' },
  { name: 'Orange', hex: '#ec8326' },
  { name: 'Rouille', hex: '#a44e2a' },
  { name: 'Rouge', hex: '#cf3a35' },
  { name: 'Bordeaux', hex: '#6b1e2e' },
  { name: 'Rose', hex: '#f0a6b9' },
  { name: 'Rose poudré', hex: '#e3c3c0' },
  { name: 'Fuchsia', hex: '#d1347f' },
  { name: 'Violet', hex: '#77509e' },
  { name: 'Lavande', hex: '#b8a8d8' },
  { name: 'Doré', hex: '#c9a94f' },
  { name: 'Argenté', hex: '#bfc3c8', neutral: true },
];

const BY_NAME = Object.fromEntries(PALETTE.map((c) => [c.name.toLowerCase(), c]));

export function hexToRgb(hex) {
  let h = (hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n) || h.length !== 6) return { r: 128, g: 128, b: 128 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }) {
  const to = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}

export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function rgbToLab({ r, g, b }) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

export function deltaE(l1, l2) {
  return Math.hypot(l1.L - l2.L, l1.a - l2.a, l1.b - l2.b);
}

const PALETTE_LAB = PALETTE.map((c) => ({ ...c, lab: rgbToLab(hexToRgb(c.hex)) }));

/** Nom de couleur du nuancier le plus proche d'une couleur RVB. */
export function nearestColor(rgbOrHex) {
  const rgb = typeof rgbOrHex === 'string' ? hexToRgb(rgbOrHex) : rgbOrHex;
  const lab = rgbToLab(rgb);
  let best = PALETTE_LAB[0], bd = Infinity;
  for (const c of PALETTE_LAB) {
    const d = deltaE(lab, c.lab);
    if (d < bd) { bd = d; best = c; }
  }
  return { name: best.name, hex: best.hex, distance: bd };
}

/** Normalise une couleur {name, hex} venant de l'IA ou de l'utilisateur. */
export function normalizeColor(c) {
  if (!c) return null;
  if (typeof c === 'string') {
    const known = BY_NAME[c.toLowerCase()];
    if (known) return { name: known.name, hex: known.hex };
    if (/^#?[0-9a-f]{3,6}$/i.test(c)) return { name: nearestColor(c).name, hex: c.startsWith('#') ? c : '#' + c };
    return null;
  }
  const known = c.name && BY_NAME[c.name.toLowerCase()];
  const hex = /^#?[0-9a-f]{6}$/i.test(c.hex || '') ? (c.hex.startsWith('#') ? c.hex : '#' + c.hex) : known?.hex;
  if (!hex) return null;
  return { name: known ? known.name : nearestColor(hex).name, hex };
}

export function colorByName(name) {
  return BY_NAME[(name || '').toLowerCase()] || null;
}

/** Infos utiles pour l'harmonie : neutre ou couleur d'accent, teinte, saturation, luminosité. */
export function colorInfo(c) {
  const n = normalizeColor(c) || { name: 'Gris', hex: '#8e8e93' };
  const pal = BY_NAME[n.name.toLowerCase()];
  const hsl = rgbToHsl(hexToRgb(n.hex));
  const neutral = pal ? !!pal.neutral : hsl.s < 0.18 || hsl.l < 0.12 || hsl.l > 0.93;
  return { ...n, ...hsl, neutral };
}

const startsVowel = (s) => /^[aeiouyàâäéèêëîïôöùûü]/i.test(s || '');
/** « d'orange », « de vert » */
export const deColor = (n) => (startsVowel(n) ? "d'" : 'de ') + (n || '').toLowerCase();
/** « de l'orange », « du vert » */
export const duColor = (n) => (startsVowel(n) ? "de l'" : 'du ') + (n || '').toLowerCase();

const hueDist = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Note d'harmonie d'une tenue entre -1 et 1, avec une phrase d'explication.
 * colors : liste des couleurs principales des pièces (une par pièce, la plus visible d'abord).
 */
export function harmony(colors) {
  return harmonyFromInfos(colors.filter(Boolean).map(colorInfo));
}

/** Même calcul, à partir d'infos déjà calculées (plus rapide dans le moteur). */
export function harmonyFromInfos(list) {
  const infos = list.filter(Boolean);
  if (infos.length < 2) return { score: 0.3, label: '' };
  const accents = infos.filter((c) => !c.neutral);
  // regroupe les accents de teinte proche
  const clusters = [];
  for (const c of accents) {
    const cl = clusters.find((k) => hueDist(k.h, c.h) < 28);
    if (cl) cl.n++;
    else clusters.push({ h: c.h, s: c.s, name: c.name, n: 1 });
  }
  const neutralNames = [...new Set(infos.filter((c) => c.neutral).map((c) => c.name.toLowerCase()))];
  let score, label;
  if (clusters.length === 0) {
    const allDark = infos.every((c) => c.l < 0.3);
    const allLight = infos.every((c) => c.l > 0.75);
    score = allDark || allLight ? 0.6 : 0.55;
    label = allDark ? 'Total look sombre, très élégant' : allLight ? 'Palette claire et lumineuse' : 'Palette neutre, facile et sûre';
    if (neutralNames.length === 1) { score = 0.62; label = 'Ton sur ton maîtrisé'; }
  } else if (clusters.length === 1) {
    const k = clusters[0];
    score = k.n > 1 ? 0.65 : 0.78;
    label = k.n > 1 ? `Jeu de nuances autour ${duColor(k.name)}` : `Une touche ${deColor(k.name)} sur une base neutre`;
  } else if (clusters.length === 2) {
    const [a, b] = clusters;
    const d = hueDist(a.h, b.h);
    const muted = Math.min(a.s, b.s) < 0.4;
    if (d < 50) { score = 0.45; label = 'Couleurs voisines qui se répondent'; }
    else if (d > 150) { score = muted ? 0.35 : 0.15; label = 'Contraste de couleurs complémentaires'; }
    else { score = muted ? 0.05 : -0.25; label = 'Deux couleurs fortes qui se disputent un peu'; }
  } else {
    score = -0.5;
    label = 'Beaucoup de couleurs à la fois';
  }
  // noir + marine : trop proches, ils donnent l'impression d'une erreur ; on évite.
  const allNames = infos.map((c) => c.name.toLowerCase());
  if (allNames.includes('noir') && allNames.includes('marine')) {
    score -= 2.5;
    label = 'Marine et noir : à éviter ensemble';
  }
  return { score, label };
}

/** Texte lisible pour une liste de couleurs. */
export function colorsLabel(list) {
  const names = (list || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  return names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1].toLowerCase();
}

/** Couleur de texte lisible sur un fond. */
export function readableOn(hex) {
  const { r, g, b } = hexToRgb(hex);
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return y > 160 ? '#1d1d1f' : '#ffffff';
}

export function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => (amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return rgbToHex({ r: f(r), g: f(g), b: f(b) });
}
