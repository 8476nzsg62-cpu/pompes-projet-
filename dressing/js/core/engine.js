// Le « cerveau » local : propose des tenues selon la météo, l'occasion, tes goûts et ce que tu as porté.
// Il fonctionne sans IA ni connexion. Quand l'IA est activée, il lui fournit aussi des pistes.

import { wearTips } from './wear.js';
import { typeInfo, OCC, fearsRain } from './taxonomy.js';
import { harmony, harmonyFromInfos, colorInfo } from './colors.js';
import { styleAnalysis } from './style.js';
import { rng, hashString, daysBetween, clamp, addDays, dayKey } from './util.js';
import { seasonOf, paletteFit, nearFace } from './colorimetry.js';
import { fitPenalty } from './morpho.js';
import { drapeScore } from './drape.js';
import { dragsOnFloor } from './hem.js';

export const CORE_SLOTS = ['outer', 'knit', 'top', 'dress', 'bottom', 'shoes'];

export function emptyMemory() {
  return { item: {}, pair: {}, color: {}, style: {}, events: [] };
}

const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

function allPairs(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push(pairKey(ids[i], ids[j]));
  return out;
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};

export const wOf = (it) => it.warmth ?? typeInfo(it.type, it.category).warmth ?? 2;
export const fOf = (it) => it.formality ?? typeInfo(it.type, it.category).formality ?? 2;
export const shapeOf = (it) => typeInfo(it.type, it.category).shape;

export function warmthTarget(t) {
  return clamp((24 - t) * 0.34 + 1, 0.8, 12);
}

export const MID_OUTER_SHAPES = ['blazer', 'overshirt'];
/** Blazer ou surchemise : une veste fine qui peut aussi se glisser sous un manteau. */
export const isMidOuter = (it) => it?.category === 'outer' && MID_OUTER_SHAPES.includes(typeInfo(it.type, 'outer').shape);
/**
 * Se met sous un manteau ? Ton choix sur la fiche (underOk), sinon d'après la chaleur :
 * une surchemise épaisse (chaleur 4 ou plus) est une vraie veste, jamais une couche du dessous.
 */
export const canLayerUnder = (it) => isMidOuter(it) && (it.underOk ?? wOf(it) <= 3);
/** Pièces portables en couche intermédiaire : pulls, mais aussi blazer ou surchemise fine sous un manteau. */
export const isMidLayer = (it) => it.category === 'knit' || canLayerUnder(it);
const COVER_SHAPES = ['coat', 'parka', 'puffer'];
const NO_COVER = /^(Doudoune légère|Coupe-vent)$/;
/**
 * Un blazer ou une surchemise sous ce vêtement, ça marche ? Seulement sous un vrai manteau
 * (manteau, caban, trench, parka, doudoune) : sous un blouson, une veste en jean ou un
 * coupe-vent, ça fait deux vestes l'une sur l'autre, et la surchemise dépasse en bas.
 */
export const coversMid = (outer) => !!outer && !isMidOuter(outer) && COVER_SHAPES.includes(shapeOf(outer)) && !NO_COVER.test(outer.type || '') && wOf(outer) >= 3;
export const NEEDS_TOP_UNDER = ['cardigan', 'vest'];

/** Réponses du questionnaire du profil (voir questions.js). */
const answersOf = (prefs) => prefs?.answers || {};

// Ta saison de colorimétrie (calculée une fois par profil).
const SEASON_CACHE = new WeakMap();
export function paletteOf(prefs) {
  if (!prefs || typeof prefs !== 'object') return null;
  if (!SEASON_CACHE.has(prefs)) SEASON_CACHE.set(prefs, seasonOf(prefs));
  return SEASON_CACHE.get(prefs);
}

/**
 * Décalage de température ressentie selon toi : frileux ou pas, et ton moyen de transport
 * (à vélo on a plus froid, en voiture on est moins exposé).
 */
export function thermalOffset(prefs) {
  const a = answersOf(prefs);
  return (a.thermal === 'cold' ? -2.5 : a.thermal === 'warm' ? 2.5 : 0) + (a.commute === 'bike' ? -1.5 : a.commute === 'car' ? 1.5 : 0);
}

export function weatherPlan(w, prefs) {
  const a = answersOf(prefs);
  const realT = w ? w.dressTemp : 16;
  const t = w ? realT + thermalOffset(prefs) : realT;
  return {
    t,
    realT,
    thermal: a.thermal || '',
    rainW: a.commute === 'car' ? 0.5 : a.commute === 'bike' ? 1.4 : 1,
    whiteRain: a.shoesRain === 'avoid',
    target: warmthTarget(t),
    rain: !!w?.rain,
    rainProb: w?.rainProb ?? 0,
    snow: !!w?.snow,
    wind: w?.wind ?? 0,
    sunny: w ? ['clear', 'partly'].includes(w.daySky) && !w.rain : false,
    uv: w?.uv ?? 0,
    hot: t >= 24,
    cold: t <= 6,
    veryCold: t <= 1,
    swing: w && w.max != null && w.min != null ? w.max - w.min : 0,
    known: !!w,
  };
}

/**
 * À ce ressenti ou en dessous (en °, celui affiché dans la tenue), la tenue proposée a toujours
 * une veste ou un manteau. Réglable dans le profil (« Veste ou manteau d'office »).
 */
export const OUTER_BELOW = 15;
export const outerBelow = (prefs) => (Number.isFinite(prefs?.outerBelow) ? prefs.outerBelow : OUTER_BELOW);
export const needsOuter = (P, prefs) => !!P?.known && Math.round(P.realT ?? P.t) <= outerBelow(prefs);

/**
 * Pull ou sweat d'office : à 12° ressentis ou moins, et jusqu'à 15° en hiver. Une surchemise épaisse
 * ne le remplace pas : une fois la veste enlevée, il ne reste que la chemise.
 * Jamais pour le sport ni une cérémonie ; plus bas (8°) si tu préfères peu de couches.
 */
export const KNIT_BELOW = { all: 12, winter: 15, min: 8 };
export function needsKnit(P, ctx = {}) {
  if (!P?.known || ['sport', 'event'].includes(ctx.occasion)) return false;
  const month = Number(String(ctx.date || '').slice(5, 7));
  const winter = ctx.season ? ctx.season === 'hiver' : [12, 1, 2].includes(month);
  const max = answersOf(ctx.prefs).layers === 'min' ? KNIT_BELOW.min : winter ? KNIT_BELOW.winter : KNIT_BELOW.all;
  return Math.round(P.realT ?? P.t) <= max;
}

/** Pièces qu'on peut remettre le lendemain : vestes et manteaux, chaussures, accessoires. */
export const REPEAT_OK = ['outer', 'shoes', 'accessory'];
export const canRepeat = (it) => !it || REPEAT_OK.includes(it.category);

/**
 * Vêtements à ne pas remettre à cette date : ceux portés la veille (et, pour un jour passé que tu
 * notes après coup, ceux du lendemain). Vestes, chaussures et accessoires ne comptent pas.
 * Renvoie une Map id → 'prev' (porté la veille) | 'next' (porté le lendemain).
 */
export function repeatBlocks(history, date, items) {
  const out = new Map();
  if (!date) return out;
  const byId = Array.isArray(items) ? Object.fromEntries(items.map((i) => [i.id, i])) : items || {};
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  for (const o of history || []) {
    if (o.status !== 'worn' || (o.date !== prev && o.date !== next)) continue;
    const which = o.date === prev ? 'prev' : 'next';
    for (const id of o.ids || []) {
      const it = byId[id];
      if (!it || canRepeat(it)) continue;
      if (!out.has(id) || which === 'prev') out.set(id, which);
    }
  }
  return out;
}

/** Une même veste (ou manteau) : pas plus de 2 fois sur 7 jours glissants. */
export const OUTER_PER_WEEK = 2;
export const outerCap = (prefs) => prefs?.outerPerWeek || OUTER_PER_WEEK;

/** Nombre de ports de chaque veste ou manteau sur les 6 jours qui précèdent la date. */
export function weekWearMap(history, date, items) {
  const map = {};
  if (!date) return map;
  const byId = Array.isArray(items) ? Object.fromEntries(items.map((i) => [i.id, i])) : items || {};
  const from = addDays(date, -6);
  for (const o of history || []) {
    if (o.status !== 'worn' || !o.date || o.date < from || o.date >= date) continue;
    for (const id of new Set(o.ids || [])) if (byId[id]?.category === 'outer') map[id] = (map[id] || 0) + 1;
  }
  return map;
}

/**
 * Lessive des blancs : chaque vêtement blanc (haut, pull, bas, robe) ne revient qu'une fois par
 * semaine, le temps d'une machine de blanc. Rien n'est affiché : la pièce n'est simplement pas proposée.
 */
export const WHITE_WASH_DAYS = 7;
const WASH_CATS = new Set(['top', 'knit', 'bottom', 'dress']);
export const isWhiteWash = (it) => !!it && WASH_CATS.has(it.category) && ciOf(it)?.name === 'Blanc';

