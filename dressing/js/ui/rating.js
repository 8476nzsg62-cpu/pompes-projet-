// Affichage de la note d'une tenue (calendrier, fiche d'une tenue portée, ajout d'un jour passé).
import { html, ScoreRing, Sheet } from './kit.js';
import { Icon } from './icons.js';
import { CORE_SLOTS } from '../core/engine.js';
import { rateOutfit, fmtNote } from '../core/rating.js';
import { weatherFromRecord, fetchDayWeather, compactWeather } from '../core/weather.js';
import { slotsFromIds } from './outfit.js';
import * as store from '../core/store.js';
import { dayKey } from '../core/util.js';

/** Couleur d'une note : vert, bleu, orange, rouge. */
export const noteColor = (n) => (n >= 8 ? 'var(--good)' : n >= 6 ? 'var(--accent)' : n >= 4 ? 'var(--warn)' : 'var(--bad)');
/** Fond léger de la même couleur, pour une pastille. */
export const noteSoft = (n) => (n >= 8 ? 'var(--good-soft)' : n >= 6 ? 'var(--accent-soft)' : n >= 4 ? 'var(--warn-soft)' : 'var(--bad-soft)');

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

export function rateRecord(rec, profile, byId) {
  return rateOutfit({ date: rec.date, weather: weatherFromRecord(rec.weather), occasion: rec.occasion || 'casual', prefs: profile }, recSlots(rec, byId));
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
        <div class="footnote">Ma note sur 10${rating.weatherKnown ? (rating.future ? ', avec la météo prévue' : ', avec la météo du jour') : ' (sans la météo de ce jour)'}</div>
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
  const remark = rating.better[0] || rating.good[0] || '';
  return html`<div class="rating-mini">
    <span class="mini-note" style=${`background:${noteColor(rating.note)}`}>${fmtNote(rating.note)}</span>
    <span class="grow"><b>${rating.verdict}</b>${remark ? html`<small>${remark}</small>` : null}</span>
  </div>`;
}

/** « Pourquoi cette note ? » : le détail (couleurs, silhouette, météo, occasion), les points forts et faibles. */
export function RatingSheet({ id, closing, rating, swap }) {
  if (!rating) return null;
  return html`<${Sheet} id=${id} closing=${closing} title=${`Pourquoi ${fmtNote(rating.note)}/10`}>
    <${RatingCard} rating=${rating} swap=${swap} />
    <p class="footnote" style="margin:0 4px">Chaque critère est noté sur 10. La note finale suit leur moyenne, tirée vers le bas par le plus faible, et chaque point faible retire un peu.</p>
  <//>`;
}
