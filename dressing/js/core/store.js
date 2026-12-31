// État global de l'application + sauvegarde locale.

import * as idb from './idb.js';
import { emptyMemory, learn as learnMemory } from './engine.js';
import { uid, dayKey } from './util.js';
import { demoItems } from './demo.js';
import { fetchWeather } from './weather.js';
import { withOccasions, OCC_V } from './taxonomy.js';
import { isPack, packPlan, onlyModels, splitBySize, SHOT_KEYS, OLD_KEYS, EXPORT_KEYS } from './shots.js';
import { pendingFixes } from './fixes.js';

export const DEFAULT_SETTINGS = {
  location: null, // { name, region, lat, lon, auto }
  wakeTime: '07:30',
  notifier: { url: '', ownerKey: '', enabled: false, ical: '', useAlarm: false, imageMode: false, widget: false },
  voice: { speak: true, voiceURI: '', rate: 1 },
  cutout: 'local', // 'local' (gratuit, hors ligne) | 'ai' (modèle de détourage téléchargé) | 'none'
  visual: 'shot', // affichage des pièces : 'shot' (photo studio, sinon modèle 3D) | '3d' | 'photo' (voir shots.js)
  theme: 'auto', // apparence (themes.js) : 'auto' (suit l'iPhone), 'clair' ou 'sombre'
  closetMode: '', // onglet Dressing : '3d' | 'grid' (vignettes) ; vide : en 3D dès que des pièces ont leur modèle
  wrapSeen: '', // dernier récap du mois regardé en entier : 'AAAA-MM' (wrap.js)
  intro: true, // arrivée de la tenue en 3D, à la première ouverture de la journée
};

export const DEFAULT_PROFILE = {
  name: '',
  department: '', // 'homme' | 'femme' | '' (pour les recherches shopping)
  likedStyles: [],
  dislikedStyles: [],
  likedColors: [],
  dislikedColors: [],
  occasions: ['casual', 'work'],
  avoid: '',
  notes: '',
  sizes: { top: '', bottom: '', shoes: '' },
  budget: '',
  onboarded: false,
  avatar: null,
  answers: {}, // réponses au questionnaire « Mieux te connaître » (questions.js)
  skipped: [], // questions passées, reposées plus tard
  shopHidden: [], // conseils d'achat supprimés, avec la raison (shopping.js)
  shopIdeas: { round: 0, seen: [] }, // « Idées pour toi » : lot affiché et idées déjà vues (ideas.js)
  body: {}, // mensurations en cm et kg (morpho.js)
  colorimetry: null, // { season, answers } : ta saison de couleurs (colorimetry.js)
};

const freshDay = (date) => ({ date, occasion: null, note: '', variant: 0, shown: [], exclude: [], ai: null, events: [], current: null });

const state = {
  ready: false,
  storageError: null,
  items: [],
  outfits: [],
  wishlist: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  profile: structuredClone(DEFAULT_PROFILE),
  memory: emptyMemory(),
  weather: null,
  day: freshDay(dayKey()),
  plans: {}, // tenues préparées à l'avance (image de la notification du lendemain) : date → tenue
  toast: null,
};

/** Nouvelle journée : reprend la tenue préparée la veille (celle de la notification), s'il y en a une. */
function dayWithPlan(date) {
  const plan = state.plans[date];
  return plan?.ids?.length ? { ...freshDay(date), current: { ...plan, source: plan.source || 'engine' } } : freshDay(date);
}

const subs = new Set();
let emitQueued = false;
let version = 0;
export const getVersion = () => version;
function emit() {
  version++;
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    for (const fn of subs) fn(state);
  });
}

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export const getState = () => state;

function merge(base, extra) {
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(extra || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = { ...base[k], ...v };
    else out[k] = v;
  }
  return out;
}

const byCreated = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0);

async function safe(fn) {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    state.storageError = e.message || String(e);
    emit();
    return null;
  }
}