/** Vêtements blancs encore au sale à cette date : portés moins de 7 jours avant (ou après, pour un jour passé). */
export function laundryBlocks(history, date, items, prefs) {
  const out = new Set();
  const days = prefs?.whiteWashDays ?? WHITE_WASH_DAYS;
  if (!date || !days) return out;
  const byId = Array.isArray(items) ? Object.fromEntries(items.map((i) => [i.id, i])) : items || {};
  for (const o of history || []) {
    if (o.status !== 'worn' || !o.date || o.date === date) continue;
    if (Math.abs(daysBetween(o.date, date)) >= days) continue;
    for (const id of o.ids || []) if (isWhiteWash(byId[id])) out.add(id);
  }
  return out;
}

/**
 * Tes étoiles (« Coup de cœur ») règlent la fréquence de port. Après un port, une pièce se repose
 * plus ou moins longtemps selon ses étoiles, et sur 30 jours chaque pièce vise une part des ports
 * de sa catégorie : 5 ★ revient à peu près deux fois plus souvent que 3 ★, 1 ★ deux fois moins.
 */
export const STAR_REST = { 1: 2.4, 2: 1.6, 3: 1, 4: 0.75, 5: 0.55 };
export const starsOf = (it) => clamp(Math.round(it?.rating ?? 3), 1, 5);
export const restOf = (it) => STAR_REST[starsOf(it)];
export const FREQ_DAYS = 30;

/**
 * Écart de chaque pièce à sa part de ports visée sur les 30 jours qui précèdent la date :
 * positif, elle sort plus que ses étoiles ne le demandent ; négatif, moins. Pièces de saison
 * (et toutes celles portées sur la période), rien tant qu'une catégorie a moins de 3 ports.
 */
export function freqGapMap(history, date, items, season, fits = () => true) {
  const out = {};
  if (!date) return out;
  const all = (items || []).filter((i) => (i.status || 'active') === 'active' && i.category !== 'accessory');
  const byId = Object.fromEntries(all.map((i) => [i.id, i]));
  const from = addDays(date, -FREQ_DAYS);
  const cnt = {};
  for (const o of history || []) {
    if (o.status !== 'worn' || !o.date || o.date < from || o.date >= date) continue;
    for (const id of new Set(o.ids || [])) if (byId[id]) cnt[id] = (cnt[id] || 0) + 1;
  }
  // pièces de saison qui vont avec l'occasion, plus toutes celles réellement portées sur la période
  const act = all.filter((i) => cnt[i.id] || ((!season || !i.seasons?.length || i.seasons.includes(season)) && fits(i)));
  const groups = {};
  for (const it of act) (groups[it.category] ||= []).push(it);
  for (const list of Object.values(groups)) {
    const total = list.reduce((n, i) => n + (cnt[i.id] || 0), 0);
    if (total < 3 || list.length < 2) continue;
    const wsum = list.reduce((n, i) => n + 1 / restOf(i), 0);
    for (const it of list) out[it.id] = (cnt[it.id] || 0) - (total / restOf(it)) / wsum;
  }
  return out;
}

/** Coup de pouce (ou frein) des étoiles sur la tenue : préférence, puis écart à la fréquence visée. */
export function starPull(it, ctx) {
  const g = ctx?.freqGap?.[it.id] || 0;
  const k = it.category === 'shoes' ? 0.2 : it.category === 'outer' ? 0.35 : 0.4;
  // trop portée : freinée nettement ; pas assez : un petit coup de pouce (sans forcer une pièce mal adaptée)
  const n = starsOf(it);
  const over = Math.min(g, 4);
  let f = g > 0 ? -over * (1 + over / 3) * k : -Math.max(g, -2) * k * 0.3;
  // à 3 ★ (la note par défaut), le moteur garde davantage la main
  if (n === 3) f *= 0.6;
  return (n - 3) * 0.1 + f;
}

/**
 * Rotation : une pièce portée dans les 7 derniers jours est nettement moins proposée, d'autant moins
 * que le port est récent ou répété. Le frein s'efface jour après jour, et disparaît au bout d'une semaine.
 */
export const WEEK_REST_DAYS = 7;
export const WEEK_REST = { top: 0.8, knit: 1, dress: 0.8, bottom: 0.8, outer: 0.7, shoes: 0.6, accessory: 0.3 };
export function weekRestMap(history, date) {
  const out = {};
  if (!date) return out;
  for (const o of history || []) {
    if (o.status !== 'worn' || !o.date) continue;
    const n = daysBetween(o.date, date);
    if (n < 1 || n >= WEEK_REST_DAYS) continue;
    // 1 la veille, puis dégressif jusqu'à 0 au 7e jour ; plusieurs ports dans la semaine s'ajoutent
    for (const id of new Set(o.ids || [])) out[id] = (out[id] || 0) + (WEEK_REST_DAYS - n) / (WEEK_REST_DAYS - 1);
  }
  return out;
}
const restPull = (it, week) => {
  const w = week?.[it.id] || 0;
  return w ? -(WEEK_REST[it.category] ?? 0.4) * Math.min(w, 2.2) * Math.sqrt(restOf(it)) : 0;
};
/**
 * La rotation ne joue qu'entre pièces qui conviennent ce jour-là : si tes trois jeans ont tous servi,
 * le moins récent est libre, plutôt que de sortir un pantalon en lin par 5°.
 */
function weekBaseMap(ctx, week) {
  const P = weatherPlan(ctx.weather, ctx.prefs);
  const occ = occOf(ctx);
  const base = {};
  for (const it of ctx.items || []) {
    if ((it.status || 'active') !== 'active' || weatherItemFit(it, P) < -0.25 || occasionFit(it, occ) < 0) continue;
    if (ctx.season && it.seasons?.length && !it.seasons.includes(ctx.season)) continue;
    const v = restPull(it, week);
    if (base[it.category] == null || v > base[it.category]) base[it.category] = v;
  }
  return base;
}
/** Frein de rotation d'une pièce : 0 si elle n'a pas été portée de la semaine, adouci par ses étoiles. */
export function weekPull(it, ctx) {
  return Math.min(0, restPull(it, ctx?.weekRest) - (ctx?.weekBase?.[it.category] || 0));
}

const withWeek = (ctx) => {
  if (!ctx.outerWeek) ctx = { ...ctx, outerWeek: weekWearMap(ctx.history, ctx.date, ctx.items) };
  if (!ctx.weekRest) {
    const weekRest = weekRestMap(ctx.history, ctx.date);
    ctx = { ...ctx, weekRest, weekBase: weekBaseMap(ctx, weekRest) };
  }
  if (!ctx.freqGap) {
    // la part visée se partage entre les pièces qui vont avec l'occasion (pas de derbies pour un jean du dimanche)
    const occ = occOf(ctx);
    ctx = { ...ctx, freqGap: freqGapMap(ctx.history, ctx.date, ctx.items, ctx.season, (i) => occasionFit(i, occ) > 0) };
  }
  return ctx;
};

/** Libellé court d'un blocage (la pièce) : « Portée hier », « Portée la veille », « Portée le lendemain ». */
export function blockLabel(kind, isToday = true) {
  return kind === 'next' ? 'Portée le lendemain' : isToday ? 'Portée hier' : 'Portée la veille';
}

/** Dernière date de port de chaque pièce. */
export function lastWornMap(history) {
  const map = {};
  for (const o of history || []) {
    if (o.status !== 'worn') continue;
    for (const id of o.ids || []) if (!map[id] || map[id] < o.date) map[id] = o.date;
  }
  return map;
}

export function wearCountMap(history) {
  const map = {};
  for (const o of history || []) {
    if (o.status !== 'worn') continue;
    for (const id of o.ids || []) map[id] = (map[id] || 0) + 1;
  }
  return map;
}

const CI_CACHE = new WeakMap();
function ciOf(item) {
  if (!item.colors?.[0]) return null;
  let v = CI_CACHE.get(item);
  if (!v) {
    v = colorInfo(item.colors[0]);
    CI_CACHE.set(item, v);
  }
  return v;
}

// Ton code vestimentaire au bureau (questionnaire) remplace la norme « bureau » par défaut.
const WORK_DRESS = { casual: { lo: 1, hi: 3, target: 2.4 }, smart: { lo: 2, hi: 4, target: 2.8 }, formal: { lo: 3, hi: 5, target: 3.8 } };
export function occOf(ctx) {
  const o = OCC[ctx.occasion] || OCC.casual;
  const wd = answersOf(ctx.prefs).workDress;
  return o.id === 'work' && WORK_DRESS[wd] ? { ...o, ...WORK_DRESS[wd] } : o;
}

