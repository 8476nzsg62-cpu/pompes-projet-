// Aperçu de la tenue de demain : la tenue, sa note, la météo et ses caractéristiques.
import { html, useMemo, useStore, openSheet, Sheet, Thumb } from './kit.js';
import { Icon, WeatherIcon } from './icons.js';
import { OutfitBoard, toRecord, localTitle } from './outfit.js';
import { TryOnRow } from './tryon3d.js';
import { rateOutfit, fmtNote } from '../core/rating.js';
import { OCC } from '../core/taxonomy.js';
import { formatLongDate, parseDayKey } from '../core/util.js';
import { RatingCard, consFor, noteColor, noteSoft } from './rating.js';
import { planTomorrow, planRecord, weekPlans } from './outfit-notify.js';
import { currentOutfit, WearTips } from './today.js';
import * as store from '../core/store.js';

/** Tenue de demain + sa note (null s'il n'y a pas encore la météo de demain). */
export function tomorrowPlan(st, { ctx, main, worn, weather }) {
  // le soir, la tenue principale est déjà celle de demain (sauf si celle du jour est portée)
  if (!main || !weather?.tomorrow || (weather.forTomorrow && !worn)) return null;
  const plan = planTomorrow({ ctx, main, worn, weather, profile: st.profile, outfits: st.outfits, items: st.items, plans: st.plans });
  return plan ? finishPlan(plan) : null;
}

/** Ajoute la note et le titre à une tenue prévue. */
export const finishPlan = (plan) => ({
  ...plan,
  rating: rateOutfit({ ...plan.ctx, future: true, proposal: true }, plan.outfit.slots),
  title: plan.outfit.title || localTitle(plan.outfit, plan.ctx),
});

/** Tenue prévue un autre jour de la semaine. */
function dayPlan(st, cur, date) {
  for (const p of weekPlans({ ...cur, profile: st.profile, outfits: st.outfits, items: st.items, plans: st.plans })) if (p.date === date) return finishPlan(p);
  return null;
}

