// Thèmes de l'app : « Classique » (le look d'origine), Liquid Glass et 19 palettes de couleurs.
// Chaque thème a sa version claire et sa version sombre : l'app suit le mode de l'iPhone.
import { PALETTES } from './theme-palettes.js';

export const THEME_DEFAULT = 'classique';
export const GLASS = 'liquid-glass';
const LS_KEY = 'dressing-theme';

const CLASSIC = {
  id: THEME_DEFAULT,
  name: 'Classique',
  line: 'Le look d’origine de Dressing',
  light: { bg: '#f2f2f7', card: '#ffffff', accent: '#0071e3' },
  dark: { bg: '#000000', card: '#1c1c1e', accent: '#2997ff' },
};

const LIQUID = {
  id: GLASS,
  name: 'Liquid Glass',
  line: 'Verre dépoli façon Apple, minimaliste',
  light: { bg: '#eef1f6', card: '#ffffff', accent: '#0071e3' },
  dark: { bg: '#0a0b0f', card: '#1e1f25', accent: '#2997ff' },
};

/** Tous les thèmes, dans l'ordre du sélecteur. */
export const THEMES = [CLASSIC, LIQUID, ...PALETTES];

export const themeById = (id) => THEMES.find((t) => t.id === id) || CLASSIC;

/** Les variables CSS d'une palette, pour un mode (les tons transparents viennent des textes). */
function vars(m, dark) {
  const a = (hex, alpha) => hex + alpha;
  return {
    '--bg': m.bg,
    '--bg-2': m.card,
    '--card': m.card,
    '--card-2': m.card2,
    '--tile': m.tile,
    '--tile-2': m.tile2,
    '--ink': m.ink,
    '--ink-2': m.ink2,
    '--ink-3': a(m.ink3, 'b3'),
    '--sep': a(m.ink, dark ? '26' : '1f'),
    '--fill': a(m.ink3, dark ? '3d' : '1f'),
    '--fill-2': a(m.ink3, dark ? '29' : '12'),
    '--accent': m.accent,
    '--accent-ink': m.accentInk,
    '--accent-soft': a(m.accent, dark ? '2e' : '1c'),
    '--primary': m.ink,
    '--primary-ink': dark ? m.bg : m.card,
    '--glass': a(m.card, 'a8'),
    '--glass-strong': a(m.card, 'd1'),
  };
}

const block = (sel, v) => `${sel}{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(';')}}`;

/** La feuille de style d'un thème de couleurs ; vide pour Classique et Liquid Glass (déjà dans app.css). */
export function themeCss(id) {
  const t = PALETTES.find((p) => p.id === id);
  if (!t) return '';
  const sel = `:root[data-theme="${t.id}"]`;
  return `${block(sel, vars(t.light, false))}\n@media (prefers-color-scheme: dark){${block(sel, vars(t.dark, true))}}`;
}

/** Le fond de Liquid Glass : quelques halos de couleur très doux, qui dérivent lentement. */
function glassSky(doc, on) {
  let sky = doc.getElementById('lg-sky');
  if (!on) {
    sky?.remove();
    return;
  }
  if (sky) return;
  sky = doc.createElement('div');
  sky.id = 'lg-sky';
  sky.className = 'lg-sky';
  sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML = '<i class="g1"></i><i class="g2"></i><i class="g3"></i>';
  doc.body.prepend(sky);
}

/** Applique un thème tout de suite (et le retient pour le prochain démarrage, sans attendre la base). */
export function applyTheme(id, doc = globalThis.document) {
  if (!doc?.documentElement) return;
  const t = themeById(id);
  const root = doc.documentElement;
  // déjà en place : on ne touche à rien (la page Aujourd'hui colore la barre d'état avec le ciel)
  if ((root.dataset.theme || THEME_DEFAULT) === t.id && root.dataset.themeReady) return;
  root.dataset.themeReady = '1';
  if (t.id === THEME_DEFAULT) delete root.dataset.theme;
  else root.dataset.theme = t.id;
  let style = doc.getElementById('theme-css');
  const css = themeCss(t.id);
  if (css && !style) {
    style = doc.createElement('style');
    style.id = 'theme-css';
    doc.head.append(style);
  }
  if (style) style.textContent = css;
  glassSky(doc, t.id === GLASS);
  // barre d'état de l'iPhone : la couleur du fond du thème
  for (const meta of doc.querySelectorAll('meta[name="theme-color"]')) {
    const dark = (meta.getAttribute('media') || '').includes('dark');
    meta.setAttribute('content', (dark ? t.dark : t.light).bg);
  }
  try {
    globalThis.localStorage?.setItem(LS_KEY, t.id);
  } catch {
    /* stockage indisponible : le thème reviendra une fois les réglages lus */
  }
}

/** Le thème retenu localement, pour l'appliquer avant même le premier affichage. */
export function savedTheme() {
  try {
    return globalThis.localStorage?.getItem(LS_KEY) || THEME_DEFAULT;
  } catch {
    return THEME_DEFAULT;
  }
}