/*
 * Le caractère de chaque occasion, au-delà du niveau d'élégance. Avec un dressing surtout
 * décontracté, l'élégance seule donne presque la même tenue partout : ici, chaque occasion a
 * ses pièces, ses chaussures et ses couleurs.
 * - Décontracté : week-end, détente. Sweat, t-shirt, jean, baskets, blouson.
 * - Cours : pratique et confortable toute la journée, assis, sac sur le dos. Sweat, pull,
 *   jean, baskets, veste de pluie ou manteau ; ni chemise fragile ni chaussures de ville.
 * - Bureau : casual chic, même quand le code est décontracté. Chemise, polo, pull fin,
 *   surchemise, pantalon ou jean net ; pas de sweat à capuche, rien de sportif ni de délavé.
 * - Rendez-vous : tes plus belles pièces, nettes et ajustées, couleurs profondes.
 * - Soirée : sombre et affûté, veste en cuir, jean noir, col roulé.
 * - Réunion importante, cérémonie : tailleur, chemise, chaussures de ville.
 * - Maison, voyage : le confort d'abord.
 */
const txtOf = (it) => `${it.type || ''} ${it.name || ''}`.toLowerCase();
function traitsOf(it) {
  const sh = shapeOf(it);
  const t = txtOf(it);
  const info = typeInfo(it.type, it.category);
  const styles = it.styles || [];
  const l = ciOf(it)?.l;
  const knit = it.category === 'knit';
  return {
    sh,
    tee: ['tshirt', 'longsleeve', 'tank'].includes(sh),
    shirt: sh === 'shirt' || sh === 'blouse',
    polo: sh === 'polo',
    hoodie: sh === 'hoodie' || (knit && /hoodie|à capuche/.test(t)),
    sweat: knit && /\bsweat|polaire/.test(t) && sh !== 'hoodie',
    fineKnit: knit && !/\bsweat|polaire|hoodie|capuche/.test(t) && ['sweater', 'turtleneck', 'cardigan', 'vest'].includes(sh),
    turtle: sh === 'turtleneck',
    jeans: sh === 'jeans',
    trousers: ['pants', 'widepants'].includes(sh),
    suit: /costume|tailleur/.test(t) || fOf(it) >= 5,
    relaxedBottom: ['joggers', 'cargo', 'shorts', 'leggings'].includes(sh),
    sneaker: sh === 'sneaker',
    runner: sh === 'runner',
    cityShoe: ['derby', 'loafer'].includes(sh),
    boot: ['boot', 'tallboot'].includes(sh),
    leather: /cuir/.test(t) && it.category === 'outer',
    denimJacket: /veste en jean/.test(t),
    overshirt: sh === 'overshirt',
    blazer: sh === 'blazer',
    practical: ['raincoat', 'parka', 'puffer'].includes(sh) || (sh === 'coat' && /capuche/.test(t)),
    windbreaker: sh === 'raincoat' && !/trench/.test(t),
    sporty: !!info.sport || styles.includes('Sportswear'),
    street: styles.includes('Streetwear'),
    faded: /délav|washed|usé|destroy/.test(t),
    dark: l != null && l < 0.3,
    light: l != null && l > 0.82,
    comfort: it.comfort || 0,
  };
}

/** Affinité d'une pièce avec l'occasion, de -1,5 (à éviter) à +1 (typique). */
export function occAffinity(it, occId) {
  if (it.category === 'accessory') return 0;
  const x = traitsOf(it);
  const c = it.category;
  let a = 0;
  const comfy = x.comfort ? (x.comfort - 3) * 0.12 : 0;
  switch (occId) {
    case 'casual':
      if (x.sweat || x.hoodie) a += 0.45;
      if (x.tee) a += 0.35;
      if (x.polo) a += 0.15;
      if (x.shirt) a -= 0.15;
      if (x.jeans) a += 0.35;
      if (x.relaxedBottom) a += 0.15;
      if (x.trousers) a -= 0.1;
      if (x.sneaker) a += 0.35;
      // le week-end, on ose : veste en jean ou en cuir, baskets vintage, streetwear
      if (x.denimJacket || x.leather) a += 0.4;
      else if (x.overshirt || (c === 'outer' && x.sh === 'jacket')) a += 0.15;
      if (x.practical && !x.windbreaker) a -= 0.1;
      if (x.street || (it.styles || []).includes('Vintage')) a += 0.15;
      if (x.suit || x.blazer) a -= 0.8;
      if (x.cityShoe) a -= 0.6;
      a += comfy;
      break;
    case 'school':
      if (x.sweat || x.hoodie) a += 0.6;
      if (x.fineKnit) a += 0.15;
      if (x.tee) a += 0.3;
      if (x.shirt) a -= 0.35;
      if (x.jeans) a += 0.4;
      if (x.relaxedBottom) a += 0.2;
      if (x.trousers) a -= 0.25;
      if (x.sneaker || x.runner) a += 0.45;
      if (x.cityShoe) a -= 0.9;
      // une veste qui protège et qu'on pose sur la chaise ; rien de fragile
      if (x.practical) a += 0.6;
      if (x.leather || x.denimJacket) a -= 0.3;
      if (x.street) a += 0.1;
      if (x.light && c === 'bottom') a -= 0.15;
      if (x.suit || x.blazer) a -= 0.9;
      if (it.category === 'outer' && x.light) a -= 0.15;
      a += comfy * 1.5;
      break;
    case 'work':
      if (x.shirt) a += 0.6;
      if (x.polo) a += 0.4;
      if (x.fineKnit) a += 0.5;
      if (x.sweat) a -= /col polo|zip/.test(txtOf(it)) ? 0.05 : 0.35;
      if (x.hoodie) a -= 0.9;
      if (x.tee) a -= 0.25;
      if (x.trousers && !x.suit) a += 0.45;
      if (x.jeans) a += x.faded ? -0.35 : x.dark ? 0.1 : -0.1;
      if (x.relaxedBottom) a -= 0.6;
      if (x.cityShoe) a += 0.35;
      if (x.sneaker) a += x.light || x.dark ? 0.05 : -0.1;
      if (x.runner) a -= 0.6;
      if (x.overshirt || x.blazer) a += 0.4;
      if (c === 'outer' && x.sh === 'jacket' && !x.leather && !x.denimJacket) a += 0.25;
      if (x.denimJacket) a -= 0.3;
      if (x.windbreaker) a -= 0.25;
      if (x.street) a -= 0.3;
      if (x.faded && !x.jeans) a -= 0.25;
      break;
    case 'date':
      a += (starsOf(it) - 3) * 0.2;
      if (x.shirt) a += 0.4;
      if (x.polo) a += 0.2;
      if (x.fineKnit) a += 0.45;
      if (x.turtle) a += 0.2;
      if (x.sweat) a -= 0.4;
      if (x.hoodie) a -= 0.9;
      if (x.jeans) a += x.faded ? -0.3 : x.dark ? 0.3 : 0;
      if (x.trousers && !x.suit) a += 0.3;
      if (x.relaxedBottom) a -= 0.6;
      if (x.leather) a += 0.5;
      if (x.overshirt) a += 0.2;
      if (x.windbreaker) a -= 0.6;
      if (x.cityShoe || x.boot) a += 0.3;
      if (x.runner) a -= 0.6;
      if (x.dark && c !== 'shoes') a += 0.12;
      break;
    case 'evening':
      if (c !== 'shoes' && c !== 'top') a += x.dark ? 0.35 : x.light ? -0.25 : 0;
      if (x.leather) a += 0.6;
      if (x.turtle) a += 0.4;
      if (x.fineKnit) a += 0.2;
      if (x.shirt) a += 0.25;
      if (x.sweat) a -= 0.45;
      if (x.hoodie) a -= 0.8;
      if (x.jeans) a += x.dark ? 0.35 : x.faded ? -0.3 : -0.1;
      if (x.relaxedBottom) a -= 0.6;
      if (x.cityShoe || x.boot) a += 0.35;
      if (x.runner) a -= 0.6;
      if (x.windbreaker) a -= 0.6;
      if (x.denimJacket) a -= 0.2;
      break;
    case 'meeting':
    case 'event': {
      const k = occId === 'event' ? 1.25 : 1;
      if (x.shirt) a += 0.6 * k;
      if (x.blazer) a += 0.8 * k;
      if (x.suit) a += 0.6 * k;
      if (x.trousers && !x.suit) a += 0.3;
      if (x.fineKnit) a += 0.3;
      if (x.cityShoe) a += 0.7 * k;
      if (x.tee) a -= 0.6 * k;
      if (x.sweat) a -= 0.8 * k;
      if (x.hoodie) a -= 1.2;
      if (x.jeans) a -= 0.5 * k;
      if (x.sneaker || x.runner) a -= 0.6 * k;
      if (x.windbreaker || x.denimJacket) a -= 0.7;
      break;
    }
    case 'home':
      if (x.sweat || x.hoodie || x.tee || x.relaxedBottom) a += 0.5;
      if (x.shirt || x.trousers || x.cityShoe) a -= 0.4;
      a += comfy * 1.5;
      break;
    case 'travel':
      if (x.sweat || x.hoodie || x.fineKnit) a += 0.35;
      if (x.jeans || x.relaxedBottom) a += 0.25;
      if (x.sneaker || x.runner) a += 0.4;
      if (x.practical) a += 0.3;
      if (x.shirt) a -= 0.2;
      if (x.cityShoe || x.suit) a -= 0.6;
      a += comfy * 1.5;
      break;
    default:
  }
  return clamp(a, -1.5, 1);
}

