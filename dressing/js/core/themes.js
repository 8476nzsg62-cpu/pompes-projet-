// Apparence de l'app : Liquid Glass, en clair et en sombre.
// Réglage : 'auto' (suit l'iPhone), 'clair' ou 'sombre'. Les couleurs et le verre sont dans app.css (:root[data-mode]).

export const THEME_DEFAULT = 'auto';
const LS_KEY = 'dressing-theme';

/** Les choix de Profil › Thème. */
export const THEMES = [
  { id: 'auto', name: 'Automatique' },
  { id: 'clair', name: 'Clair', mode: 'light' },
  { id: 'sombre', name: 'Sombre', mode: 'dark' },
];

/** Couleur du haut de la page : la barre d'état de l'iPhone la prend aussi. */
export const TOP_COLOR = { light: '#f8f8f9', dark: '#0b0b0c' };

/** Un choix inconnu (un ancien thème retenu dans une sauvegarde) suit l'iPhone. */
export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/** 'light' ou 'dark', selon le choix et le mode de l'iPhone. */
export const modeFor = (id, systemDark) => themeById(id).mode || (systemDark ? 'dark' : 'light');

const query = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)');
const subs = new Set();
let current = THEME_DEFAULT;

/** L'app est-elle en sombre en ce moment ? */
export const isDark = (doc = globalThis.document) => doc?.documentElement?.dataset?.mode === 'dark';

/** Prévient quand l'app passe du clair au sombre (ou l'inverse). Renvoie de quoi se désabonner. */
export function onMode(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Applique un choix tout de suite, et le retient pour le prochain démarrage (sans attendre la base). */
export function applyTheme(id, doc = globalThis.document) {
  current = themeById(id).id;
  if (!doc?.documentElement) return;
  const mode = modeFor(current, !!query()?.matches);
  const changed = doc.documentElement.dataset.mode !== mode;
  doc.documentElement.dataset.mode = mode;
  for (const meta of doc.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', TOP_COLOR[mode]);
  try {
    globalThis.localStorage?.setItem(LS_KEY, current);
  } catch {
    /* stockage indisponible : le choix reviendra une fois les réglages lus */
  }
  if (changed) subs.forEach((f) => f(mode));
}

/** Le choix retenu sur l'appareil. */
export function savedTheme() {
  try {
    return themeById(globalThis.localStorage?.getItem(LS_KEY)).id;
  } catch {
    return THEME_DEFAULT;
  }
}

// L'iPhone passe au sombre le soir : l'app suit, si elle est sur « Automatique ».
query()?.addEventListener?.('change', () => applyTheme(current));
