// Note d'une tenue sur 10 : couleurs, silhouette, météo du jour et occasion, avec ce qui marche,
// ce qui pourrait être mieux et, si ça vaut le coup, la pièce qui l'aurait améliorée.

import {
  CORE_SLOTS, weatherPlan, occOf, occasionFit, weatherItemFit, comboWarmth, innerWarmth, innerTarget,
  wOf, fOf, shapeOf, isMidLayer, coversMid, NEEDS_TOP_UNDER, repeatBlocks,
} from './engine.js';
import { styleAnalysis } from './style.js';
import { harmonyFromInfos, colorInfo } from './colors.js';
import { typeInfo, fearsRain } from './taxonomy.js';
import { clamp } from './util.js';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
const half = (x) => Math.round(clamp(x, 1, 10) * 2) / 2;

export const VERDICTS = [
  [8.5, 'Excellente tenue'],
  [7, 'Belle tenue'],
  [5.5, 'Tenue correcte'],
  [4, 'Peut mieux faire'],
  [0, 'À revoir'],
];
export const verdictOf = (note) => VERDICTS.find(([min]) => note >= min)[1];

/** Écrit une note à la française : 7,5. */
export const fmtNote = (n) => String(n).replace('.', ',');

/**
 * ctx : { date, weather, occasion, prefs } — weather peut être null (jour sans météo connue).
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
  const colorRaw = st.parts.color + Math.max(-1.6, h.score) * 0.6 - (patterned >= 2 ? 0.35 * (patterned - 1) : 0) + st.parts.trend;
  const colors = half(6.4 + colorRaw * 4.2);
  if (colors >= 7.5 && (st.color || h.label)) good.push(st.color || h.label);

  // Silhouette : proportions, chaussures, superpositions
  let cutRaw = st.parts.cut + st.parts.shoes;
  if (c.knit) {
    const ks = shapeOf(c.knit);
    const ts = c.top ? shapeOf(c.top) : null;
    if (NEEDS_TOP_UNDER.includes(ks) && !c.top && !c.dress) { cutRaw -= 0.8; better.push(`${c.knit.name} se porte sur un haut`); }
    if (ks === 'turtleneck' && ['shirt', 'polo', 'turtleneck'].includes(ts)) { cutRaw -= 0.7; better.push('Col roulé sur un col de chemise ou de polo : à éviter'); }
    if (c.knit.category === 'outer' && !coversMid(c.outer)) {
      cutRaw -= 0.8;
      better.push(c.outer ? `${c.knit.name} sous ${c.outer.name} : deux vestes l’une sur l’autre. Garde-en une seule` : `${c.knit.name} se porte comme une veste, pas comme un pull`);
    }
  }
  const silhouette = half(7 + cutRaw * 5);
  if (silhouette >= 7.5 && st.silhouette) good.push(st.silhouette);

  // Météo du jour (si connue)
  let weather = null;
  const before = better.length;
  if (P.known) {
    const t = Math.round(P.realT ?? P.t);
    const diff = comboWarmth(c) - P.target;
    // petite marge : un léger écart de chaleur ne se sent pas vraiment
    // par temps froid, être trop couvert gêne peu (on ouvre son manteau)
    const over = P.t <= 8 ? 0.4 : 0.9;
    let w = 10 - 1.5 * Math.max(0, -diff - 0.8) - over * Math.max(0, diff - 1.5);
    if (diff < -2) better.push(`Pas assez chaud pour ${t}° ressentis`);
    else if (diff > (P.t <= 8 ? 4 : 3)) better.push(`Un peu trop chaud pour ${t}°`);
    for (const p of parts) {
      const f = weatherItemFit(p, P);
      if (f >= -0.35) continue;
      w -= Math.min(3, -f * 2.2);
      if (P.rain && fearsRain(p) && f > -1) better.push(`${p.name} craint la pluie`);
      else if (p.category === 'shoes' && shapeOf(p) === 'sandal') better.push(`${p.name} : pas par ce temps`);
      else better.push(P.t < 16 ? `${p.name} : trop léger pour ${t}°` : `${p.name} : trop chaud pour ${t}°`);
    }
    if (c.outer) {
      const ow = wOf(c.outer);
      if ((P.t <= 3 && ow < 4) || (P.t <= 9 && ow < 3)) { w -= 2; better.push(`${c.outer.name} : un peu léger pour ${t}°`); }
    } else if (P.t <= 9) { w -= 2.5; better.push(`Sans veste ni manteau par ${t}°`); }
    const short = innerTarget(P.t) - innerWarmth(c);
    if (short > 1) { w -= Math.min(2, short * 0.8); better.push('Couches légères sous la veste : tu auras froid en l’enlevant'); }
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
  const o = 7.2 + mean(fits) * 5 - std(fs) * 1.6;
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

  // Note globale : moyenne pondérée, tirée vers le bas par le point le plus faible
  const list = [
    { key: 'colors', label: 'Couleurs', note: colors, w: 0.3 },
    { key: 'silhouette', label: 'Silhouette', note: silhouette, w: 0.25 },
    ...(weather != null ? [{ key: 'weather', label: 'Météo', note: weather, w: 0.25 }] : []),
    { key: 'occasion', label: 'Occasion', note: occasion, w: 0.2 },
  ];
  const wsum = list.reduce((a, x) => a + x.w, 0);
  const avg = list.reduce((a, x) => a + x.note * x.w, 0) / wsum;
  // chaque point faible (sous 6) coûte en plus : une tenue n'est pas meilleure que son maillon faible
  const deficit = list.reduce((a, x) => a + Math.max(0, 6 - x.note), 0);
  const low = Math.min(...list.map((x) => x.note));
  // jamais moins de 2 : une tenue portée reste une tenue, les remarques disent quoi changer
  const note = half(Math.max(2, Math.min(avg - deficit * 0.4, low + 2.5)));
  return {
    note,
    verdict: verdictOf(note),
    parts: list.map(({ key, label: l, note: n }) => ({ key, label: l, note: n })),
    good: [...new Set(good)].slice(0, 3),
    better: [...new Set(better)].slice(0, 4),
    weatherKnown: weather != null,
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
    if (slot === 'top' && slots.dress) continue;
    if (slot === 'bottom' && slots.dress) continue;
    const cands = slot === 'knit' ? pool.filter(isMidLayer) : pool.filter((i) => i.category === slot);
    for (const it of cands) {
      const r = rateOutfit(ctx, { ...slots, [slot]: it });
      const gain = slots[slot] ? 1 : 1.5; // ajouter une pièce doit vraiment valoir le coup
      // seulement si la tenue devient vraiment bonne (pas une veste légère par 3° pour corriger les couleurs)
      if (r && r.note >= Math.max(ref.note + gain, 6.5) && (!best || r.note > best.note)) best = { slot, from: slots[slot] || null, to: it, note: r.note };
    }
  }
  return best;
}
