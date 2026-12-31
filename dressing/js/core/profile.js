// Profil de style calculé à partir de ton dressing, de ce que tu portes et de tes réactions.

import { colorByName, colorInfo } from './colors.js';
import { typeInfo, CATEGORIES } from './taxonomy.js';
import { wearCountMap, lastWornMap } from './engine.js';
import { daysBetween, dayKey } from './util.js';
import { answeredCount } from './questions.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);

const STYLE_TITLES = {
  Minimaliste: 'Minimaliste',
  Classique: 'Classique',
  Casual: 'Casual',
  Chic: 'Chic',
  Streetwear: 'Street',
  Sportswear: 'Sport',
  Business: 'Business',
  Preppy: 'Preppy',
  Bohème: 'Bohème',
  Vintage: 'Vintage',
  Rock: 'Rock',
  Workwear: 'Workwear',
  Romantique: 'Romantique',
  'Avant-garde': 'Avant-garde',
};

function formalityLabel(f) {
  if (!f) return '';
  if (f < 1.8) return 'Plutôt décontracté';
  if (f < 2.5) return 'Décontracté soigné';
  if (f < 3.3) return 'Smart casual';
  return 'Habillé';
}

export function computeProfile(items, history, memory = {}, prefs = {}) {
  const active = (items || []).filter((i) => (i.status || 'active') !== 'archived');
  const wear = wearCountMap(history);
  const last = lastWornMap(history);
  const today = dayKey();
  const worn = (history || []).filter((o) => o.status === 'worn');

  // Palette : la couleur principale de chaque pièce, comptée une fois (les couleurs secondaires,
  // comme les bandes d'une basket, n'y entrent pas). Au-delà de 10 couleurs, le reste est regroupé dans « Autres ».
  const colorW = {};
  for (const it of active) {
    const c = it.colors?.[0];
    if (!c?.name) continue;
    colorW[c.name] = (colorW[c.name] || 0) + 1;
  }
  const totalC = sum(Object.values(colorW)) || 1;
  const sorted = Object.entries(colorW).sort((a, b) => b[1] - a[1]);
  const top = sorted.length > 10 ? sorted.slice(0, 9) : sorted;
  const palette = top.map(([name, n]) => ({ name, hex: colorByName(name)?.hex || active.find((i) => i.colors?.[0]?.name === name)?.colors[0].hex || '#999', share: n / totalC, count: n }));
  const rest = sorted.slice(top.length).reduce((a, [, n]) => a + n, 0);
  if (rest) palette.push({ name: 'Autres', hex: 'repeating-linear-gradient(135deg, #8e8e93 0 3px, #c7c7cc 3px 6px)', share: rest / totalC, count: rest, other: true });

  // Styles
  const styleW = {};
  for (const it of active) for (const st of it.styles || []) styleW[st] = (styleW[st] || 0) + 1 + (wear[it.id] || 0) * 0.5;
  for (const st of prefs.likedStyles || []) styleW[st] = (styleW[st] || 0) + 2;
  for (const [st, v] of Object.entries(memory.style || {})) styleW[st] = (styleW[st] || 0) + v * 2;
  for (const st of prefs.dislikedStyles || []) delete styleW[st];
  const totalS = sum(Object.values(styleW).map((v) => Math.max(0, v))) || 1;
  const styles = Object.entries(styleW)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, v]) => ({ name, share: v / totalS }));

  const withColor = active.filter((i) => i.colors?.[0]);
  const neutralShare = withColor.length ? withColor.filter((i) => colorInfo(i.colors[0]).neutral).length / withColor.length : 0;
  const formality = mean(active.map((i) => i.formality ?? typeInfo(i.type, i.category).formality ?? 2));

  let title = 'À découvrir';
  if (styles.length) {
    title = STYLE_TITLES[styles[0].name] || styles[0].name;
    if (styles[1] && styles[1].share > 0.12) title += ' · ' + (STYLE_TITLES[styles[1].name] || styles[1].name).toLowerCase();
  }
  const accent = palette.find((p) => !colorInfo(p).neutral);
  const paletteLabel = !palette.length
    ? ''
    : neutralShare >= 0.75
      ? 'Palette neutre'
      : accent
        ? `Base neutre et touches de ${accent.name.toLowerCase()}`
        : 'Palette nuancée';

  // Statistiques
  const last30 = worn.filter((o) => daysBetween(o.date, today) <= 30);
  const used30 = new Set(last30.flatMap((o) => o.ids || []));
  const utilization = active.length ? used30.size / active.length : 0;
  const favorites = active
    .filter((i) => wear[i.id])
    .sort((a, b) => (wear[b.id] || 0) - (wear[a.id] || 0))
    .slice(0, 4)
    .map((i) => ({ item: i, count: wear[i.id] }));
  const sleeping = active
    .filter((i) => i.category !== 'accessory')
    .filter((i) => {
      if (last[i.id]) return daysBetween(last[i.id], today) > 60;
      return worn.length > 10 && i.createdAt && (Date.now() - i.createdAt) / 86400000 > 45;
    })
    .slice(0, 6);
  const byCategory = CATEGORIES.map((c) => ({ ...c, count: active.filter((i) => i.category === c.id).length }));
  const likes = (memory.events || []).filter((e) => e.type === 'like').length;
  const dislikes = (memory.events || []).filter((e) => e.type === 'dislike').length;
  const streak = computeStreak(worn, today);
  const spend = active.filter((i) => i.price > 0);
  const costPerWear = spend.length
    ? sum(spend.map((i) => i.price)) / Math.max(1, sum(spend.map((i) => wear[i.id] || 0)))
    : null;

  // Confiance : plus tu donnes de retours (et de réponses aux questions), plus le profil est fiable
  const signals = worn.length + worn.filter((o) => o.stars).length * 2 + likes * 2 + dislikes * 2 + active.filter((i) => i.voice?.length).length + answeredCount(prefs) * 1.5;
  const confidence = Math.min(1, signals / 40);

  return {
    title,
    paletteLabel,
    formalityLabel: formalityLabel(formality),
    palette,
    styles,
    neutralShare,
    formality,
    confidence,
    stats: {
      pieces: active.length,
      worn: worn.length,
      likes,
      dislikes,
      utilization,
      streak,
      costPerWear,
    },
    favorites,
    sleeping,
    byCategory,
  };
}

function computeStreak(worn, today) {
  const days = new Set(worn.map((o) => o.date));
  let n = 0;
  let d = today;
  const toKey = (k, delta) => {
    const [y, m, j] = k.split('-').map(Number);
    const dt = new Date(y, m - 1, j + delta, 12);
    return dayKey(dt);
  };
  if (!days.has(d)) d = toKey(d, -1);
  while (days.has(d)) {
    n++;
    d = toKey(d, -1);
  }
  return n;
}
