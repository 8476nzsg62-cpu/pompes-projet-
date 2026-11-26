// Petits utilitaires partagés.

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Clé de date locale AAAA-MM-JJ. */
export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const j = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${j}`;
}

export function parseDayKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Nombre de jours entre deux clés (b - a). */
export function daysBetween(a, b) {
  if (!a || !b) return NaN;
  return Math.round((parseDayKey(b) - parseDayKey(a)) / 86400000);
}

export function addDays(k, n) {
  const d = parseDayKey(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Hash FNV-1a 32 bits, pour des graines déterministes. */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const normalize = (s) =>
  (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const fmtLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

export const formatLongDate = (d = new Date()) => capitalize(fmtLong.format(d));
export const formatShortDate = (d) => capitalize(fmtShort.format(d).replace('.', ''));
export const formatTime = (d) => fmtTime.format(d);

/** "aujourd'hui", "hier", "il y a 5 jours"… */
export function agoLabel(fromKey, toKey = dayKey()) {
  if (!fromKey) return 'jamais';
  const n = daysBetween(fromKey, toKey);
  if (n <= 0) return "aujourd'hui";
  if (n === 1) return 'hier';
  if (n < 7) return `il y a ${n} jours`;
  if (n < 14) return 'il y a une semaine';
  if (n < 31) return `il y a ${Math.round(n / 7)} semaines`;
  if (n < 60) return 'il y a un mois';
  return `il y a ${Math.round(n / 30)} mois`;
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return 'Bonne nuit';
  if (h < 12) return 'Bonjour';
  if (h < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

/** Saison météorologique (inversée dans l'hémisphère sud). */
export function seasonOf(d = new Date(), lat = 45) {
  const m = d.getMonth();
  let s = m === 11 || m <= 1 ? 'hiver' : m <= 4 ? 'printemps' : m <= 7 ? 'été' : 'automne';
  if (lat < 0) s = { hiver: 'été', été: 'hiver', printemps: 'automne', automne: 'printemps' }[s];
  return s;
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function pick(arr, r = Math.random) {
  return arr[Math.floor(r() * arr.length)];
}

const fmtEUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const formatPrice = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? '' : fmtEUR.format(Number(v)).replace(/,00\s/, '\u00a0'));

export function plural(n, one, many) {
  return `${n} ${n > 1 ? many : one}`;
}

export function isStandalone() {
  return (
    (globalThis.matchMedia && matchMedia('(display-mode: standalone)').matches) ||
    globalThis.navigator?.standalone === true
  );
}

export function isIOS() {
  const ua = globalThis.navigator?.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in globalThis);
}
