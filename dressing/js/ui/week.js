// Ta semaine à l'avance : une tenue par jour selon la météo, sans remettre les mêmes pièces d'un jour à
// l'autre. Chaque tenue se change, et deux jours s'échangent.
import { html, useState, useEffect, useStore, openSheet, Sheet, Spinner } from './kit.js';
import { Icon, WeatherIcon } from './icons.js';
import { OutfitBoard, toRecord } from './outfit.js';
import { canRepeat } from '../core/engine.js';
import { fmtNote } from '../core/rating.js';
import { parseDayKey } from '../core/util.js';
import { noteColor, noteSoft } from './rating.js';
import { weekPlans, planRecord } from './outfit-notify.js';
import { finishPlan } from './tomorrow.js';
import { currentOutfit } from './today.js';
import * as store from '../core/store.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const shortDay = (date) => cap(parseDayKey(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' }).replace(/ 1$/, ' 1er'));
const weekday = (date) => parseDayKey(date).toLocaleDateString('fr-FR', { weekday: 'long' });

/** Pièce remise deux jours de suite (possible seulement après un échange ou un choix à la main). */
function repeated(day, prev) {
  if (!prev) return null;
  const ids = new Set(prev.outfit.ids);
  return day.outfit.items.find((i) => !canRepeat(i) && ids.has(i.id)) || null;
}

function DayWeather({ w }) {
  return html`<span class="tm-wx"><${WeatherIcon} sky=${w.daySky || w.sky} isDay=${true} /><span><b>${Math.round(w.max)}°</b> / ${Math.round(w.min)}° · ${w.label}</span></span>`;
}

export function WeekSheet({ id, closing }) {
  const st = useStore();
  const [days, setDays] = useState([]);
  const [busy, setBusy] = useState(true);
  const [pair, setPair] = useState(null); // échange : null, [] puis [premier jour]

  // un jour à la fois, pour que l'écran reste fluide ; puis la semaine est gardée telle quelle
  useEffect(() => {
    let stop = false;
    const cur = currentOutfit(st);
    const plans = weekPlans({ ...cur, profile: st.profile, outfits: st.outfits, items: st.items, plans: st.plans });
    const out = [];
    setBusy(true);
    const step = () => {
      if (stop) return;
      const { value, done } = plans.next();
      if (!done) {
        out.push(finishPlan(value));
        setDays((old) => [...out, ...old.slice(out.length)]);
        setTimeout(step, 0);
        return;
      }
      setDays(out);
      setBusy(false);
      // le soir, la tenue de demain est celle déjà affichée : on la garde aussi pour demain matin
      const fresh = out.filter((p) => (p.same ? st.plans[p.date]?.ids?.join() !== p.outfit.ids.join() : !p.saved));
      if (fresh.length) store.setPlans(Object.fromEntries(fresh.map((p) => [p.date, planRecord({ ...p, week: true })])), { quiet: true });
    };
    step();
    return () => { stop = true; };
  }, [st.items, st.outfits, st.weather, st.day, st.plans, st.profile, st.memory]);

  const redo = async () => {
    const list = days.filter((d) => !d.chosen && !d.same);
    await store.setPlans(Object.fromEntries(list.map((d) => [d.date, { occasion: d.ctx.occasion, planned: true, week: true, shown: [...new Set([...(d.shown || []), d.outfit.key])] }])));
  };
  const tap = async (d) => {
    if (!pair) return openSheet('tomorrow', { date: d.date });
    if (!pair.length) return setPair([d.date]);
    if (pair[0] === d.date) return setPair([]);
    const a = days.find((x) => x.date === pair[0]);
    const put = (day, o) => ({ ...planRecord({ ...day, outfit: { ...o, title: '' }, shown: [] }, { chosen: true, week: true }), ...toRecord(o), title: '' });
    setPair(null);
    await store.setPlans({ [a.date]: put(a, d.outfit), [d.date]: put(d, a.outfit) });
    store.toast(`${cap(weekday(a.date))} et ${weekday(d.date)} échangés`, { icon: 'checkCircle' });
  };

  if (!st.weather?.days?.length) {
    return html`<${Sheet} id=${id} closing=${closing} title="Ma semaine"><p class="muted">La météo des prochains jours n'est pas encore disponible : ajoute ta ville dans la météo.</p><//>`;
  }
  return html`<${Sheet} id=${id} closing=${closing} title="Ma semaine" full>
    <p class="muted wk-intro">${pair ? (pair.length ? 'Touche maintenant l’autre jour.' : 'Touche les deux jours à échanger.') : 'Une tenue par jour selon la météo. Touche un jour pour la voir ou la changer.'}</p>
    <div class="wk-actions">
      <button class=${'btn small ' + (pair ? 'primary' : 'soft')} disabled=${days.length < 2} onClick=${() => setPair(pair ? null : [])}>${pair ? 'Annuler' : html`<${Icon} name="shuffle" />Échanger 2 jours`}</button>
      <button class="btn small soft" disabled=${busy || !!pair || !days.some((d) => !d.chosen && !d.same)} onClick=${redo}><${Icon} name="refresh" />Autres tenues</button>
    </div>
    <div class="wk-list">
      ${days.map((d, i) => {
        const twice = repeated(d, days[i - 1]);
        const on = pair?.[0] === d.date;
        return html`<button key=${d.date} class=${'card wk-day' + (pair ? ' picking' : '') + (on ? ' on' : '')} aria-pressed=${pair ? String(on) : undefined} onClick=${() => tap(d)}
          aria-label=${`${shortDay(d.date)} : ${d.title}${d.rating ? `, ${fmtNote(d.rating.note)} sur 10` : ''}`}>
          <div class="wk-art"><${OutfitBoard} outfit=${d.outfit} mini /></div>
          <div class="wk-info">
            <div class="wk-top"><b>${shortDay(d.date)}</b>${d.chosen ? html`<${Icon} name="checkCircle" class="wk-kept" />` : null}</div>
            <${DayWeather} w=${d.ctx.weather} />
            <div class="wk-title">${d.title}</div>
            ${twice ? html`<div class="wk-warn"><${Icon} name="info" />${twice.name} : déjà la veille</div>` : null}
          </div>
          ${d.rating ? html`<span class="tm-score" style=${`color:${noteColor(d.rating.note)};background:${noteSoft(d.rating.note)}`}>${fmtNote(d.rating.note)}</span>` : null}
        </button>`;
      })}
      ${busy && days.length < st.weather.days.length ? html`<div class="wk-wait"><${Spinner} /></div>` : null}
    </div>
    <p class="footnote wk-foot">Chaque matin, la tenue prévue t'attend dans « Aujourd'hui ». Si la météo change nettement, je l'adapte, sauf si tu l'as gardée (<${Icon} name="checkCircle" />).</p>
  <//>`;
}