/** Règles d'ensemble propres à l'occasion (t-shirt seul au bureau, tenue trop habillée pour les cours…). */
function occCombo(c, occId) {
  let s = 0;
  const T = (it) => (it ? traitsOf(it) : {});
  const top = T(c.top);
  const knit = T(c.knit);
  const visTee = top.tee && !c.knit;
  const collarOrFine = top.shirt || top.polo || knit.fineKnit || knit.turtle;
  if (['work', 'date', 'meeting', 'event'].includes(occId)) {
    if (visTee) s -= occId === 'meeting' || occId === 'event' ? 0.8 : 0.35;
    if (collarOrFine) s += 0.25;
    // en réunion ou en cérémonie, la chemise est attendue
    if ((occId === 'meeting' || occId === 'event') && top.shirt) s += 0.35;
  }
  if (occId === 'evening') {
    const vis = [c.outer, c.knit || c.top, c.bottom].filter(Boolean);
    const dark = vis.filter((p) => T(p).dark).length;
    s += (dark / Math.max(1, vis.length) - 0.4) * 0.8;
  }
  if (occId === 'casual' || occId === 'school' || occId === 'home' || occId === 'travel') {
    const dressy = [top.shirt, knit.fineKnit, T(c.bottom).trousers, T(c.shoes).cityShoe].filter(Boolean).length;
    if (dressy >= 3) s -= 0.3;
    if (occId === 'school' && top.shirt && knit.fineKnit) s -= 0.15;
  }
  return s;
}

/** Coupe d'une pièce : 'slim', 'straight' ou 'wide' (d'après la coupe notée, sinon le nom). */
export function fitClass(it) {
  const f = (it.fit || '').toLowerCase();
  if (f === 'ajustée') return 'slim';
  if (f === 'ample' || f === 'oversize') return 'wide';
  if (f === 'droite') return 'straight';
  const n = `${it.name || ''} ${it.type || ''}`.toLowerCase();
  if (/\b(slim|skinny|ajust)/.test(n)) return 'slim';
  if (/\b(large|wide|baggy|ample|oversize|loose|relaxed|cargo|carpenter)/.test(n)) return 'wide';
  if (/\b(droit|straight|regular)/.test(n)) return 'straight';
  return null;
}
const FIT_WANT = { fitted: 'slim', regular: 'straight', loose: 'wide', slim: 'slim', straight: 'straight', wide: 'wide' };
function fitPref(it, want) {
  const cls = fitClass(it);
  const w = FIT_WANT[want];
  if (!cls || !w) return 0;
  if (cls === w) return 0.2;
  return (cls === 'slim' && w === 'wide') || (cls === 'wide' && w === 'slim') ? -0.25 : -0.05;
}

// Vestes et chaussures peuvent revenir le lendemain : la météo compte plus que la variété pour elles.
const FRESH_WEIGHT = { top: 1, knit: 0.8, dress: 1, bottom: 0.65, outer: 0.3, shoes: 0.2, accessory: 0.25 };

export function occasionFit(item, occ) {
  const f = fOf(item);
  let s = 0;
  if (f < occ.lo) s -= 0.5 * Math.pow(occ.lo - f, 1.2);
  else if (f > occ.hi) s -= occ.dressy ? 0 : 0.45 * Math.pow(f - occ.hi, 1.2);
  else s += 0.35 - 0.12 * Math.abs(f - occ.target);
  if (item.occasions?.length) s += item.occasions.includes(occ.id) ? 0.3 : -0.06;
  const sporty = typeInfo(item.type, item.category).sport || (item.styles || []).includes('Sportswear');
  if (occ.sport) {
    if (item.category !== 'accessory') s += sporty ? 0.8 : -0.35;
  } else if (sporty && !['home', 'travel'].includes(occ.id)) {
    s -= 0.35;
  }
  return s;
}

export function weatherItemFit(item, P) {
  if (!P.known) return 0;
  let s = 0;
  const w = wOf(item);
  const shape = shapeOf(item);
  const cat = item.category;
  const isShort = ['shorts', 'skirt'].includes(shape);
  const linen = /\blin\b/i.test(item.material || '') || /\ben lin\b/i.test(item.name || '');
  if (cat === 'bottom') {
    if (isShort && P.t < 17) s -= 0.6 + (17 - P.t) * 0.08;
    if (isShort && P.t >= 24) s += 0.3;
    if (!isShort && P.t >= 28) s -= 0.25;
    // pantalon d'été (lin, ou que tu as noté très léger) quand il fait frais ; pantalon chaud en été
    if (!isShort && linen && P.t < 16) s -= 0.5 + (16 - P.t) * 0.08;
    else if (!isShort && w <= 1 && P.t < 12) s -= 0.3 + (12 - P.t) * 0.05;
    if (w >= 4 && P.t >= 22) s -= 0.4;
  }
  if (cat === 'top' && linen && P.t < 14) s -= 0.3 + (14 - P.t) * 0.04;
  // pull ou sweat très fin (chaleur notée 1) par temps froid ; gros pull quand il fait doux
  // « fin » se juge par rapport au type : un sweat noté 2 est fin (un sweat vaut 3), un cardigan noté 2 non
  const typeW = typeInfo(item.type, cat).warmth ?? 3;
  if (cat === 'knit' && w <= 1 && P.t <= 12) s -= 0.6 + (12 - P.t) * 0.08;
  else if (cat === 'knit' && w < typeW && w <= 2 && P.t <= 10) s -= 0.5 + (10 - P.t) * 0.08;
  if (cat === 'knit' && w >= 5 && P.t >= 15) s -= 0.4;
  if (cat === 'dress' && w <= 1 && P.t < 12) s -= 0.4;
  if (cat === 'shoes') {
    if (shape === 'sandal' && (P.t < 19 || P.rain)) s -= 1.2;
    if (shape === 'sandal' && P.t >= 25) s += 0.35;
    if (['boot', 'tallboot'].includes(shape) && (P.snow || P.t <= 4)) s += 0.35;
    if (['boot', 'tallboot'].includes(shape) && P.t >= 22) s -= 0.5;
    if (P.rain && fearsRain(item)) s -= 0.6;
    if (P.rain && shape === 'sneaker' && item.colors?.[0] && colorInfo(item.colors[0]).l > 0.85) s -= P.whiteRain ? 0.7 : 0.12;
  }
  if (cat === 'outer') {
    const rainOk = item.rainOk ?? typeInfo(item.type, cat).rain ?? false;
    if (P.rain) s += (rainOk ? 0.45 : fearsRain(item) ? -0.6 : -0.1) * (P.rainW ?? 1);
    if (P.wind >= 35 && w >= 3) s += 0.1;
  }
  if (cat === 'top' && P.hot && w >= 2) s -= 0.3;
  if (cat === 'knit' && P.t >= 21) s -= 0.7;
  else if (cat === 'knit' && P.t >= 18) s -= 0.3;
  if (P.rain && fearsRain(item) && cat !== 'shoes' && cat !== 'outer') s -= 0.2;
  if (P.hot && /lin|coton/i.test(item.material || '')) s += 0.08;
  return s;
}

function itemScore(item, ctx, P, lastWorn) {
  let s = 0;
  const prefs = ctx.prefs || {};
  const mem = ctx.memory || emptyMemory();
  s += ((item.rating ?? 3) - 3) * 0.22;
  s += clamp(mem.item?.[item.id] || 0, -3, 3) * 0.45;
  const styles = item.styles || [];
  if (prefs.likedStyles?.length) s += 0.14 * styles.filter((x) => prefs.likedStyles.includes(x)).length;
  if (prefs.dislikedStyles?.length) s -= 0.35 * styles.filter((x) => prefs.dislikedStyles.includes(x)).length;
  for (const st of styles) s += clamp(mem.style?.[st] || 0, -1, 1) * 0.06;
  const cname = item.colors?.[0]?.name;
  if (cname) {
    if (prefs.likedColors?.includes(cname)) s += 0.12;
    if (prefs.dislikedColors?.includes(cname)) s -= 0.4;
    s += clamp(mem.color?.[cname] || 0, -1, 1) * 0.12;
    // Colorimétrie : ce qui se porte près du visage
    const season = paletteOf(prefs);
    if (season && nearFace(item)) {
      const pf = paletteFit(cname, season);
      if (pf > 0) s += season.best.includes(cname) ? 0.12 : 0.05;
      else if (pf < 0 && !prefs.likedColors?.includes(cname)) s -= 0.16;
    }
  }
  s += occasionFit(item, occOf(ctx));
  // Tes réponses : coupes préférées, motifs
  const A = answersOf(prefs);
  // Mesures : un vêtement trop court, trop long ou trop serré sur toi sort un peu moins
  if (item.measures) s -= fitPenalty(item, prefs.body, A);
  if (A.fitBottom && item.category === 'bottom') s += fitPref(item, A.fitBottom);
  if (A.fitTop && (item.category === 'top' || item.category === 'knit')) s += fitPref(item, A.fitTop);
  if (A.patterns && item.pattern && !['Uni', 'Texturé'].includes(item.pattern)) s += A.patterns === 'plain' ? -0.35 : A.patterns === 'love' ? 0.12 : 0;
  if (item.seasons?.length && ctx.season) s += item.seasons.includes(ctx.season) ? 0.12 : -0.4;
  s += weatherItemFit(item, P);
  const fw = FRESH_WEIGHT[item.category] ?? 1;
  const lw = lastWorn[item.id];
  if (lw) {
    // repos après un port, plus court pour une pièce que tu adores, plus long pour une pièce moins aimée
    const n = daysBetween(lw, ctx.date);
    const ne = n / restOf(item);
    if (n <= 0) s -= 0.3 * fw;
    else if (ne <= 1) s -= 1.0 * fw;
    else if (ne <= 3) s -= 0.45 * fw;
    else if (ne <= 6) s -= 0.12 * fw;
    else if (ne >= 21) s += 0.12;
  } else {
    s += 0.1;
  }
  return s;
}

