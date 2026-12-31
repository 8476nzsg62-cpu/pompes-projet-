// Le récap du mois : la tenue préférée, la moins aimée, le vêtement le plus porté, celui resté au placard,
// les couleurs du mois et le duo le plus porté. Tout vient du calendrier, rien n'est inventé.
import { addDays, dayKey, parseDayKey, seasonOf } from './util.js';
import { lastWornMap } from './engine.js';

export const WRAP_MIN = 4; // en dessous, un mois n'a pas grand-chose à raconter
const CLOTHES = ['top', 'knit', 'outer', 'bottom', 'dress'];

const lastDay = (month) => { const [y, m] = month.split('-').map(Number); return dayKey(new Date(y, m, 0, 12)); };

/** Une tenue portée par jour (la plus récente en date d'ajout), du 1er au dernier jour. */
export function wornIn(outfits, month) {
  const by = {};
  for (const o of outfits || []) if (o.status === 'worn' && o.date?.startsWith(month) && !by[o.date]) by[o.date] = o;
  return Object.values(by).sort((a, b) => a.date.localeCompare(b.date));
}

/** Les mois qui ont leur récap, du plus récent au plus ancien. Le mois en cours n'y est que le dernier jour. */
export function wrapMonths(outfits, today = dayKey()) {
  const now = today.slice(0, 7), months = [...new Set((outfits || []).filter((o) => o.status === 'worn' && o.date).map((o) => o.date.slice(0, 7)))];
  return months.filter((m) => (m < now || (m === now && today === lastDay(m))) && wornIn(outfits, m).length >= WRAP_MIN).sort().reverse();
}

/** Le récap à annoncer aujourd'hui : du dernier jour du mois au 7 du mois suivant, jusqu'à ce qu'il soit vu. */
export function wrapDue(outfits, today = dayKey(), seen = '') {
  const month = today === lastDay(today.slice(0, 7)) ? today.slice(0, 7) : Number(today.slice(8)) <= 7 ? addDays(today.slice(0, 8) + '01', -1).slice(0, 7) : null;
  return month && !(seen >= month) && wrapMonths(outfits, today).includes(month) ? month : null;
}

/**
 * Le récap d'un mois. note(tenue) → la note sur 10 de l'app, qui départage deux tenues et sert quand il n'y a pas d'étoiles.
 * fav et least disent d'où vient leur place : `by` vaut 'stars' (tes étoiles) ou 'note' (celle de l'app).
 */
export function monthWrap({ month, outfits, items, note = () => null }) {
  const byId = Object.fromEntries(items.map((i) => [i.id, i])), days = wornIn(outfits, month).filter((o) => (o.ids || []).some((id) => byId[id]));
  if (days.length < WRAP_MIN) return null;
  const wear = {}, dates = {}, pairs = {}, tint = {};
  for (const o of days) {
    const on = [...new Set(o.ids)].map((id) => byId[id]).filter((i) => i && CLOTHES.includes(i.category));
    for (const it of on) {
      wear[it.id] = (wear[it.id] || 0) + 1;
      (dates[it.id] ||= []).push(o.date);
      const c = it.colors?.[0]; // la couleur principale seulement
      if (c?.name) { const t = (tint[c.name] ||= { name: c.name, hex: {}, n: 0 }); t.n++; t.hex[c.hex] = (t.hex[c.hex] || 0) + 1; }
    }
    on.forEach((a, i) => on.slice(i + 1).forEach((b) => { const k = [a.id, b.id].sort().join('|'), p = (pairs[k] ||= { ids: [a.id, b.id], n: 0, stars: 0 }); p.n++; p.stars += (o.stars || 3) - 3; }));
  }
  // la tenue préférée et la moins aimée : tes étoiles d'abord, la note de l'app pour départager ou à défaut
  const rows = days.map((o) => ({ o, stars: o.stars || 0, note: note(o) ?? 0 }));
  const best = (list, s) => [...list].sort((a, b) => s * (b.stars - a.stars) || s * (b.note - a.note) || b.o.date.localeCompare(a.o.date))[0];
  const show = (r, by) => r && { outfit: r.o, stars: r.stars, note: r.note, by };
  const rated = rows.filter((r) => r.stars), liked = rated.filter((r) => r.stars >= 3), blank = rows.filter((r) => !r.stars);
  const top = liked.length ? best(liked, 1) : best(blank.length ? blank : rows, 1), fav = show(top, liked.length ? 'stars' : 'note');
  const rest = rated.filter((r) => r !== top), low = rest.length ? best(rest, -1) : null;
  const least = low && (low.stars <= 3 || low.stars < top.stars) ? show(low, 'stars') : show(best(blank.filter((r) => r !== top), -1), 'note');
  // le plus porté ; à égalité, la pièce que tu préfères
  const like = (it) => it.rating ?? 3, clothes = items.filter((i) => CLOTHES.includes(i.category));
  const first = clothes.filter((i) => wear[i.id]).sort((a, b) => wear[b.id] - wear[a.id] || like(b) - like(a))[0];
  // le moins porté : une pièce de saison, dans ton dressing depuis une semaine au moins
  const end = lastDay(month), season = seasonOf(parseDayKey(`${month}-15`)), last = lastWornMap(outfits.filter((o) => o.date <= end));
  const there = clothes.filter((i) => i !== first && (i.status || 'active') !== 'archived' && !(i.createdAt && dayKey(new Date(i.createdAt)) > addDays(end, -7)));
  const inSeason = there.filter((i) => !i.seasons?.length || i.seasons.includes(season)), pool = inSeason.length ? inSeason : there;
  const idle = [...pool].sort((a, b) => (wear[a.id] || 0) - (wear[b.id] || 0) || (last[a.id] || '').localeCompare(last[b.id] || '') || like(b) - like(a))[0];
  const total = Object.values(tint).reduce((n, t) => n + t.n, 0), duo = Object.values(pairs).sort((a, b) => b.n - a.n || b.stars - a.stars)[0];
  return {
    month, count: days.length, pieces: Object.keys(wear).length, days: Number(end.slice(8)),
    fav, least,
    most: first ? { item: first, n: wear[first.id], dates: dates[first.id] } : null,
    idle: idle && (wear[idle.id] || 0) < wear[first?.id] ? { item: idle, n: wear[idle.id] || 0, last: last[idle.id] || null, others: pool.filter((i) => i !== idle && !wear[i.id]).length } : null,
    colors: Object.values(tint).sort((a, b) => b.n - a.n).slice(0, 5).map((t) => ({ name: t.name, hex: Object.entries(t.hex).sort((a, b) => b[1] - a[1])[0][0], share: Math.round((t.n / total) * 100) })),
    duo: duo?.n >= 2 ? { items: duo.ids.map((id) => byId[id]), n: duo.n } : null,
    top: Object.entries(wear).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id]) => byId[id]),
  };
}