export async function init() {
  try {
    const [items, outfits, wishlist, settings, profile, memory, weather, day, plans] = await Promise.all([
      idb.getAll('items'),
      idb.getAll('outfits'),
      idb.getAll('wishlist'),
      idb.get('kv', 'settings'),
      idb.get('kv', 'profile'),
      idb.get('kv', 'memory'),
      idb.get('kv', 'weather'),
      idb.get('kv', 'day'),
      idb.get('kv', 'plans'),
    ]);
    state.items = (items || []).map(withOccasions).sort(byCreated);
    const fixed = pendingFixes(state.items);
    if (fixed.length) {
      const byId = new Map(fixed.map((i) => [i.id, i]));
      state.items = state.items.map((i) => byId.get(i.id) || i);
      await safe(() => idb.putMany('items', fixed.map((i) => [i.id, i])));
    }
    state.outfits = (outfits || []).sort(byDate);
    state.wishlist = (wishlist || []).sort(byCreated);
    state.settings = merge(DEFAULT_SETTINGS, settings);
    if (state.settings.ai) {
      // L'option payante Claude a été retirée : on efface son réglage et toute clé enregistrée.
      delete state.settings.ai;
      await safe(() => idb.put('kv', 'settings', state.settings));
    }
    state.profile = merge(DEFAULT_PROFILE, profile);
    state.memory = memory || emptyMemory();
    state.weather = weather || null;
    const today = dayKey();
    state.plans = plans && typeof plans === 'object' ? plans : {};
    state.day = day && day.date === today ? { ...freshDay(today), ...day } : dayWithPlan(today);
  } catch (e) {
    console.error(e);
    state.storageError = "Le stockage local est indisponible (navigation privée ?). Tes données ne seront pas gardées.";
  }
  state.ready = true;
  emit();
}

/** Nouvelle journée : on repart d'une proposition fraîche. */
export function ensureToday() {
  const today = dayKey();
  if (state.day.date !== today) {
    state.day = dayWithPlan(today);
    emit();
    idb.put('kv', 'day', state.day).catch(() => {});
  }
}

/* ---------------- Pièces ---------------- */

export function newItem(partial = {}) {
  return {
    id: uid(),
    name: '',
    category: 'top',
    type: '',
    colors: [],
    pattern: 'Uni',
    material: '',
    warmth: 2,
    formality: 2,
    seasons: [],
    occasions: [],
    occV: OCC_V,
    styles: [],
    fit: '',
    brand: '',
    size: '',
    price: null,
    rating: 3,
    comfort: null,
    rainOk: false,
    notes: '',
    care: '',
    photo: null,
    cutout: null,
    label: null,
    voice: [],
    status: 'active',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...partial,
  };
}

export async function saveItem(item) {
  const rec = { ...withOccasions(item), updatedAt: Date.now(), createdAt: item.createdAt || Date.now() };
  await safe(() => idb.put('items', rec.id, rec));
  state.items = [rec, ...state.items.filter((i) => i.id !== rec.id)].sort(byCreated);
  emit();
  if (state.items.length === 1 || state.items.length % 10 === 0) idb.persist();
  return rec;
}

/** Change quelques champs d'une pièce, sur sa version du moment : rien de ce qui a été enregistré entre-temps n'est perdu. */
export async function patchItem(id, patch) {
  const cur = state.items.find((i) => i.id === id);
  if (!cur) return null;
  const rec = { ...withOccasions({ ...cur, ...patch }), updatedAt: Date.now() };
  state.items = state.items.map((i) => (i.id === id ? rec : i));
  emit();
  await safe(() => idb.put('items', id, rec));
  return rec;
}

export async function deleteItem(id) {
  const it = state.items.find((i) => i.id === id);
  await safe(() => idb.del('items', id));
  if (it) for (const img of new Set([it.photo, it.cutout, it.thumb, it.iso, it.isoThumb, ...[...SHOT_KEYS, ...OLD_KEYS].map((k) => it[k]), it.label, ...(it.labels || [])])) if (img) await safe(() => idb.deleteImage(img));
  state.items = state.items.filter((i) => i.id !== id);
  emit();
}

export async function setItemStatus(id, status) {
  const it = state.items.find((i) => i.id === id);
  if (it) await saveItem({ ...it, status });
}

export async function addDemo() {
  const demo = demoItems().filter((d) => !state.items.some((i) => i.id === d.id));
  await safe(() => idb.putMany('items', demo.map((d) => [d.id, d])));
  state.items = [...demo, ...state.items].sort(byCreated);
  emit();
}