function comboParts(c) {
  return CORE_SLOTS.map((k) => c[k]).filter(Boolean);
}

export function comboWarmth(c) {
  let warm = 0;
  if (c.dress) warm += wOf(c.dress);
  if (c.top) warm += wOf(c.top);
  if (c.knit) warm += wOf(c.knit);
  if (c.outer) warm += wOf(c.outer);
  if (c.bottom) warm += (wOf(c.bottom) - 2) * 0.4;
  if (c.shoes) warm += (wOf(c.shoes) - 1) * 0.3;
  return warm;
}

const WFIT = { P: null, map: new WeakMap() };
function weatherFitOf(item, P) {
  if (WFIT.P !== P) {
    WFIT.P = P;
    WFIT.map = new WeakMap();
  }
  let v = WFIT.map.get(item);
  if (v == null) {
    v = weatherItemFit(item, P);
    WFIT.map.set(item, v);
  }
  return v;
}

/** Chaleur des couches portées sous la veste (haut, pull, bas). */
export function innerWarmth(c) {
  let w = 0;
  if (c.dress) w += wOf(c.dress);
  if (c.top) w += wOf(c.top);
  if (c.knit) w += wOf(c.knit);
  if (c.bottom) w += (wOf(c.bottom) - 2) * 0.4;
  return w;
}
/** Chaleur attendue sous la veste selon la température ressentie (0 quand il fait doux). */
export function innerTarget(t) {
  return t > 14 ? 0 : clamp((16 - t) * 0.22 + 1.2, 1.5, 4.4);
}

function evaluate(c, ctx, P, scores, have, recentSets) {
  const parts = comboParts(c);
  if (!parts.length) return { score: -99 };
  let s = mean(parts.map((p) => scores.get(p.id) ?? 0));
  // Chaleur
  const warm = comboWarmth(c);
  const diff = warm - P.target;
  // par temps froid, un pull chaud sous la veste n'est pas « trop » : on peut toujours ouvrir ou enlever la veste
  const soft = c.knit?.category === 'knit' && needsKnit(P, ctx) ? 0.15 : 0.3;
  const warmthScore = P.known ? clamp(1 - 0.42 * Math.max(0, -diff) - soft * Math.max(0, diff), -2.5, 1) : 0.5;
  s += warmthScore * 1.3;
  // Sous la veste : on l'enlève à l'intérieur, les couches du dessous doivent suffire seules
  // Une seule pièce inadaptée au temps (lin en hiver, sweat très fin par grand froid) gâche la
  // tenue : on la pénalise en plus de la moyenne, sans qu'elle soit diluée par les autres pièces.
  for (const p of parts) s += Math.min(0, weatherFitOf(p, P)) * 0.6;
  // Tes étoiles : chaque pièce est ramenée vers la fréquence que demandent ses étoiles
  // (compté pièce par pièce, pas dilué dans la moyenne)
  for (const p of parts) s += starPull(p, ctx);
  // Rotation : ce qui a été porté dans la semaine laisse la place au reste du dressing
  for (const p of parts) s += weekPull(p, ctx);
  // Le caractère de l'occasion (pièce par pièce, puis l'ensemble)
  const occId = occOf(ctx).id;
  // un t-shirt sous un pull fermé se voit à peine : il ne change ni le caractère ni l'élégance de la tenue
  const under = c.top && c.knit?.category === 'knit' && shapeOf(c.top) === 'tshirt' && !NEEDS_TOP_UNDER.includes(shapeOf(c.knit)) ? c.top : null;
  for (const p of parts) if (p !== under) s += occAffinity(p, occId) * 0.3;
  s += occCombo(c, occId);
  const inner = innerWarmth(c);
  const innerNeed = P.known ? innerTarget(P.t) : 0;
  if (P.known && inner < innerNeed) s -= (innerNeed - inner) * 0.45;
  // Par temps froid, la pièce de dessus doit vraiment protéger (un blazer ne remplace pas un manteau)
  if (P.known && c.outer) {
    const ow = wOf(c.outer);
    if (P.t <= 3 && ow < 4) s -= 0.9;
    else if (P.t <= 9 && ow < 3) s -= 0.75;
  } else if (P.known && P.t <= 9 && have.outer) s -= 0.8;
  if (P.known && P.rain && have.outer) {
    const prot = c.outer && (c.outer.rainOk ?? typeInfo(c.outer.type, 'outer').rain);
    if (!prot && P.rainProb >= 60) s -= 0.25 * (P.rainW ?? 1);
  }
  // Couleurs
  const colorOrder = [c.outer, c.knit, c.top, c.dress, c.bottom, c.shoes].filter(Boolean).map((p) => ciOf(p));
  const h = harmonyFromInfos(colorOrder);
  // Règles de mode : accords classiques, proportions, chaussures, denim, tendances
  const st = styleAnalysis(c, ctx);
  if (st.palette && h.score < 0.3) { h.score = 0.3; h.label = ''; }
  s += h.score * 0.65;
  s += st.score;
  // un col mal assorti ne passe que s'il n'y a rien de mieux (clearCollar : on veut vraiment l'éviter)
  if (st.collar?.v < 0) s -= ctx.clearCollar ? 5 : 0.5;
  // Tes réponses : couleurs, superpositions
  const A = answersOf(ctx.prefs);
  if (A.colors) {
    const accents = parts.filter((p) => p !== c.shoes && ciOf(p) && !ciOf(p).neutral).length;
    if (A.colors === 'neutral') s -= 0.2 * accents;
    else if (A.colors === 'touch') s += accents === 1 ? 0.12 : accents >= 2 ? -0.12 * (accents - 1) : 0;
    else if (A.colors === 'bold') s += 0.08 * Math.min(accents, 2);
  }
  if (c.knit && c.top && P.known) {
    if (A.layers === 'min' && P.t >= 12) s -= 0.25;
    if (A.layers === 'love' && P.t <= 18) s += 0.12;
  }
  // Cohérence d'élégance
  s -= std(parts.filter((p) => p !== under).map(fOf)) * 0.35;
  // Cohérence de style
  const tags = parts.map((p) => p.styles || []);
  let shared = 0, pairsN = 0;
  for (let i = 0; i < tags.length; i++)
    for (let j = i + 1; j < tags.length; j++) {
      pairsN++;
      if (tags[i].some((t) => tags[j].includes(t))) shared++;
    }
  if (pairsN) s += (shared / pairsN) * 0.3;
  // Motifs
  const patterned = parts.filter((p) => p.pattern && !['Uni', 'Texturé'].includes(p.pattern)).length;
  if (patterned >= 2) s -= 0.35 * (patterned - 1);
  // Mémoire des associations
  const mem = ctx.memory || emptyMemory();
  const ids = parts.map((p) => p.id);
  const pk = allPairs(ids);
  const pairAff = pk.length ? pk.reduce((a, k) => a + (mem.pair?.[k] || 0), 0) / pk.length : 0;
  s += clamp(pairAff, -1.5, 1.5) * 0.7;
  // Complétude
  if (!c.bottom && !c.dress && have.bottom) s -= 1.5;
  if (!c.shoes && have.shoes) s -= 1.5;
  if (!c.top && !c.dress && !c.knit) s -= 1.5;
  if (c.knit && !c.top && !c.dress && have.top && fOf(c.knit) >= 3) s -= 0.1;
  // Superpositions qui ne fonctionnent pas
  if (c.knit) {
    const ks = shapeOf(c.knit);
    const ts = c.top ? shapeOf(c.top) : null;
    if (NEEDS_TOP_UNDER.includes(ks) && !c.top && !c.dress) s -= 1.0;
    if (ks === 'turtleneck' && (ts === 'shirt' || ts === 'polo' || ts === 'turtleneck')) s -= 0.9;
    if ((ks === 'hoodie' || ks === 'sweater') && fOf(c.knit) <= 1 && ts === 'shirt' && fOf(c.top) >= 3) s -= 0.25;
    if (c.knit.category === 'outer') {
      // blazer ou surchemise sous un vrai manteau uniquement
      if (!coversMid(c.outer) || !canLayerUnder(c.knit)) s -= 3;
    }
  }
  // Pantalon un peu long avec des chaussures basses : il traîne par terre (à éviter s'il y a mieux)
  if (dragsOnFloor(c.bottom, c.shoes, ctx.prefs)) s -= 2;
  // L'essayage : longueurs, largeurs et tombé des pièces entre elles, sur tes mesures
  s += drapeScore(c, ctx.prefs || {}) * 0.6;
  // Vestes : pas la même plus de 2 fois par semaine, et on fait tourner dès la 2e
  const ww = ctx.outerWeek || {};
  const cap = outerCap(ctx.prefs);
  for (const o of [c.outer, c.knit?.category === 'outer' ? c.knit : null]) {
    if (!o) continue;
    const n = ww[o.id] || 0;
    if (n >= cap) s -= 2.6;
    else if (n === cap - 1) s -= 0.25;
  }
  // Nouveauté
  const key = [...ids].sort().join(',');
  for (const r of recentSets) {
    if (r.key === key) s -= r.days <= 10 ? 1.2 : 0.4;
    else if (r.days <= 1) {
      const common = ids.filter((id) => r.ids.includes(id) && ['top', 'knit', 'bottom', 'dress'].includes(c.byId[id])).length;
      if (common >= 2) s -= 0.4;
    }
  }
  for (const av of ctx.avoidKeys || []) if (av === key) s -= 3;
  return { score: s, warm, diff, harmony: h, style: st, pairAff, key, innerShort: innerNeed - inner };
}