const dayName = (date) => {
  const s = formatLongDate(parseDayKey(date));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function WeatherLine({ w, full = false }) {
  if (!w) return null;
  return html`<span class="tm-wx"><${WeatherIcon} sky=${w.daySky || w.sky} isDay=${true} />
    <b>${Math.round(w.max ?? w.temp)}°</b><span>${Math.round(w.min ?? w.temp)}° · ${w.label}${full && w.rainProb >= 30 ? ` · pluie ${Math.round(w.rainProb)} %` : ''}</span></span>`;
}

/** Carte compacte « Demain », sous la tenue du jour. */
export function TomorrowCard({ plan, week = false }) {
  const more = week ? html`<button class="btn block soft tm-week" onClick=${() => openSheet('week')}><${Icon} name="calendar" />Ma semaine à l'avance</button>` : null;
  // le soir, la tenue affichée est déjà celle de demain : il reste l'accès à la semaine
  if (!plan) return more && html`<section class="section">${more}</section>`;
  const { outfit, rating, ctx } = plan;
  // une seule ligne : le point faible s'il y en a un, sinon le point fort
  const con = consFor(rating, null, 1)[0]; // la carte ne montre pas les conseils météo : rien à dédoublonner
  const tags = (outfit.reasons || []).filter((r) => r.icon !== 'occasion').slice(0, con ? 0 : 1);
  return html`<section class="section">
    <h2 class="section-title">Demain <small>${dayName(plan.date)}</small></h2>
    <button class="card tomorrow" onClick=${() => openSheet('tomorrow')} aria-label="Voir la tenue de demain">
      <div class="tm-art"><${OutfitBoard} outfit=${outfit} mini /></div>
      <div class="tm-info">
        <${WeatherLine} w=${ctx.weather} />
        <div class="tm-title">${plan.title}</div>
        ${rating
          ? html`<div class="tm-note"><span class="tm-score" style=${`color:${noteColor(rating.note)};background:${noteSoft(rating.note)}`}>${fmtNote(rating.note)}</span><span class="tm-verdict">${rating.verdict}<small>${OCC[ctx.occasion]?.label || ''}${plan.chosen ? ' · gardée' : ''}</small></span></div>`
          : null}
        <ul class="tm-tags">
          ${tags.map((r) => html`<li><${Icon} name=${r.icon} />${r.text}</li>`)}
          ${con ? html`<li class="con"><${Icon} name="info" />${con}</li>` : null}
        </ul>
      </div>
      <${Icon} name="chevronRight" class="tm-chev" />
    </button>
    ${more}
  </section>`;
}

/** Détail de la tenue de demain : note, raisons, conseils de port, autre idée, la garder. */
export function TomorrowSheet({ id, closing, date }) {
  const st = useStore();
  const plan = useMemo(() => {
    const cur = currentOutfit(st);
    return date && date !== st.weather?.tomorrow?.date ? dayPlan(st, cur, date) : tomorrowPlan(st, cur);
  }, [date, st.items, st.outfits, st.weather, st.day, st.plans, st.profile, st.memory]);
  if (!plan) {
    return html`<${Sheet} id=${id} closing=${closing} title="Demain"><p class="muted">La météo de demain n'est pas encore disponible : ajoute ta ville dans la météo.</p><//>`;
  }
  const { outfit, rating, ctx } = plan;
  const isTomorrow = plan.date === st.weather?.tomorrow?.date;
  const another = async () => {
    const shown = [...new Set([...(plan.shown || []), outfit.key])];
    // on retient seulement les tenues déjà vues : la suivante est recalculée
    await store.setPlan(plan.date, { occasion: plan.ctx.occasion, planned: true, week: !!plan.week, shown });
  };
  const keep = async () => {
    await store.setPlan(plan.date, planRecord(plan, { chosen: !plan.chosen }));
    store.toast(plan.chosen ? 'Je te proposerai autre chose' : isTomorrow ? 'Gardée pour demain' : 'Tenue gardée', { icon: plan.chosen ? 'refresh' : 'checkCircle' });
  };
  const onPiece = (p) => openSheet('swap', {
    slot: p.role === 'accessory' ? 'accessory' : p.role,
    current: p.item,
    outfit,
    ctx: plan.ctx,
    onPick: async (picked) => {
      const { describeOutfit, isBelt } = await import('../core/engine.js');
      const slots = { ...outfit.slots };
      let accessories = [...(outfit.accessories || [])];
      if (p.role === 'accessory') {
        accessories = accessories.filter((a) => a.id !== p.item.id);
        if (picked) accessories.push(picked);
      } else {
        slots[p.role] = picked || null;
        if (p.role === 'dress' && picked) { slots.top = null; slots.bottom = null; }
      }
      const o = describeOutfit({ ...plan.ctx, noBelt: outfit.noBelt || (isBelt(p.item) && !picked) }, slots, accessories);
      await store.setPlan(plan.date, { ...toRecord(o), title: '', occasion: plan.ctx.occasion, planned: true, chosen: true, week: !!plan.week, shown: plan.shown || [] });
    },
  });
  const choose = (o) => store.setPlan(plan.date, { ...toRecord(o), title: '', occasion: plan.ctx.occasion, planned: true, chosen: true, week: !!plan.week, shown: plan.shown || [] });
  return html`<${Sheet} id=${id} closing=${closing} title=${isTomorrow ? 'Demain' : dayName(plan.date).replace(/ \d.*/, '')}>
    <div class="tm-head">
      <div class="footnote">${dayName(plan.date)}</div>
      <h3 class="outfit-title">${plan.title}</h3>
      <${WeatherLine} w=${ctx.weather} full />
    </div>
    <${OutfitBoard} outfit=${outfit} onPiece=${onPiece} />
    <p class="caption center" style="margin:8px 0 12px"><${Icon} name="shuffle" style="width:13px;height:13px;vertical-align:-2px" /> Touche une pièce pour l'échanger</p>
    <div class="outfit-actions two outfit-actions-top" style="margin-top:0">
      <button class="btn icon" onClick=${another} aria-label="Autre idée pour ce jour"><${Icon} name="shuffle" /></button>
      <button class=${'btn ' + (plan.chosen ? 'soft' : 'primary')} onClick=${keep}><${Icon} name=${plan.chosen ? 'checkCircle' : 'check'} />${plan.chosen ? (isTomorrow ? 'Gardée pour demain' : 'Gardée') : isTomorrow ? 'Je la garde pour demain' : 'Je la garde'}</button>
    </div>
    <${TryOnRow} outfit=${outfit} ctx=${plan.ctx} onChoose=${choose} />
    ${rating ? html`<${RatingCard} rating=${rating} />` : null}
    <ul class="reasons" style="margin-top:14px">
      ${(outfit.reasons || []).map((r) => html`<li><${Icon} name=${r.icon === 'occasion' ? 'checkCircle' : r.icon} />${r.text}</li>`)}
    </ul>
    <${WearTips} tips=${outfit.wear} />
    ${outfit.tips?.length ? html`<div class="tips">${outfit.tips.map((t) => html`<div class="tip"><${Icon} name="umbrella" />${t}</div>`)}</div>` : null}
    <div class="group" style="margin-top:16px">
      ${outfit.items.map((it) => html`<button class="cell" onClick=${() => openSheet('item', { itemId: it.id })}><${Thumb} item=${it} /><span class="label">${it.name}</span><${Icon} name="chevronRight" class="chev" /></button>`)}
    </div>
  <//>`;
}
