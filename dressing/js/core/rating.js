// Note d'une tenue sur 10 : couleurs, silhouette, météo du jour et occasion, avec ce qui marche,
// ce qui pourrait être mieux et, si ça vaut le coup, la pièce qui l'aurait améliorée.
// Barème volontairement exigeant : une tenue juste correcte tourne autour de 7, chaque défaut
// repéré coûte un peu, et une tenue avec un défaut ne dépasse jamais 9.
// Les mesures des vêtements (trop court, manches longues…) ne comptent pas dans la note :
// elles restent sur la fiche de chaque pièce.

import {
  CORE_SLOTS, weatherPlan, occOf, occasionFit, weatherItemFit, comboWarmth, innerWarmth, innerTarget,
  wOf, fOf, shapeOf, isMidLayer, coversMid, NEEDS_TOP_UNDER, repeatBlocks, paletteOf, needsOuter, needsKnit,
} from './engine.js';
import { styleAnalysis } from './style.js';
import { harmonyFromInfos, colorInfo } from './colors.js';
import { typeInfo, fearsRain } from './taxonomy.js';
import { paletteFit } from './colorimetry.js';
import { clamp, daysBetween } from './util.js';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
const half = (x) => Math.round(clamp(x, 1, 10) * 2) / 2;
const elide = (w) => (/^[aeiouyéèêàâ]/i.test(w) ? 'L’' + w : 'Le ' + w);

/** Les pièces du haut, du bas, de la robe et la veste : ce qu'on remarque d'une tenue. */
const CORE_LOOK = ['outer', 'knit', 'top', 'bottom', 'dress'];

/**
 * Une tenue presque identique (au moins 3 pièces en commun, ou toutes s'il y en a moins)
 * portée dans les 4 jours précédents (au-delà, c’est une rotation normale). Renvoie le nombre de jours, ou 0.
 */
function recentTwin(c, ctx) {
  const ids = CORE_LOOK.map((k) => c[k]?.id).filter(Boolean);
  if (ids.length < 2 || !ctx.date || !Array.isArray(ctx.history)) return 0;
  const need = Math.min(3, ids.length);
  let best = 0;
  for (const h of ctx.history) {
    if (h.status !== 'worn' || !h.date || h.date >= ctx.date || h.id === ctx.outfitId) continue;
    const n = daysBetween(h.date, ctx.date);
    if (n < 1 || n > 4) continue;
    const worn = new Set(h.ids || Object.values(h.slots || {}));
    if (ids.filter((id) => worn.has(id)).length >= need && (!best || n < best)) best = n;
  }
  return best;
}

export const VERDICTS = [
  [8.5, 'Excellente tenue'],
  [7, 'Belle tenue'],
  [5.5, 'Tenue correcte'],
  [4, 'Peut mieux faire'],
  [0, 'À revoir'],
];
export const verdictOf = (note) => VERDICTS.find(([min]) => note >= min)[1];

/** Fallait-il une veste ce jour-là ? (froid, ou sous ton seuil « veste d'office » ; jamais pour une journée à la maison) */
export const outerDue = (P, ctx = {}) => !!P?.known && ctx.occasion !== 'home' && (P.t <= 9 || needsOuter(P, ctx.prefs));

/** Écrit une note à la française : 7,5. */
export const fmtNote = (n) => String(n).replace('.', ',');

/**
 * ctx : { date, weather, occasion, prefs } — weather peut être null (jour sans météo connue).
 * outerUnknown : il faisait froid mais aucune veste n'a été notée. On ne sait pas si elle a été oubliée :
 * la météo n'est pas jugée, plutôt que de compter une sortie sans veste.
 * Renvoie { note, verdict, parts: [{ key, label, note }], good: [], better: [] } ou null.
 */
