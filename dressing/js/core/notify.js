// Notifications du matin (Web Push) et agenda, via ton petit service gratuit (voir dressing/notifier).

import { updateSettings } from './store.js';
import { eventsOn } from './ics.js';

/** Lien « Deploy to Cloudflare » : crée le service de notifications en un clic. */
export const NOTIFIER_DEPLOY_URL =
  'https://deploy.workers.cloudflare.com/?url=https://github.com/8476nzsg62-cpu/pompes-projet-/tree/main/dressing/notifier';

function b64urlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function randomKey() {
  const a = new Uint8Array(24);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function call(n, path, { method = 'GET', body } = {}) {
  if (!n.url) throw new Error("Ajoute d'abord l'adresse de ton service de notifications.");
  let res;
  try {
    res = await fetch(n.url.replace(/\/+$/, '') + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-owner-key': n.ownerKey || '' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    throw new Error('Service de notifications injoignable : vérifie son adresse.');
  }
  if (res.status === 403) throw new Error('Ce service est déjà relié à un autre appareil (voir le guide pour le réinitialiser).');
  if (!res.ok) throw new Error(`Le service a répondu une erreur (${res.status}).`);
  const type = res.headers.get('content-type') || '';
  return type.includes('json') ? res.json() : res.text();
}

/** Demande la permission puis abonne l'appareil. À appeler directement depuis un geste (toucher). */
export async function requestPermission() {
  if (!('Notification' in window)) throw new Error('Notifications non disponibles sur ce navigateur.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications refusées. Tu peux les autoriser dans les Réglages de l’iPhone › Notifications.');
}

export async function enablePush(state) {
  const n = state.settings.notifier;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Notifications push non disponibles ici (installe l’app sur l’écran d’accueil).');
  const reg = await navigator.serviceWorker.ready;
  const ownerKey = n.ownerKey || randomKey();
  const withKey = { ...n, ownerKey };
  const { publicKey } = await call(withKey, '/vapid');
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey);
    const want = b64urlToBytes(publicKey);
    if (cur.length !== want.length || cur.some((v, i) => v !== want[i])) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) });
  // D'abord l'abonnement seul : si le service appartient à quelqu'un d'autre, il refuse (403)
  // sans avoir reçu ni ton prénom, ni ta ville, ni ton agenda. Les réglages ne partent qu'ensuite.
  await call(withKey, '/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  await call(withKey, '/settings', { method: 'POST', body: settingsPayload(state) });
  await updateSettings({ notifier: { ownerKey, enabled: true } });
}

function settingsPayload(state) {
  const loc = state.settings.location;
  return {
    wakeTime: state.settings.wakeTime,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    lat: loc?.lat ?? null,
    lon: loc?.lon ?? null,
    place: loc?.name || '',
    name: state.profile.name || '',
    appUrl: location.origin + location.pathname,
    ical: state.settings.notifier.ical || '',
    useAlarm: !!state.settings.notifier.useAlarm,
  };
}

/** Envoie les réglages à jour (heure, ville…) au service. */
export async function syncNotifier(state) {
  const n = state.settings.notifier;
  if (!n.enabled || !n.url || !n.ownerKey) return;
  await call(n, '/settings', { method: 'POST', body: settingsPayload(state) });
}

/** Lien personnel à mettre dans Raccourcis (« Obtenir le contenu de l'URL »). */
export const wakeLink = (n) => (n.url && n.ownerKey ? `${n.url.replace(/\/+$/, '')}/wake?k=${n.ownerKey}` : '');

/** Liens personnels pour Raccourcis : image et texte de la tenue du jour. */
const base = (n) => (n.url || '').replace(/\/+$/, '');
export const imageLink = (n) => (n.url && n.ownerKey ? `${base(n)}/outfit.jpg?k=${n.ownerKey}` : '');
export const textLink = (n) => (n.url && n.ownerKey ? `${base(n)}/outfit.txt?k=${n.ownerKey}` : '');

export class NotifierOutdated extends Error {
  constructor() {
    super('Ton service de notifications doit être mis à jour pour recevoir l’image (voir le guide).');
    this.outdated = true;
  }
}

const featureCache = new Map();
/** Le service sait-il garder l'image de la tenue ? (les services créés avant ne le savent pas) */
export async function supportsImages(n, { fresh = false } = {}) {
  const k = base(n);
  if (!fresh && featureCache.has(k)) return featureCache.get(k);
  const st = await call(n, '/status');
  const ok = Array.isArray(st?.features) && st.features.includes('image');
  // seulement le « oui » est retenu : un service pas encore à jour l'est souvent quelques minutes plus tard
  if (ok) featureCache.set(k, ok);
  if (ok) featureCache.set(k + '#widget', st.features.includes('widget'));
  if (ok) featureCache.set(k + '#board', st.features.includes('board'));
  if (ok) featureCache.set(k + '#lock', st.features.includes('lock'));
  return ok;
}

/** Le service sait-il nourrir le widget de l'écran d'accueil ? (après supportsImages) */
export const supportsWidget = (n) => !!featureCache.get(base(n) + '#widget');

/** Le service sait-il garder la silhouette de la tenue pour l'écran verrouillé ? (après supportsImages) */
export const supportsLock = (n) => !!featureCache.get(base(n) + '#lock');

/** Le service sait-il garder le tableau de bord des autres widgets ? (après supportsImages) */
export const supportsBoard = (n) => !!featureCache.get(base(n) + '#board');

/** Dépose le tableau de bord des widgets (semaine, chiffres, pièces à ressortir, achats). */
export const uploadBoard = (n, board) => call(n, '/board', { method: 'POST', body: board });

/** Lien du widget (Scriptable) : la prochaine tenue à porter. Privé : il contient ta clé. */
export const widgetLink = (n) => (n.url && n.ownerKey ? `${base(n)}/next.json?k=${encodeURIComponent(n.ownerKey)}` : '');

/** Dépose l'image (JPEG) de la tenue d'un jour (AAAA-MM-JJ, ou « fallback ») et son texte. */
export async function uploadOutfitImage(n, date, blob, text = '', { kind = '', meta = null } = {}) {
  let res;
  const headers = { 'content-type': kind === 'l' ? 'image/png' : 'image/jpeg', 'x-owner-key': n.ownerKey || '', 'x-outfit-text': encodeURIComponent(text) };
  if (meta) headers['x-outfit-meta'] = encodeURIComponent(JSON.stringify(meta));
  try {
    res = await fetch(`${base(n)}/outfit-image?date=${encodeURIComponent(date)}${kind ? '&kind=' + kind : ''}`, {
      method: 'POST',
      headers,
      body: blob,
    });
  } catch (_) {
    throw new Error('Service de notifications injoignable : vérifie son adresse.');
  }
  if (res.status === 404) throw new NotifierOutdated();
  if (res.status === 403) throw new Error('Clé refusée par le service de notifications.');
  if (!res.ok) throw new Error(`Le service a répondu une erreur (${res.status}).`);
  return res.json();
}

export const sendTest = (n) => call(n, '/test', { method: 'POST', body: {} });
export const notifierStatus = (n) => call(n, '/status');

export async function fetchTodayEvents(n) {
  if (!n.ownerKey) return [];
  const ics = await call(n, '/calendar');
  return eventsOn(typeof ics === 'string' ? ics : '', new Date()).slice(0, 8);
}