export async function removeDemo() {
  const demo = state.items.filter((i) => i.demo);
  for (const d of demo) await safe(() => idb.del('items', d.id));
  state.items = state.items.filter((i) => !i.demo);
  const demoIds = new Set(demo.map((d) => d.id));
  const keep = [];
  for (const o of state.outfits) {
    if ((o.ids || []).some((id) => demoIds.has(id))) await safe(() => idb.del('outfits', o.id));
    else keep.push(o);
  }
  state.outfits = keep;
  state.day = { ...freshDay(dayKey()) };
  await safe(() => idb.put('kv', 'day', state.day));
  emit();
}

/* ---------------- Images ---------------- */

const urlCache = new Map();

export async function saveImage(blob) {
  const id = uid();
  await safe(() => idb.putImage(id, blob));
  urlCache.set(id, URL.createObjectURL(blob));
  return id;
}

export async function imageURL(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await idb.getImage(id).catch(() => null);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

export const cachedImageURL = (id) => (id ? urlCache.get(id) || null : null);

export async function imageBlob(id) {
  return id ? idb.getImage(id).catch(() => null) : null;
}

export async function deleteImage(id) {
  if (!id) return;
  const url = urlCache.get(id);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(id);
  await safe(() => idb.deleteImage(id));
  await safe(() => idb.deleteImage('clean:' + id));
}

/* ---------------- Tenues ---------------- */

/** Les étoiles d'une tenue suivent ses pièces : une note changée, une pièce remplacée ou une tenue retirée se corrigent. */
async function starsMoved(before, after) {
  const was = before?.stars || 0, stars = after?.stars || 0, key = (o) => [...(o?.ids || [])].sort().join();
  if (key(before) === key(after)) {
    if (was !== stars) await learn({ type: 'stars', ids: after.ids, stars, was });
    return;
  }
  if (was) await learn({ type: 'stars', ids: before.ids, stars: 0, was });
  if (stars) await learn({ type: 'stars', ids: after.ids, stars, was: 0 });
}

export async function saveOutfit(rec) {
  const o = { createdAt: Date.now(), ...rec, id: rec.id || uid() };
  const before = state.outfits.find((x) => x.id === o.id);
  await safe(() => idb.put('outfits', o.id, o));
  state.outfits = [o, ...state.outfits.filter((x) => x.id !== o.id)].sort(byDate);
  emit();
  await starsMoved(before, o);
  return o;
}

export async function deleteOutfit(id) {
  const before = state.outfits.find((o) => o.id === id);
  await safe(() => idb.del('outfits', id));
  state.outfits = state.outfits.filter((o) => o.id !== id);
  emit();
  await starsMoved(before, null);
}

/** Garde la tenue préparée pour un autre jour (et oublie celles des jours passés). */
export const setPlan = (date, rec, opts) => setPlans({ [date]: rec }, opts);

/** Plusieurs jours d'un coup (`quiet` : enregistre sans redessiner l'écran). */
export async function setPlans(map, { quiet = false } = {}) {
  const today = dayKey();
  const plans = Object.fromEntries(Object.entries(state.plans).filter(([d]) => d >= today));
  for (const [date, rec] of Object.entries(map)) {
    if (rec) plans[date] = rec;
    else delete plans[date];
  }
  state.plans = plans;
  if (!quiet) emit();
  await safe(() => idb.put('kv', 'plans', plans));
}

export async function updateDay(patch) {
  state.day = { ...state.day, ...patch };
  emit();
  await safe(() => idb.put('kv', 'day', state.day));
}

export async function learn(ev) {
  const byId = Object.fromEntries(state.items.map((i) => [i.id, i]));
  state.memory = learnMemory(state.memory, ev, byId);
  emit();
  await safe(() => idb.put('kv', 'memory', state.memory));
}

/* ---------------- Envies d'achat ---------------- */

export async function saveWish(w) {
  const rec = { createdAt: Date.now(), ...w, id: w.id || uid(), updatedAt: Date.now() };
  await safe(() => idb.put('wishlist', rec.id, rec));
  state.wishlist = [rec, ...state.wishlist.filter((x) => x.id !== rec.id)].sort(byCreated);
  emit();
  return rec;
}

export async function deleteWish(id) {
  const w = state.wishlist.find((x) => x.id === id);
  if (w?.photo) await deleteImage(w.photo);
  await safe(() => idb.del('wishlist', id));
  state.wishlist = state.wishlist.filter((x) => x.id !== id);
  emit();
}

/* ---------------- Réglages & profil ---------------- */

export async function updateSettings(patch) {
  state.settings = merge(state.settings, patch);
  emit();
  await safe(() => idb.put('kv', 'settings', state.settings));
}

export async function updateProfile(patch) {
  state.profile = { ...state.profile, ...patch };
  emit();
  await safe(() => idb.put('kv', 'profile', state.profile));
}

/* ---------------- Météo ---------------- */

const locKey = (l) => (l ? `${l.lat.toFixed(2)},${l.lon.toFixed(2)}` : '');

export async function refreshWeather({ force = false } = {}) {
  const loc = state.settings.location;
  const w = state.weather;
  if (!loc) return w;
  // (une météo enregistrée avant l'ajout de la semaine est reprise, pour préparer les prochains jours)
  const fresh = w && !w.manual && 'days' in w && w.loc === locKey(loc) && Date.now() - w.at < 30 * 60 * 1000;
  if (fresh && !force) return w;
  const nw = await fetchWeather(loc.lat, loc.lon);
  nw.loc = locKey(loc);
  nw.place = loc.name;
  state.weather = nw;
  emit();
  await safe(() => idb.put('kv', 'weather', nw));
  return nw;
}

export async function setWeather(w) {
  state.weather = w;
  emit();
  await safe(() => idb.put('kv', 'weather', w));
}

/* ---------------- Notifications internes ---------------- */

let toastTimer;
export function toast(text, opts = {}) {
  clearTimeout(toastTimer);
  state.toast = { id: uid(), text, icon: opts.icon || 'check', tone: opts.tone || 'default' };
  emit();
  toastTimer = setTimeout(() => {
    state.toast = null;
    emit();
  }, opts.duration || 2600);
}

/* ---------------- Sauvegarde ---------------- */

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function b64ToBuf(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes.buffer;
}

export async function exportAll() {
  // les versions « sans ombre » des modèles (clean:…) se recréent toutes seules : inutile de les sauvegarder
  const images = (await idb.getAllEntries('images')).filter(([id]) => !String(id).startsWith('clean:'));
  return {
    app: 'dressing',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: state.items,
    outfits: state.outfits,
    wishlist: state.wishlist,
    settings: state.settings,
    profile: state.profile,
    memory: state.memory,
    images: images.map(([id, rec]) => ({ id, type: rec.type, data: bufToB64(rec.data) })),
  };
}

/**
 * Uniquement les photos studio, réparties en petits fichiers (15 Mo au plus) faciles à envoyer.
 * Chaque fichier est un pack de photos complet : il peut être remis dans l'app tel quel.
 * Rien d'autre n'en sort : ni journal, ni réglages, ni clés. Renvoie [{ name, blob, count }].
 */
export async function exportShots(max = 15e6) {
  const list = [];
  for (const it of state.items) {
    if (it.demo || !EXPORT_KEYS.some((k) => it[k])) continue;
    const images = {};
    for (const k of EXPORT_KEYS) {
      const rec = it[k] && (await idb.get('images', it[k]));
      if (rec) images[k] = { type: rec.type, data: bufToB64(rec.data) };
    }
    if (!images.shot && !images.shotCut) continue;
    const shot = { match: { id: it.id, name: it.name, category: it.category }, label: it.name, ...(it.shotH ? { h: it.shotH } : {}), images };
    list.push({ shot, size: Object.values(images).reduce((n, im) => n + im.data.length, 400) });
  }
  const parts = splitBySize(list, max);
  return parts.map((part, i) => ({
    name: parts.length > 1 ? `dressing-photos-${i + 1}-sur-${parts.length}.json` : 'dressing-photos.json',
    count: part.length,
    blob: new Blob([JSON.stringify({ app: 'dressing', kind: 'photos', version: 1, shots: part.map((el) => el.shot) })], { type: 'application/json' }),
  }));
}

export async function importAll(data) {
  if (!data || data.app !== 'dressing' || !Array.isArray(data.items)) throw new Error("Ce fichier n'est pas une sauvegarde Dressing.");
  for (const s of idb.STORES) await idb.clear(s);
  await idb.putMany('items', data.items.map((i) => [i.id, i]));
  await idb.putMany('outfits', (data.outfits || []).map((o) => [o.id, o]));
  await idb.putMany('wishlist', (data.wishlist || []).map((w) => [w.id, w]));
  await idb.putMany('images', (data.images || []).map((im) => [im.id, { type: im.type, data: b64ToBuf(im.data) }]));
  // une sauvegarde d'avant les thèmes garde le thème choisi sur cet appareil
  const settings = merge({ ...DEFAULT_SETTINGS, theme: state.settings.theme || DEFAULT_SETTINGS.theme }, data.settings);
  delete settings.ai;
  await idb.put('kv', 'settings', settings);
  await idb.put('kv', 'profile', merge(DEFAULT_PROFILE, data.profile));
  await idb.put('kv', 'memory', data.memory || emptyMemory());
  urlCache.clear();
  await init();
}

/**
 * Ajoute un pack de photos studio (voir shots.js) sans rien effacer : chaque photo va sur sa pièce,
 * et les pièces du pack absentes du dressing sont créées. Renvoie { updated, added, lost }.
 */
export async function importShots(data) {
  if (!isPack(data)) throw new Error("Ce fichier n'est pas un pack de photos Dressing.");
  const plan = packPlan(state.items, data);
  // tout est écrit d'un coup : rapide, et jamais une pièce qui pointe vers une image absente
  const images = [];
  const todo = [];
  for (const { shot, item } of [...plan.update, ...plan.add]) {
    const patch = {};
    for (const k of SHOT_KEYS) {
      const im = shot.images?.[k];
      if (!im) continue;
      patch[k] = uid();
      images.push([patch[k], { type: im.type, data: b64ToBuf(im.data) }]);
    }
    todo.push({ base: item || newItem(shot.add), patch: onlyModels([shot]) ? patch : { ...patch, shotH: shot.h || null } });
  }
  await idb.putMany('images', images);
  // les images ont pris un moment : on repart de la fiche du moment (un modèle 3D a pu être refait entre-temps)
  const now = new Map(state.items.map((i) => [i.id, i]));
  const old = [];
  const recs = todo.map(({ base, patch }) => {
    const cur = now.get(base.id) || base;
    for (const k of SHOT_KEYS) if (patch[k] && cur[k]) old.push(cur[k]);
    return { ...withOccasions(cur), ...patch, updatedAt: Date.now() };
  });
  // les modèles 3D remplacent les anciens films : ils n'ont plus à peser dans l'app ni dans la sauvegarde
  const ids = new Set(recs.map((r) => r.id));
  if (recs.some((r) => r.model)) {
    recs.push(...state.items.filter((i) => !ids.has(i.id) && OLD_KEYS.some((k) => i[k])).map((i) => ({ ...i })));
    for (const r of recs) for (const k of OLD_KEYS) if (r[k]) { old.push(r[k]); delete r[k]; }
    recs.forEach((r) => ids.add(r.id));
  }
  state.items = [...recs, ...state.items.filter((i) => !ids.has(i.id))].sort(byCreated);
  await idb.putMany('items', recs.map((r) => [r.id, r]));
  for (const id of old) await deleteImage(id);
  if (plan.update.length + plan.add.length && !onlyModels(data.shots)) await updateSettings({ visual: 'shot' });
  return { updated: plan.update.length, added: plan.add.map((m) => m.shot.add.name), lost: plan.lost.map((m) => m.shot.label || m.shot.match?.name || 'Photo') };
}

export async function resetAll() {
  for (const s of idb.STORES) await idb.clear(s);
  urlCache.clear();
  state.items = [];
  state.outfits = [];
  state.wishlist = [];
  state.settings = structuredClone(DEFAULT_SETTINGS);
  state.profile = structuredClone(DEFAULT_PROFILE);
  state.memory = emptyMemory();
  state.weather = null;
  state.day = freshDay(dayKey());
  emit();
}