export function rateOutfit(ctx, slots) {
  const c = {};
  for (const k of CORE_SLOTS) c[k] = slots[k] || null;
  const parts = CORE_SLOTS.map((k) => c[k]).filter(Boolean);
  if (!parts.length || (!c.top && !c.knit && !c.dress)) return null;
  const P = weatherPlan(ctx.weather, ctx.prefs);
  const occ = occOf(ctx);
  const st = styleAnalysis(c, ctx);
  const good = [];
  const better = [...st.issues];

  // Couleurs : accords, harmonie générale, motifs
  const infos = [c.outer, c.knit, c.top, c.dress, c.bottom, c.shoes].filter((p) => p?.colors?.[0]).map((p) => colorInfo(p.colors[0]));
  const h = harmonyFromInfos(infos);
  const patterned = parts.filter((p) => p.pattern && !['Uni', 'Texturé'].includes(p.pattern)).length;
  if (patterned >= 2) better.push('Deux motifs dans la même tenue : garde-en un seul');
  if (h.score < 0 && !better.some((b) => /marine et noir|noir et marine/i.test(b))) better.push(h.label);
  let colorRaw = st.parts.color + Math.max(-1.6, h.score) * 0.6 - (patterned >= 2 ? 0.35 * (patterned - 1) : 0) + st.parts.trend;
  // Colorimétrie : la couleur portée près du visage (un col de chemise dans tes couleurs rattrape un pull)
  const season = paletteOf(ctx.prefs);
  const face = c.knit || c.top || c.dress;
  const collar = c.knit && c.top && ['shirt', 'polo'].includes(shapeOf(c.top)) ? c.top : null;
  const fc = face?.colors?.[0]?.name;
  if (season && fc && paletteFit(fc, season) < 0 && !(collar && paletteFit(collar.colors?.[0]?.name, season) > 0)) {
    colorRaw -= 0.25;
    better.push(`${elide(fc.toLowerCase())} près du visage ne fait pas partie de ta palette (${season.name})`);
  }
  // une palette sûre tourne autour de 8,5 ; il faut un vrai bel accord pour aller au-delà
  const colors = half(5.6 + colorRaw * 3.3);
  if (colors >= 7.5 && (st.color || h.label)) good.push(st.color || h.label);

  // Silhouette : proportions, chaussures, superpositions
  let cutRaw = st.parts.cut + st.parts.shoes;
  if (c.knit) {
    const ks = shapeOf(c.knit);
    const ts = c.top ? shapeOf(c.top) : null;
    // (une tenue déjà portée n'est pas rejugée là-dessus : le t-shirt a pu être oublié dans le calendrier)
    if (ctx.proposal && !c.top && !c.dress && !NEEDS_TOP_UNDER.includes(ks)) { cutRaw -= 0.4; better.push(`Il manque un t-shirt sous ${c.knit.name}`); }
    if (NEEDS_TOP_UNDER.includes(ks) && !c.top && !c.dress) { cutRaw -= 0.8; better.push(`${c.knit.name} se porte sur un haut`); }
    if (ks === 'turtleneck' && ['shirt', 'polo', 'turtleneck'].includes(ts)) { cutRaw -= 0.7; better.push('Col roulé sur un col de chemise ou de polo : à éviter'); }
    if (c.knit.category === 'outer' && !coversMid(c.outer)) {
      cutRaw -= 0.8;
      better.push(c.outer ? `${c.knit.name} sous ${c.outer.name} : deux vestes l’une sur l’autre. Garde-en une seule` : `${c.knit.name} se porte comme une veste, pas comme un pull`);
    }
  }
  // une silhouette simple et sans faute vaut 7 ; les jeux de volumes et de longueurs font monter
  const silhouette = half(6.8 + cutRaw * 4.6);
  if (silhouette >= 7.5 && st.silhouette) good.push(st.silhouette);

  // Météo du jour (si connue)
  let weather = null;
  const before = better.length;
  const unsure = !!ctx.outerUnknown && !c.outer;
  if (P.known && !unsure) {
    const t = Math.round(P.realT ?? P.t);
    const diff = comboWarmth(c) - P.target;
    // petite marge : un léger écart de chaleur ne se sent pas vraiment
    // par temps froid, être trop couvert gêne peu (on ouvre son manteau)
    const over = P.t <= 8 ? 0.4 : 0.9;
    let w = 10 - over * Math.max(0, diff - 1.5);
    // manque de chaleur, de l'ensemble puis des couches portées sous la veste
    const chill = 1.5 * Math.max(0, -diff - 0.8);
    const short = innerTarget(P.t) - innerWarmth(c);
    const thin = short > 1 ? Math.min(2, short * 0.8) : 0;
    if (diff < -2 && !c.outer) better.push(`Pas assez chaud pour ${t}° ressentis`);
    else if (diff > (P.t <= 8 ? 4 : 3)) better.push(`Un peu trop chaud pour ${t}°`);
    for (const p of parts) {
      const f = weatherItemFit(p, P);
      if (f >= -0.35) continue;
      w -= Math.min(3.5, -f * 2.5);
      if (P.rain && fearsRain(p) && f > -1) better.push(`${p.name} craint la pluie`);
      else if (p.category === 'shoes' && shapeOf(p) === 'sandal') better.push(`${p.name} : pas par ce temps`);
      else better.push(P.t < 16 ? `${p.name} : trop léger pour ${t}°` : `${p.name} : trop chaud pour ${t}°`);
    }
    if (c.outer) {
      const ow = wOf(c.outer);
      const light = (P.t <= 3 && ow < 4) || (P.t <= 9 && ow < 3) ? 2 : 0;
      // veste légère, couches fines, tenue pas assez chaude : c'est le même froid. On compte le plus
      // gros reproche en entier, les autres un peu, et on n'en dit qu'un : une veste compte vraiment.
      const worst = Math.max(chill, light, thin);
      w -= worst + (chill + light + thin - worst) * 0.3;
      if (light) better.push(`${c.outer.name} : un peu léger pour ${t}°`);
      else if (thin) better.push('Couches légères sous la veste : tu auras froid en l’enlevant');
      else if (diff < -2) better.push(`Pas assez chaud pour ${t}° ressentis`);
    } else {
      w -= chill + thin;
      if (outerDue(P, ctx)) {
        // par vrai froid c'est une grosse erreur ; un peu sous ton seuil « veste d'office », un oubli
        w -= P.t <= 9 ? 2.5 + (9 - Math.max(P.t, 0)) * 0.2 : 1.2;
        better.push(`Sans veste ni manteau par ${t}°`);
      }
    }
    // tenue proposée ou que tu composes : sans pull par temps froid, elle ne mérite pas une excellente note
    // (une tenue déjà portée n'est pas rejugée là-dessus)
    if (ctx.proposal && !c.knit && !c.dress && chill + thin < 1 && needsKnit(P, ctx)) {
      w -= 2;
      better.push(`Sans pull ni sweat par ${t}° : tu auras froid en enlevant la veste`);
    }
    if (P.rain && P.rainProb >= 60 && !(c.outer && (c.outer.rainOk ?? typeInfo(c.outer.type, 'outer').rain))) {
      w -= 0.8;
      better.push(ctx.future ? 'Pluie prévue : une veste imperméable serait plus utile' : 'Pluie ce jour-là : une veste imperméable aurait été utile');
    }
    weather = half(w);
    if (weather >= 8 && better.length === before) good.push(`Bien adaptée à la météo (${t}° ressentis${P.rain ? ', pluie' : ''})`);
  }

  // Occasion : niveau d'élégance et cohérence des pièces entre elles
  // (un manteau compte moins : on l'enlève une fois arrivé, et un beau manteau va avec tout)
  // (un t-shirt sous un pull fermé se voit à peine : il compte moins)
  const hidden = c.top && c.knit && !NEEDS_TOP_UNDER.includes(shapeOf(c.knit)) ? c.top : null;
  const core = parts.filter((p) => p !== c.outer && p !== hidden);
  const fits = core.map((p) => occasionFit(p, occ));
  if (c.outer) fits.push(Math.max(0, occasionFit(c.outer, occ)) * 0.5);
  if (hidden) fits.push(occasionFit(hidden, occ) * 0.4);
  const fs = core.map(fOf);
  const o = 6.9 + mean(fits) * 5 - std(fs) * 1.8;
  const label = occ.label.toLowerCase();
  for (const p of core) {
    const f = fOf(p);
    if (f < occ.lo - 0.5) better.push(`${p.name} : trop décontracté pour « ${label} »`);
    // être un peu trop habillé se pardonne plus facilement que l'inverse
    else if (f > occ.hi + 1) better.push(`${p.name} : trop habillé pour « ${label} »`);
  }
  if (std(fs) > 1.1) better.push('Mélange de pièces très habillées et très décontractées');
  const occasion = half(o);
  if (occasion >= 8) good.push(`Juste ce qu’il faut pour « ${label} »`);

  // Tenue presque identique portée il y a peu
  const twin = recentTwin(c, ctx);
  if (twin) better.push(twin === 1 ? 'Presque la même tenue qu’hier' : `Presque la même tenue qu’il y a ${twin} jours`);

  // Note globale : moyenne pondérée, tirée vers le bas par le point le plus faible
  const list = [
    { key: 'colors', label: 'Couleurs', note: colors, w: 0.3 },
    { key: 'silhouette', label: 'Silhouette', note: silhouette, w: 0.25 },
    ...(weather != null ? [{ key: 'weather', label: 'Météo', note: weather, w: 0.25 }] : []),
    { key: 'occasion', label: 'Occasion', note: occasion, w: 0.2 },
  ];
  const wsum = list.reduce((a, x) => a + x.w, 0);
  const avg = list.reduce((a, x) => a + x.note * x.w, 0) / wsum;
  // chaque point faible (sous 6,5) coûte en plus : une tenue n'est pas meilleure que son maillon faible
  const deficit = list.reduce((a, x) => a + Math.max(0, 6.5 - x.note), 0);
  const low = Math.min(...list.map((x) => x.note));
  // et chaque défaut repéré enlève un peu (au plus 1 point)
  const cons = [...new Set(better)];
  let raw = Math.min(avg - deficit * 0.45 - Math.min(1, cons.length * 0.3), low + 2);
  if (cons.length) raw = Math.min(raw, 9); // pas de 9,5 ni de 10 avec un défaut
  // jamais moins de 2 : une tenue portée reste une tenue, les remarques disent quoi changer
  const note = half(Math.max(2, raw));

  // Pas de défaut précis mais une note moyenne : on dit ce qui la retient
  if (!cons.length && note < 8.5) {
    const weak = list.filter((x) => x.note < 8).sort((a, b) => a.note - b.note)[0];
    const why = {
      colors: 'Couleurs sans fausse note, mais sans accord vraiment marquant',
      silhouette: 'Silhouette sage : pas de jeu de volumes ni de longueurs',
      weather: 'Pas tout à fait le bon niveau de chaleur pour ce temps',
      occasion: std(fs) > 0.7 ? 'Pièces de styles un peu différents : l’ensemble manque d’unité' : `Un peu en décalage avec « ${label} »`,
    };
    if (weak) cons.push(why[weak.key]);
  }
  return {
    note,
    verdict: verdictOf(note),
    parts: list.map(({ key, label: l, note: n }) => ({ key, label: l, note: n })),
    good: [...new Set(good)].slice(0, 3),
    better: cons.slice(0, 4),
    weatherKnown: weather != null,
    outerMissing: unsure,
    future: !!ctx.future,
  };
}

