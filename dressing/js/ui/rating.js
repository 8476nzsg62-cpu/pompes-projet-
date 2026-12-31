// Affichage de la note d'une tenue (calendrier, fiche d'une tenue portée, ajout d'un jour passé).
import { html, ScoreRing, Sheet, Stars, STAR_WORD } from './kit.js';
import { Icon } from './icons.js';
import { CORE_SLOTS, weatherPlan, isMidOuter, coversMid } from '../core/engine.js';
import { rateOutfit, outerDue, fmtNote } from '../core/rating.js';
import { weatherFromRecord, fetchDayWeather, compactWeather } from '../core/weather.js';
import { slotsFromIds } from './outfit.js';
import * as store from '../core/store.js';
import { dayKey } from '../core/util.js';

/** Couleur d'une note : vert, bleu, orange, rouge. */
export const noteColor = (n) => (n >= 8 ? 'var(--good)' : n >= 6 ? 'var(--accent)' : n >= 4 ? 'var(--warn)' : 'var(--bad)');
/** Fond léger de la même couleur, pour une pastille. */
export const noteSoft = (n) => (n >= 8 ? 'var(--good-soft)' : n >= 6 ? 'var(--accent-soft)' : n >= 4 ? 'var(--warn-soft)' : 'var(--bad-soft)');

const LOOK_STARS = {
  0: 'Touche une étoile : je m’en sers pour choisir tes prochaines tenues.',
  1: 'Je ne mettrai presque plus ces pièces ensemble.',
  2: 'Je mettrai moins souvent ces pièces ensemble.',
  3: 'Rien ne change dans ce que je te propose.',
  4: 'Je te proposerai plus souvent des tenues comme celle-ci.',
  5: 'Je te proposerai bien plus souvent des tenues comme celle-ci.',
};

/** Ta note à toi sur une tenue portée, en étoiles. La même étoile une deuxième fois l'enlève. */
export function MyStars({ outfitId, stars = 0 }) {
  const rate = async (v) => {
    const cur = store.getState().outfits.find((o) => o.id === outfitId);
    if (!cur) return;
    const next = v === (cur.stars || 0) ? 0 : v;
    await store.saveOutfit({ ...cur, stars: next });
    store.toast(next ? `${next} étoile${next > 1 ? 's' : ''} · ${STAR_WORD[next]}` : 'Note enlevée', { icon: next ? 'starFill' : 'star' });
  };
  return html`<div class="rate-card worn-rate">
    <div class="rate-head"><span class="rate-label">Ta note</span><span class="rate-word">${STAR_WORD[stars] || ''}</span></div>
    <${Stars} value=${stars} onChange=${rate} />
    <p class="footnote" style="margin:6px 0 0">${LOOK_STARS[stars] || LOOK_STARS[0]}</p>
  </div>`;
}

/** Pastille de note : « 7,5 » dans la couleur de la note. */
export function NotePill({ rating, small = false }) {
  if (!rating) return null;
  return html`<span class=${'note-pill' + (small ? ' small' : '')} style=${`color:${noteColor(rating.note)};background:${noteSoft(rating.note)}`} aria-label=${`Note ${fmtNote(rating.note)} sur 10 : ${rating.verdict}`}>${fmtNote(rating.note)}<small>/10</small></span>`;
}

// Remarques déjà dites dans les conseils météo de la tenue (couches légères, pluie) : on ne les répète pas.
const SAID_IN_TIPS = [
  [/^Couches légères/, /couches sous ta veste/i],
  [/^Pluie/, /^Pluie probable/],
];
/** Points faibles d'une tenue à afficher à côté de ses points forts, sans doublon avec ses conseils. */
export function consFor(rating, outfit, max = 3) {
  if (!rating) return [];
  const tips = outfit?.tips || [];
  return rating.better.filter((b) => !SAID_IN_TIPS.some(([a, t]) => a.test(b) && tips.some((x) => t.test(x)))).slice(0, max);
}

/** Cases d'une tenue enregistrée (identifiants) → pièces. */
export function recSlots(rec, byId) {
  if (rec.slots) return Object.fromEntries(CORE_SLOTS.map((k) => [k, rec.slots[k] ? byId[rec.slots[k]] || null : null]));
  return slotsFromIds(rec.ids, byId).slots;
}

/** Il faisait assez froid pour une veste, mais aucune n'est notée (et tu n'as pas dit « sans veste »). */
export function outerMissing(rec, profile, byId) {
  if (!rec || rec.noOuter || recSlots(rec, byId).outer) return false;
  return outerDue(weatherPlan(weatherFromRecord(rec.weather), profile), { occasion: rec.occasion || 'casual', prefs: profile });
}