function topK(list, scores, k) {
  return [...list].sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)).slice(0, k);
}

// Bas sans passants : la ceinture n'a rien à y faire
const NO_LOOPS = ['joggers', 'leggings', 'skirt', 'longskirt'];
export const isBelt = (it) => it?.category === 'accessory' && typeInfo(it.type, 'accessory').shape === 'belt';
const BROWNS = ['Marron', 'Chocolat', 'Camel', 'Beige'];

/** La ceinture qui va avec cette tenue, ou null (pas de pantalon à passants, pas de ceinture). */
export function beltFor(c, items, { exclude = [], scores } = {}) {
  if (!c.bottom || NO_LOOPS.includes(shapeOf(c.bottom))) return null;
  const off = new Set(exclude);
  const shoe = c.shoes?.colors?.[0]?.name || '';
  // plusieurs ceintures : celle qui s'accorde aux chaussures (noir avec noir, marron avec marron)
  const fit = (b) => {
    const n = b.colors?.[0]?.name || '';
    const clash = (n === 'Noir' && BROWNS.includes(shoe)) || (BROWNS.includes(n) && shoe === 'Noir');
    const match = (n === 'Noir' && shoe === 'Noir') || (BROWNS.includes(n) && BROWNS.includes(shoe));
    return (scores?.get(b.id) ?? 0) + (clash ? -1 : match ? 0.5 : 0);
  };
  const belts = (items || []).filter((i) => isBelt(i) && (i.status || 'active') === 'active' && !off.has(i.id));
  return belts.sort((a, b) => fit(b) - fit(a))[0] || null;
}

/**
 * La ceinture accompagne toujours un pantalon : elle s'ajoute aux autres accessoires (deux au plus).
 * ctx.noBelt : enlevée à la main, ou tenue déjà portée (on n'y touche pas).
 */
function withBelt(acc, c, ctx, scores) {
  acc = [...new Set(acc)];
  if (ctx.noBelt || acc.some(isBelt)) return acc;
  const belt = beltFor(c, ctx.items, { exclude: ctx.exclude, scores });
  return belt ? [belt, ...acc.slice(0, 2)] : acc;
}

function pickAccessories(c, accessories, ctx, P, scores) {
  const chosen = [];
  const usedShapes = new Set();
  const colors = comboParts(c).map((p) => p.colors?.[0]);
  const COLD_MAX = { scarf: 10, beanie: 5, gloves: 3 };
  const ranked = accessories
    .filter((a) => !isBelt(a)) // la ceinture a sa propre règle : withBelt
    .map((a) => {
      const info = typeInfo(a.type, 'accessory');
      let s = scores.get(a.id) ?? 0;
      let functional = false;
      if (info.cold) {
        const max = COLD_MAX[info.shape] ?? 6;
        if (P.known && P.t <= max) { s += 0.9; functional = true; } else s -= 1.5;
      }
      if (info.sun) {
        if (P.known && P.sunny && (P.uv >= 4 || P.t >= 20)) { s += 0.6; functional = true; } else s -= 1.2;
      }
      if (a.type === 'Cravate' || a.type === 'Nœud papillon') s += occOf(ctx).target >= 4 ? 0.4 : -1.5;
      const h = harmony([...colors, a.colors?.[0]]);
      s += h.score * 0.3;
      return { a, s: s + (functional ? 0.3 : 0), shape: info.shape };
    })
    .sort((x, y) => y.s - x.s);
  // Tes réponses : accessoires tous les jours, de temps en temps ou rarement
  const freq = answersOf(ctx.prefs).accessories;
  const threshold = { often: 0.35, sometimes: 0.55, rarely: 0.95 }[freq] ?? 0.55;
  const max = freq === 'rarely' ? 1 : 2;
  for (const r of ranked) {
    if (chosen.length >= max) break;
    if (r.s < threshold || usedShapes.has(r.shape)) continue;
    usedShapes.add(r.shape);
    chosen.push(r.a);
  }
  return chosen;
}

const OCC_PHRASE = {
  casual: 'Décontracté et facile à vivre',
  work: 'Assez soigné pour le bureau',
  school: 'Pratique et soigné pour tes cours',
  meeting: 'Une allure nette pour faire bonne impression',
  date: 'Élégant sans en faire trop',
  evening: 'Plus habillé, pour la soirée',
  event: "Habillé, à la hauteur de l'événement",
  sport: 'Confort et liberté de mouvement',
  home: 'Tout confort pour la maison',
  travel: 'Pratique et confortable pour voyager',
};

const FORCED_WORD = { top: 'haut', knit: 'pull ou sweat', bottom: 'bas', dress: 'robe' };

function explain(o, ctx, P, lastWorn) {
  const reasons = [];
  const tips = [];
  if (P.known) {
    const t = Math.round(P.realT ?? P.t);
    let txt;
    if (P.veryCold) txt = `${t}° ressentis : superposition bien chaude`;
    else if (P.cold) {
      const out = o.slots.outer;
      const coat = out && COVER_SHAPES.includes(shapeOf(out)) && !NO_COVER.test(out.type || '');
      txt = `${t}° ressentis : couche chaude${out ? (coat ? ' et manteau' : ' et veste chaude') : ''}`;
    }
    else if (P.t <= 12) txt = `${t}° ressentis : ${o.slots.knit?.category === 'knit' ? `un ${/hoodie|sweat/i.test(o.slots.knit.type) ? 'sweat' : 'pull'} et une veste` : 'une veste'} pour rester au chaud`;
    else if (P.t <= 17) txt = `${t}° ressentis : une couche légère suffit`;
    else if (P.t <= 23) txt = `${t}° : une tenue légère`;
    else txt = `${t}° : matières légères et respirantes`;
    if (P.thermal === 'cold' && P.t <= 17) txt = txt.replace(' : ', ', et tu es frileux : ');
    reasons.push({ icon: 'thermo', text: txt });
    if (o.diff < -2.2) tips.push('Ton dressing manque de pièces chaudes pour ce temps : superpose ce que tu peux.');
    else if (o.innerShort > 1) tips.push('Les couches sous ta veste sont légères pour ce temps : garde-la sur toi ou ajoute un pull plus chaud.');
    if (o.diff > 2.5) tips.push('Il risque de faire un peu chaud : tu pourras retirer une couche.');
    if (P.rain) {
      const prot = o.slots.outer && (o.slots.outer.rainOk ?? typeInfo(o.slots.outer.type, 'outer').rain);
      tips.push(prot ? `Pluie probable (${P.rainProb} %) : protection imperméable incluse.` : `Pluie probable (${P.rainProb} %) : pense au parapluie.`);
    }
    if (P.swing >= 9) tips.push(`Écart de ${Math.round(P.swing)}° dans la journée : mise sur les couches.`);
    if (P.sunny && P.uv >= 6 && !o.accessories.some((a) => typeInfo(a.type, 'accessory').sun)) tips.push('UV élevés : pense aux lunettes de soleil.');
  }
  // Couleurs : une alerte d'harmonie passe avant tout, sinon l'accord classique repéré
  const st = o.style || {};
  const colorTxt = o.harmony?.score < 0 ? o.harmony.label : st.color || o.harmony?.label;
  if (colorTxt) reasons.push({ icon: 'palette', text: colorTxt });
  const season = paletteOf(ctx.prefs);
  const face = o.slots.knit || o.slots.top || o.slots.dress;
  const fc = face?.colors?.[0]?.name;
  if (season && fc && season.best.includes(fc)) reasons.push({ icon: 'sparkles', text: `${/^[aeiouyéèêàâ]/i.test(fc) ? 'L’' : 'Le '}${fc.toLowerCase()} près du visage : une de tes couleurs (${season.name})` });
  if (st.silhouette) reasons.push({ icon: 'ruler', text: st.silhouette });
  else if (st.trend) reasons.push({ icon: 'star', text: st.trend });
  const wd = answersOf(ctx.prefs).workDress;
  reasons.push({ icon: 'occasion', text: ctx.occasion === 'work' && wd === 'casual' ? 'Décontracté, comme ton bureau' : OCC_PHRASE[ctx.occasion] || OCC_PHRASE.casual });
  for (const it of o.items) {
    if (!ctx.forcedRepeat?.includes(it.id)) continue;
    tips.push(`${it.name} était déjà dans ta tenue d'hier : tu n'as pas d'autre ${FORCED_WORD[it.category] || 'pièce'} disponible aujourd'hui.`);
  }
  const cap = outerCap(ctx.prefs);
  for (const it of o.items) {
    if (it.category !== 'outer' || (ctx.outerWeek?.[it.id] || 0) < cap) continue;
    tips.push(`${it.name} : déjà ${ctx.outerWeek[it.id]} fois cette semaine, mais aucune autre veste ne convient aussi bien aujourd'hui.`);
  }
  if (o.pairAff > 0.35) reasons.push({ icon: 'heart', text: 'Une association que tu as déjà aimée' });
  const core = o.items.filter((it) => ['top', 'knit', 'bottom', 'dress', 'outer'].includes(it.category));
  const hasHistory = (ctx.history || []).some((h) => h.status === 'worn');
  const fresh = hasHistory ? core.find((it) => !lastWorn[it.id]) : null;
  if (fresh) reasons.push({ icon: 'sparkles', text: `Première sortie : ${fresh.name}` });
  else {
    const old = core
      .filter((it) => lastWorn[it.id])
      .map((it) => ({ it, n: daysBetween(lastWorn[it.id], ctx.date) }))
      .filter((x) => x.n >= 14)
      .sort((a, b) => b.n - a.n)[0];
    if (old) reasons.push({ icon: 'clock', text: `${old.it.name} : pas porté depuis ${old.n} jours` });
  }
  return { reasons: reasons.slice(0, 5), tips, tip: st.tip || null, colorNote: colorTxt || '' };
}