/**
 * La pièce de ton dressing qui aurait le plus amélioré la tenue (une seule à changer ou ajouter),
 * en respectant la règle « pas deux jours de suite ». null si rien ne fait gagner au moins 1 point
 * ou si la tenue corrigée resterait moyenne.
 */
export function bestSwap(ctx, slots, base) {
  const ref = base || rateOutfit(ctx, slots);
  if (!ref) return null;
  const blocks = repeatBlocks((ctx.history || []).filter((o) => o.id !== ctx.outfitId), ctx.date, ctx.items || []);
  const used = new Set(CORE_SLOTS.map((k) => slots[k]?.id).filter(Boolean));
  const pool = (ctx.items || []).filter((i) => (i.status || 'active') !== 'archived' && !used.has(i.id) && !blocks.has(i.id));
  let best = null;
  for (const slot of ['top', 'knit', 'bottom', 'outer', 'shoes']) {
    if (slot === 'outer' && ctx.outerUnknown && !slots.outer) continue; // une veste non notée n'est pas une veste à ajouter
    if (slot === 'top' && slots.dress) continue;
    if (slot === 'bottom' && slots.dress) continue;
    const cands = slot === 'knit' ? pool.filter(isMidLayer) : pool.filter((i) => i.category === slot);
    for (const it of cands) {
      const r = rateOutfit(ctx, { ...slots, [slot]: it });
      const gain = slots[slot] ? 1 : 1.5; // ajouter une pièce doit vraiment valoir le coup
      // seulement si la tenue devient vraiment bonne (pas une veste légère par 3° pour corriger les couleurs)
      if (r && r.note >= Math.max(ref.note + gain, 5.5) && (!best || r.note > best.note)) best = { slot, from: slots[slot] || null, to: it, note: r.note };
    }
  }
  return best;
}