/** Les jours portés où il manque la veste, du plus récent au plus ancien. */
export function missingOuters(outfits, profile, byId) {
  const today = dayKey();
  return outfits
    .filter((o) => o.status === 'worn' && o.date && o.date <= today && (o.ids || []).some((id) => byId[id]) && outerMissing(o, profile, byId))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * Touche une veste : la met ou l'enlève. Une surchemise (ou un blazer) et un vrai manteau peuvent
 * se porter ensemble : la surchemise passe alors dessous, s'il n'y a pas déjà un pull.
 */
export function toggleOuter({ outer, knit }, id, byId) {
  if (outer === id) return byId[knit]?.category === 'outer' ? { outer: knit, knit: null } : { outer: null, knit };
  if (knit === id) return { outer, knit: null };
  const cur = byId[outer];
  const it = byId[id];
  if (cur && !knit && isMidOuter(cur) && coversMid(it)) return { outer: id, knit: outer };
  if (cur && !knit && isMidOuter(it) && coversMid(cur)) return { outer, knit: id };
  return { outer: id, knit };
}

/** La même tenue avec d'autres vestes : cases et liste des pièces remises d'accord. */
export function withOuter(rec, sel, byId, noOuter = false) {
  const cur = recSlots(rec, byId);
  const slots = { ...Object.fromEntries(CORE_SLOTS.map((k) => [k, cur[k]?.id || null])), outer: sel.outer || null, knit: sel.knit || null };
  const gone = new Set([cur.outer?.id, cur.knit?.id, rec.slots?.outer, rec.slots?.knit]);
  const core = CORE_SLOTS.map((k) => slots[k]).filter(Boolean);
  const rest = (rec.ids || []).filter((id) => !core.includes(id) && !gone.has(id));
  return { ...rec, slots, ids: [...core, ...rest], noOuter: !slots.outer && noOuter };
}

export function rateRecord(rec, profile, byId) {
  const ctx = { date: rec.date, weather: weatherFromRecord(rec.weather), occasion: rec.occasion || 'casual', prefs: profile, outerUnknown: outerMissing(rec, profile, byId) };
  return rateOutfit(ctx, recSlots(rec, byId));
}

/** Météo du jour d'une tenue : celle d'aujourd'hui, ou celle d'un jour passé (Open-Meteo, gratuit). */
export async function weatherForDay(date) {
  const st = store.getState();
  if (date === dayKey() && st.weather && !st.weather.forTomorrow) return compactWeather(st.weather);
  const loc = st.settings.location;
  if (!loc) return null;
  return compactWeather(await fetchDayWeather(loc.lat, loc.lon, date));
}

const tried = new Set();
/** Ajoute (une seule fois) la météo du jour à une tenue qui n'en a pas, pour une note complète. */
export function ensureWeather(rec) {
  if (!rec || rec.weather || tried.has(rec.id)) return;
  tried.add(rec.id);
  weatherForDay(rec.date)
    .then((weather) => {
      if (!weather) return;
      const cur = store.getState().outfits.find((o) => o.id === rec.id);
      if (cur && !cur.weather) store.saveOutfit({ ...cur, weather });
    })
    .catch(() => {});
}

export function RatingCard({ rating, swap }) {
  if (!rating) return null;
  return html`<div class="card rating">
    <div class="rating-head">
      <${ScoreRing} score=${rating.note} />
      <div class="grow">
        <div class="rating-verdict">${rating.verdict}</div>
        <div class="footnote">Ma note sur 10${rating.weatherKnown ? (rating.future ? ', avec la météo prévue' : ', avec la météo du jour') : rating.outerMissing ? ', sans la météo : veste non notée' : ' (sans la météo de ce jour)'}</div>
      </div>
    </div>
    <div class="bars rating-bars">
      ${rating.parts.map(
        (p) => html`<div class="bar-row"><span>${p.label}</span><span class="bar"><i style=${`width:${p.note * 10}%;background:${noteColor(p.note)}`}></i></span><span>${fmtNote(p.note)}</span></div>`,
      )}
    </div>
    ${rating.good.length
      ? html`${rating.better.length ? html`<div class="rating-sub">Points forts</div>` : null}
          <ul class="reasons rating-list">
            ${rating.good.map((t) => html`<li><${Icon} name="checkCircle" style="color:var(--good)" />${t}</li>`)}
          </ul>`
      : null}
    ${rating.better.length
      ? html`<div class="rating-sub">${rating.good.length ? 'Points faibles' : 'À revoir'}</div>
          <ul class="reasons rating-list">
            ${rating.better.map((t) => html`<li><${Icon} name="info" style="color:var(--warn)" />${t}</li>`)}
          </ul>`
      : null}
    ${swap
      ? html`<div class="tip info"><${Icon} name="sparkles" /><span>${swap.from ? html`Avec <b>${swap.to.name}</b> au lieu de ${swap.from.name}` : html`En ajoutant <b>${swap.to.name}</b>`}, elle aurait eu <b>${fmtNote(swap.note)}/10</b>.</span></div>`
      : null}
  </div>`;
}

/** Version courte, sous le bouton d'enregistrement. */
export function RatingMini({ rating }) {
  if (!rating) return html`<div class="rating-mini muted">Choisis au moins un haut et un bas pour voir la note.</div>`;
  const remark = rating.outerMissing ? 'Veste non notée : ajoute-la pour une note complète' : rating.better[0] || rating.good[0] || '';
  return html`<div class="rating-mini">
    <span class="mini-note" style=${`background:${noteColor(rating.note)}`}>${fmtNote(rating.note)}</span>
    <span class="grow"><b>${rating.verdict}</b>${remark ? html`<small>${remark}</small>` : null}</span>
  </div>`;
}

/** « Pourquoi cette note ? » : le détail (une jauge par critère), les points forts et faibles. */
export function RatingSheet({ id, closing, rating, swap }) {
  if (!rating) return null;
  return html`<${Sheet} id=${id} closing=${closing} title=${`Pourquoi ${fmtNote(rating.note)}/10`}>
    <${RatingCard} rating=${rating} swap=${swap} />
    <p class="footnote" style="margin:0 4px">Chaque critère est noté sur 10. Couleurs, silhouette, météo et style comptent le plus : le plus faible tire la note vers le bas. L’occasion ne peut que la faire monter.</p>
  <//>`;
}