function buildOutfit(c, ev, ctx, P, scores, accessories, lastWorn) {
  const slots = {};
  for (const k of CORE_SLOTS) slots[k] = c[k] || null;
  const acc = withBelt(ctx.lockAccessories ?? pickAccessories(c, accessories, ctx, P, scores), c, ctx, scores);
  const items = [...comboParts(c), ...acc];
  const o = {
    slots,
    accessories: acc,
    items,
    ids: items.map((i) => i.id),
    score: ev.score,
    warmth: ev.warm,
    diff: ev.diff,
    harmony: ev.harmony,
    style: ev.style,
    innerShort: ev.innerShort,
    pairAff: ev.pairAff,
    key: ev.key,
  };
  Object.assign(o, explain(o, ctx, P, lastWorn));
  if (ctx.noBelt) o.noBelt = true;
  o.wear = wearTips(o, P, 4, ctx.prefs);
  return o;
}

/**
 * Propose des tenues.
 * ctx : { date, weather, occasion, season, items, history, memory, prefs, lock, exclude, avoidKeys, variant }
 */
export function recommend(ctx, { count = 3 } = {}) {
  ctx = withWeek(ctx);
  const P = weatherPlan(ctx.weather, ctx.prefs);
  const exclude = new Set(ctx.exclude || []);
  const available = (ctx.items || []).filter((i) => (i.status || 'active') === 'active' && !exclude.has(i.id));
  // Jamais le même vêtement deux jours de suite (vestes, chaussures et accessoires exceptés).
  // Seule exception : quand c'est ta seule pièce possible (un seul pantalon, par exemple).
  const blocks = ctx.allowRepeat ? new Map() : repeatBlocks(ctx.history, ctx.date, ctx.items);
  // Blancs au lavage : écartés sans rien dire (repris seulement s'il ne reste rien d'autre)
  const wash = ctx.allowRepeat ? new Set() : laundryBlocks(ctx.history, ctx.date, ctx.items, ctx.prefs);
  let pool = available.filter((i) => !blocks.has(i.id) && !wash.has(i.id));
  const forced = [];
  const hasCat = (list, cs) => list.some((i) => cs.includes(i.category));
  // (un haut est toujours là, même sous un pull : s'ils sont tous au repos, un blanc revient d'abord)
  for (const cs of [['bottom', 'dress'], ['top', 'dress'], ['top', 'knit', 'dress']]) {
    if (hasCat(available, cs) && !hasCat(pool, cs)) pool = [...pool, ...available.filter((i) => cs.includes(i.category) && wash.has(i.id) && !blocks.has(i.id) && !pool.includes(i))];
    if (hasCat(available, cs) && !hasCat(pool, cs)) {
      const back = available.filter((i) => cs.includes(i.category) && blocks.has(i.id) && !pool.includes(i));
      pool = [...pool, ...back];
      forced.push(...back.map((i) => i.id));
    }
  }
  if (forced.length) ctx = { ...ctx, forcedRepeat: forced };
  const lastWorn = lastWornMap(ctx.history);
  const scores = new Map();
  for (const it of pool) scores.set(it.id, itemScore(it, ctx, P, lastWorn));
  // Pièces examinées en premier : les mieux adaptées, celles déjà portées dans la semaine après les autres
  const rank = new Map(pool.map((it) => [it.id, scores.get(it.id) + weekPull(it, ctx)]));
  const by = (cat) => pool.filter((i) => i.category === cat);
  const cats = {
    top: by('top'), knit: by('knit'), bottom: by('bottom'), dress: by('dress'),
    outer: by('outer'), shoes: by('shoes'), accessory: by('accessory'),
  };
  const have = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.length > 0]));
  const lock = ctx.lock || {};
  const lockedItem = (slot) => (lock[slot] ? (ctx.items || []).find((i) => i.id === lock[slot]) : undefined);
  const cand = (slot, k, optional) => {
    if (slot in lock) {
      const it = lockedItem(slot);
      return [it || null];
    }
    const list = topK(cats[slot], rank, k);
    if (!list.length) return [null];
    return optional ? [null, ...list] : list;
  };
  const recentSets = (ctx.history || [])
    .filter((o) => o.status === 'worn' && o.date && o.date < ctx.date)
    .map((o) => ({ ids: o.ids || [], key: [...(o.ids || [])].filter((id) => pool.find((p) => p.id === id && p.category !== 'accessory')).sort().join(','), days: daysBetween(o.date, ctx.date) }))
    .filter((r) => r.days <= 21);

  const combos = [];
  const push = (c) => {
    c.byId = {};
    for (const k of CORE_SLOTS) if (c[k]) c.byId[c[k].id] = k;
    const ev = evaluate(c, ctx, P, scores, have, recentSets);
    combos.push({ c, ev });
  };
  const wantA = !lock.dress && (have.top || have.knit || have.bottom || lock.top || lock.bottom || lock.knit);
  const wantB = (have.dress || lock.dress) && !lock.top && !lock.bottom;
  // en dessous du seuil de ressenti, une veste ou un manteau d'office (si tu en as une de disponible)
  const outers = cand('outer', 5, !needsOuter(P, ctx.prefs));
  const midPool = pool.filter(isMidLayer);
  // par temps froid, un vrai pull ou sweat d'office (s'il t'en reste un de disponible)
  const warmKnits = needsKnit(P, ctx) ? topK(cats.knit, rank, 6) : [];
  const knits = 'knit' in lock ? [lockedItem('knit') || null] : warmKnits.length ? warmKnits : [null, ...topK(midPool, rank, 5)];
  const shoes = cand('shoes', 5, false);
  if (wantA) {
    // un t-shirt, un polo ou une chemise dans chaque tenue, en toute saison : jamais un pull seul
    const tops = have.top || lock.top ? cand('top', 7, false) : [null];
    const bottoms = cand('bottom', 6, false);
    for (const top of tops)
      for (const knit of knits)
        for (const bottom of bottoms)
          for (const outer of outers)
            for (const sh of shoes) {
              if (!top && !knit) continue;
              if (knit && outer && knit.id === outer.id) continue;
              if (knit?.category === 'outer' && !coversMid(outer)) continue;
              push({ top, knit, bottom, outer, shoes: sh, dress: null });
            }
  }
  if (wantB) {
    const dresses = cand('dress', 5, false);
    for (const dress of dresses)
      for (const knit of knits)
        for (const outer of outers)
          for (const sh of shoes) {
            if (!dress) continue;
            if (knit && outer && knit.id === outer.id) continue;
            if (knit?.category === 'outer' && !coversMid(outer)) continue;
            push({ dress, knit, outer, shoes: sh, top: null, bottom: null });
          }
  }
  if (!combos.length) return [];
  combos.sort((a, b) => b.ev.score - a.ev.score);

  // Sélection diversifiée puis tirage pondéré reproductible (même proposition toute la journée).
  const distinct = [];
  for (const x of combos) {
    if (distinct.length >= 14) break;
    const ids = comboParts(x.c).map((p) => p.id);
    const tooClose = distinct.some((y) => {
      const yid = comboParts(y.c).map((p) => p.id);
      const common = ids.filter((id) => yid.includes(id)).length;
      return common >= Math.max(ids.length, yid.length) - 1;
    });
    if (!tooClose) distinct.push(x);
  }
  const r = rng(hashString(`${ctx.date}|${ctx.occasion}|${ctx.variant || 0}|${ctx.seedExtra || ''}`));
  const temp = ctx.variant ? 0.3 : 0.08;
  const out = [];
  const left = [...distinct];
  while (out.length < count && left.length) {
    const best = left[0].ev.score;
    const weights = left.map((x) => Math.exp((x.ev.score - best) / temp));
    const total = weights.reduce((a, b) => a + b, 0);
    let pickAt = r() * total, idx = 0;
    for (; idx < weights.length - 1; idx++) {
      pickAt -= weights[idx];
      if (pickAt <= 0) break;
    }
    // les idées suivantes changent aussi de pull, quand un autre va presque aussi bien
    const usedKnits = new Set(out.map((x) => x.c.knit?.id).filter(Boolean));
    if (usedKnits.has(left[idx].c.knit?.id)) {
      const other = left.findIndex((x) => x.c.knit && !usedKnits.has(x.c.knit.id));
      if (other >= 0 && left[other].ev.score >= left[idx].ev.score - 0.9) idx = other;
    }
    out.push(left.splice(idx, 1)[0]);
  }
  return out.map((x) => buildOutfit(x.c, x.ev, ctx, P, scores, cats.accessory, lastWorn));
}

/** Pièces de remplacement pour une case de la tenue, de la plus adaptée à la moins adaptée. */
export function alternativesFor(ctx, outfit, slot) {
  ctx = withWeek(ctx);
  const P = weatherPlan(ctx.weather, ctx.prefs);
  const blocks = repeatBlocks(ctx.history, ctx.date, ctx.items);
  // blancs au lavage : toujours choisissables, mais après les autres (sauf pour noter un jour passé)
  const wash = ctx.date >= dayKey() ? laundryBlocks(ctx.history, ctx.date, ctx.items, ctx.prefs) : new Set();
  const pool = (ctx.items || []).filter((i) => (i.status || 'active') === 'active');
  const lastWorn = lastWornMap(ctx.history);
  const scores = new Map();
  for (const it of pool) scores.set(it.id, itemScore(it, ctx, P, lastWorn));
  const have = {};
  for (const k of ['top', 'knit', 'bottom', 'dress', 'outer', 'shoes']) have[k] = pool.some((i) => i.category === k);
  const base = {};
  for (const k of CORE_SLOTS) base[k] = outfit.slots[k] || null;
  if (slot === 'accessory') {
    return pool
      .filter((i) => i.category === 'accessory')
      .map((it) => ({ item: it, score: (scores.get(it.id) ?? 0) + harmony([...comboParts(base).map((p) => p.colors?.[0]), it.colors?.[0]]).score * 0.3, blocked: blocks.get(it.id) || null }))
      .sort((a, b) => b.score - a.score);
  }
  const cat = slot;
  const list = slot === 'knit' ? pool.filter(isMidLayer) : pool.filter((i) => i.category === cat);
  const res = list.map((it) => {
    const c = { ...base, [slot]: it };
    if (slot === 'dress') { c.top = null; c.bottom = null; }
    if ((slot === 'top' || slot === 'bottom') && c.dress) c.dress = null;
    c.byId = {};
    for (const k of CORE_SLOTS) if (c[k]) c.byId[c[k].id] = k;
    const ev = evaluate(c, ctx, P, scores, have, []);
    const week = it.category === 'outer' ? ctx.outerWeek[it.id] || 0 : 0;
    return { item: it, score: ev.score, blocked: blocks.get(it.id) || null, week: week >= outerCap(ctx.prefs) ? week : 0 };
  });
  // Les pièces portées la veille passent en dernier : elles ne sont pas sélectionnables
  return res.sort((a, b) => !!a.blocked - !!b.blocked || wash.has(a.item.id) - wash.has(b.item.id) || b.score - a.score);
}

/** Recalcule l'explication et la note d'une tenue modifiée à la main. */
export function describeOutfit(ctx, slots, accessories) {
  ctx = withWeek(ctx);
  const P = weatherPlan(ctx.weather, ctx.prefs);
  const pool = (ctx.items || []).filter((i) => (i.status || 'active') === 'active');
  const lastWorn = lastWornMap(ctx.history);
  const scores = new Map();
  for (const it of pool) scores.set(it.id, itemScore(it, ctx, P, lastWorn));
  const have = {};
  for (const k of ['top', 'knit', 'bottom', 'dress', 'outer', 'shoes']) have[k] = pool.some((i) => i.category === k);
  const c = { ...slots };
  c.byId = {};
  for (const k of CORE_SLOTS) if (c[k]) c.byId[c[k].id] = k;
  const ev = evaluate(c, ctx, P, scores, have, []);
  return buildOutfit(c, ev, { ...ctx, lockAccessories: accessories }, P, scores, [], lastWorn);
}

/** Tenues construites autour d'une pièce. */
export function outfitsWithItem(ctx, item, count = 3) {
  const slot = item.category === 'accessory' ? null : item.category;
  if (!slot) return recommend({ ...ctx, seedExtra: item.id }, { count }).map((o) => ({ ...o, accessories: [item, ...o.accessories.filter((a) => a.id !== item.id && !(isBelt(a) && isBelt(item)))].slice(0, 3) }));
  return recommend({ ...ctx, lock: { [slot]: item.id }, seedExtra: item.id }, { count });
}

// Tes étoiles sur une tenue portée : ce qu'elles déplacent pour [chaque pièce, chaque association, les couleurs et styles].
// Une note basse vise surtout l'association : les pièces peuvent très bien aller avec autre chose.
const STAR_PULL = [[0, 0, 0], [-0.15, -0.6, -0.06], [-0.06, -0.3, -0.02], [0, 0, 0], [0.18, 0.35, 0.07], [0.3, 0.6, 0.12]];

/** Apprentissage à partir de tes réactions. */
export function learn(memory, ev, itemsById = {}) {
  const m = JSON.parse(JSON.stringify(memory || emptyMemory()));
  m.item ||= {}; m.pair ||= {}; m.color ||= {}; m.style ||= {}; m.events ||= [];
  const bump = (obj, k, v) => {
    if (!k) return;
    obj[k] = clamp((obj[k] || 0) * 0.97 + v, -3, 3);
  };
  const ids = ev.ids || [];
  const pairs = allPairs(ids);
  const traits = (v) => {
    for (const id of ids) {
      const it = itemsById[id];
      if (!it) continue;
      if (it.colors?.[0]?.name) bump(m.color, it.colors[0].name, v);
      for (const st of it.styles || []) bump(m.style, st, v);
    }
  };
  switch (ev.type) {
    case 'wear':
      ids.forEach((id) => bump(m.item, id, 0.15));
      pairs.forEach((k) => bump(m.pair, k, 0.2));
      traits(0.04);
      break;
    case 'like':
      ids.forEach((id) => bump(m.item, id, 0.25));
      pairs.forEach((k) => bump(m.pair, k, 0.4));
      traits(0.1);
      break;
    case 'dislike':
      ids.forEach((id) => bump(m.item, id, -0.12));
      pairs.forEach((k) => bump(m.pair, k, -0.45));
      traits(-0.05);
      break;
    case 'stars': { // seule la différence compte : changer sa note ne l'ajoute pas à l'ancienne
      const now = STAR_PULL[ev.stars || 0], was = STAR_PULL[ev.was || 0], [item, pair, trait] = now.map((v, i) => v - was[i]);
      if (item) ids.forEach((id) => bump(m.item, id, item));
      if (pair) pairs.forEach((k) => bump(m.pair, k, pair));
      if (trait) traits(trait);
      break;
    }
    case 'swap': {
      bump(m.item, ev.out, -0.2);
      bump(m.item, ev.in, 0.2);
      for (const o of ids) {
        if (o === ev.out || o === ev.in) continue;
        if (ev.out) bump(m.pair, pairKey(ev.out, o), -0.2);
        if (ev.in) bump(m.pair, pairKey(ev.in, o), 0.15);
      }
      break;
    }
    case 'skip':
      bump(m.item, ev.id, -0.35);
      break;
    default:
      break;
  }
  m.events = [...m.events.slice(-199), { ...ev, at: Date.now() }];
  return m;
}

/** Associations qui fonctionnent pour une pièce (nombre de tenues « solides » possibles). */
export function versatility(items, target, ctx) {
  const others = items.filter((i) => i.id !== target.id && (i.status || 'active') === 'active');
  const res = recommend(
    { ...ctx, items: [...others, target], lock: target.category === 'accessory' ? {} : { [target.category]: target.id }, history: [], memory: emptyMemory(), seedExtra: 'v' },
    { count: 6 },
  );
  return res.filter((o) => o.score > 0.6).length;
}
