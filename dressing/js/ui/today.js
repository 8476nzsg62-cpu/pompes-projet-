// Onglet « Aujourd'hui » : la tenue du jour.
import { html, useState, useEffect, useMemo, useRef, useStore, openSheet, closeSheet, Sheet, Chips, ItemArt, Thumb, Empty, Spinner, isPhoto } from './kit.js';
import { Icon, WeatherIcon } from './icons.js';
import { OutfitBoard, hydrate, toRecord, localTitle } from './outfit.js';
import { recommend, alternativesFor, describeOutfit, isBelt, lastWornMap, repeatBlocks, blockLabel, needsKnit, weatherPlan } from '../core/engine.js';
import { heroOf, openDay } from './history.js';
import { OCCASIONS, OCC, CAT, detectOccasions, dominantOccasion } from '../core/taxonomy.js';
import { weatherAdvice, manualWeather, searchCity, geolocate, compactWeather, weatherFromRecord } from '../core/weather.js';
import { bestSwap, rateOutfit } from '../core/rating.js';
import { collarClash } from '../core/style.js';
import { rateRecord, recSlots, outerMissing, ensureWeather, RatingCard, NotePill, consFor } from './rating.js';
import * as store from '../core/store.js';
import { listen, voiceSupport } from '../core/voice.js';
import { dayKey, addDays, formatLongDate, greeting, seasonOf, agoLabel, parseDayKey, debounce } from '../core/util.js';
import { fetchTodayEvents } from '../core/notify.js';
import { syncOutfitImages } from './outfit-notify.js';
import { TomorrowCard, tomorrowPlan } from './tomorrow.js';

const SKIES = {
  clear: { a: '#4b9cf0', b: '#a7d3f8', ink: '#ffffff', sun: 'rgba(255, 233, 160, 0.85)' },
  partly: { a: '#6f9fd6', b: '#bcd5ee', ink: '#ffffff', sun: 'rgba(255, 236, 175, 0.55)' },
  cloudy: { a: '#7f8c9d', b: '#c5cdd8', ink: '#ffffff', sun: 'rgba(255, 255, 255, 0.25)' },
  fog: { a: '#9aa3ad', b: '#d3d7dc', ink: '#ffffff', sun: 'rgba(255, 255, 255, 0.3)' },
  drizzle: { a: '#5f7189', b: '#a8b5c6', ink: '#ffffff', sun: 'rgba(200, 220, 255, 0.25)' },
  rain: { a: '#4f6079', b: '#9aa9bd', ink: '#ffffff', sun: 'rgba(190, 210, 255, 0.2)' },
  storm: { a: '#38404f', b: '#7c8798', ink: '#ffffff', sun: 'rgba(255, 220, 120, 0.25)' },
  snow: { a: '#9fb8d6', b: '#dfe8f3', ink: '#1d1d1f', sun: 'rgba(255, 255, 255, 0.7)' },
  night: { a: '#1d2747', b: '#4c5c8c', ink: '#ffffff', sun: 'rgba(160, 180, 255, 0.35)' },
  none: { a: '#a9b4c2', b: '#d7dde5', ink: '#ffffff', sun: 'rgba(255, 255, 255, 0.4)' },
};

export function autoOccasion(day, profile) {
  const ids = [...detectOccasions(day.note), ...(day.events || []).flatMap((e) => detectOccasions(e.title))];
  if (ids.length) return dominantOccasion(ids);
  const d = parseDayKey(day.date).getDay();
  const weekend = d === 0 || d === 6;
  if (!weekend && (profile.occasions || []).includes('work')) return 'work';
  return 'casual';
}

/** Tenue principale du jour : celle portée, sinon celle choisie (si elle ne reprend pas hier), sinon la 1re idée. */
export function pickMain({ worn, day, recs, ctx, itemsById, blocks }) {
  if (worn) return hydrate(worn, ctx, itemsById);
  const cur = day.current;
  const clash = (cur?.ids || []).some((id) => blocks.has(id) && !recs.some((r) => r.ids.includes(id)));
  // une tenue préparée sans t-shirt, ou sans pull alors qu'il fait froid, laisse sa place (sauf si tu l'as gardée ou composée)
  const noTop = cur?.slots && !cur.slots.top && !cur.slots.dress && recs[0]?.slots.top;
  const noKnit = cur?.slots && !cur.slots.knit && recs[0]?.slots.knit && needsKnit(weatherPlan(ctx.weather, ctx.prefs), ctx);
  // pareil si le t-shirt et le pull se confondent au col, alors qu'il y a mieux
  // (les cases enregistrées ne gardent que les identifiants : il faut les pièces pour lire les couleurs)
  const mine = cur?.source === 'engine' && !cur.chosen ? hydrate(cur, ctx, itemsById) : null;
  const blur = mine && collarClash(mine.slots) && recs[0] && !collarClash(recs[0].slots);
  const bare = cur?.source === 'engine' && !cur.chosen && (noTop || noKnit || blur);
  if (cur && !clash && !bare) return hydrate(day.current, ctx, itemsById);
  return recs[0] || null;
}

/** Même calcul que l'écran Aujourd'hui, hors composant (réglages : préparer l'image). */
export function currentOutfit(st = store.getState()) {
  const { items, outfits, memory, weather, day, profile, settings } = st;
  const occasion = day.occasion || autoOccasion(day, profile);
  const itemsById = Object.fromEntries(items.map((i) => [i.id, i]));
  const ctx = { date: day.date, weather, occasion, season: seasonOf(new Date(), settings.location?.lat ?? 45), items, history: outfits, memory, prefs: profile, exclude: day.exclude };
  const recs = recommend({ ...ctx, variant: day.variant, avoidKeys: day.shown }, { count: 3 });
  const worn = outfits.find((o) => o.date === day.date && o.status === 'worn');
  const blocks = repeatBlocks(outfits, day.date, items);
  return { ctx, worn, weather, main: pickMain({ worn, day, recs, ctx, itemsById, blocks }) };
}

export function useTodayContext() {
  const st = useStore();
  const { items, outfits, memory, weather, day, profile, settings } = st;
  const occasion = day.occasion || autoOccasion(day, profile);
  const itemsById = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const ctx = useMemo(
    () => ({
      date: day.date,
      weather,
      occasion,
      season: seasonOf(new Date(), settings.location?.lat ?? 45),
      items,
      history: outfits,
      memory,
      prefs: profile,
      exclude: day.exclude,
    }),
    [day.date, weather, occasion, items, outfits, memory, profile, day.exclude, settings.location],
  );
  return { st, ctx, occasion, itemsById };
}

export function Today() {
  const { st, ctx, occasion, itemsById } = useTodayContext();
  const { items, outfits, weather, day, profile, settings } = st;
  const [wxError, setWxError] = useState(null);
  const active = items.filter((i) => (i.status || 'active') === 'active');

  // Nouvelle journée quand on revient sur l'app
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && store.ensureToday();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Météo
  useEffect(() => {
    if (!settings.location) return;
    store
      .refreshWeather()
      .then(() => setWxError(null))
      .catch((e) => setWxError(e.message));
  }, [settings.location?.lat, settings.location?.lon, day.date]);

  // Agenda (si un calendrier est relié)
  useEffect(() => {
    const n = settings.notifier;
    if (!n.url || !n.ical || day.eventsAt) return;
    fetchTodayEvents(n)
      .then((events) => store.updateDay({ events, eventsAt: Date.now() }))
      .catch(() => store.updateDay({ eventsAt: Date.now() }));
  }, [day.date, settings.notifier.url, settings.notifier.ical]);

  const recs = useMemo(() => recommend({ ...ctx, variant: day.variant, avoidKeys: day.shown }, { count: 3 }), [ctx, day.variant, day.shown]);
  const worn = outfits.find((o) => o.date === day.date && o.status === 'worn');

  // Une tenue choisie plus tôt qui reprend un vêtement d'hier (noté depuis) est écartée
  const blocks = useMemo(() => repeatBlocks(outfits, day.date, items), [outfits, day.date, items]);
  const main = useMemo(() => pickMain({ worn, day, recs, ctx, itemsById, blocks }), [worn, day.current, recs, ctx, itemsById, blocks]);
  // Sa note, avec ses points faibles pour contrebalancer ce qui marche
  const rating = useMemo(() => {
    try {
      return main ? rateOutfit({ ...ctx, future: !!weather?.forTomorrow, outfitId: worn?.id, proposal: !worn, outerUnknown: !!worn && outerMissing(worn, profile, itemsById) }, main.slots) : null;
    } catch (_) {
      return null;
    }
  }, [main, ctx, worn?.id]);

  const tomorrow = useMemo(() => {
    try {
      return tomorrowPlan(st, { ctx, main, worn, weather });
    } catch (_) {
      return null;
    }
  }, [main, worn, weather, st.plans, st.outfits, st.items, st.profile]);

  // Image de la tenue pour la notification du matin (Raccourcis), mise à jour en arrière-plan
  const imageMode = (settings.notifier.imageMode || settings.notifier.widget) && settings.notifier.enabled;
  useEffect(() => {
    if (!imageMode || !main) return undefined;
    const t = setTimeout(() => {
      syncOutfitImages({ ctx, main, worn, weather })
        .then(() => settings.notifier.imageError && store.updateSettings({ notifier: { imageError: '' } }))
        .catch((e) => store.updateSettings({ notifier: { imageError: e.outdated ? 'outdated' : e.message } }));
    }, 2500);
    return () => clearTimeout(t);
  }, [imageMode, main?.ids?.join(','), main?.title, weather?.at, day.date, worn?.id, tomorrow?.outfit?.key]);

  const ideas = useMemo(() => {
    const list = [];
    for (const r of recs) if (r.key !== main?.key && !list.some((x) => x.key === r.key)) list.push(r);
    return list.slice(0, 3);
  }, [recs, main, ctx, itemsById]);

  const sky = !weather ? 'none' : !weather.isDay && ['clear', 'partly'].includes(weather.sky) ? 'night' : weather.sky || 'cloudy';
  const S = SKIES[sky] || SKIES.none;
  const name = profile.name ? ` ${profile.name}` : '';

  // La barre d'état de l'iPhone prend la couleur du ciel
  useEffect(() => {
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    const prev = metas.map((m) => m.getAttribute('content'));
    metas.forEach((m) => m.setAttribute('content', S.a));
    return () => metas.forEach((m, i) => m.setAttribute('content', prev[i]));
  }, [S.a]);

  const setOccasion = (id) => store.updateDay({ occasion: id, variant: 0, shown: [], current: null });

  async function wear() {
    if (!main) return;
    const rec = {
      ...toRecord(main),
      date: day.date,
      status: 'worn',
      noOuter: !main.slots.outer,
      occasion,
      title: main.title || localTitle(main, ctx),
      weather: weather && !weather.forTomorrow ? compactWeather(weather) : null,
    };
    await store.saveOutfit(rec);
    await store.learn({ type: 'wear', ids: rec.ids });
    store.toast('Belle journée !', { icon: 'checkCircle' });
  }

  async function unwear() {
    if (worn) await store.deleteOutfit(worn.id);
  }

  async function like() {
    if (!main) return;
    const liked = day.liked === main.key;
    if (!liked) await store.learn({ type: 'like', ids: main.ids });
    await store.updateDay({ liked: liked ? null : main.key });
    if (!liked) store.toast("C'est noté, j'apprends tes goûts", { icon: 'heartFill' });
  }

  async function another(dislike = false) {
    if (!main) return;
    if (dislike) await store.learn({ type: 'dislike', ids: main.ids });
    await store.updateDay({
      shown: [...new Set([...(day.shown || []), main.key])],
      variant: (day.variant || 0) + 1,
      current: null,
      liked: null,
    });
    if (dislike) store.toast('Compris, je te propose autre chose', { icon: 'refresh' });
  }

  function onPiece(p) {
    if (worn) return openSheet('item', { itemId: p.item.id });
    openSheet('swap', {
      slot: p.role === 'accessory' ? 'accessory' : p.role,
      current: p.item,
      outfit: main,
      ctx,
      onPick: async (picked) => {
        const slots = { ...main.slots };
        let accessories = [...(main.accessories || [])];
        if (p.role === 'accessory') {
          accessories = accessories.filter((a) => a.id !== p.item.id);
          if (picked) accessories.push(picked);
        } else {
          slots[p.role] = picked || null;
          if (p.role === 'dress' && picked) { slots.top = null; slots.bottom = null; }
        }
        const o = describeOutfit({ ...ctx, noBelt: main.noBelt || (isBelt(p.item) && !picked) }, slots, accessories);
        await store.updateDay({ current: { ...toRecord(o), source: 'edit', title: '', why: '' } });
        await store.learn({ type: 'swap', out: p.item.id, in: picked?.id || null, ids: o.ids });
      },
      onSkip: async () => {
        await store.updateDay({ exclude: [...new Set([...(day.exclude || []), p.item.id])], current: null });
        await store.learn({ type: 'skip', id: p.item.id });
      },
    });
  }

  return html`<main class="view">
    <header class="today-hero" style=${`--sky-a:${S.a};--sky-b:${S.b};--sky-ink:${S.ink};--sun:${S.sun}`}>
      <div class="glow"></div>
      <div class="date">${formatLongDate(new Date())}</div>
      <h1>${greeting()}${name}</h1>
      <button class="wx glass" onClick=${() => openSheet('weather')} aria-label="Détails météo">
        ${weather
          ? html`<span class="wx-icon"><${WeatherIcon} sky=${weather.sky} isDay=${weather.isDay} /></span>
              <span class="temp">${Math.round(weather.temp)}°</span>
              <span class="info">
                <b>${weather.forTomorrow ? 'Demain · ' : ''}${weather.label}${weather.place && !settings.location?.auto ? ' · ' + weather.place : ''}</b>
                <span>Ressenti ${Math.round(weather.feels)}° · ${Math.round(weather.min)}° / ${Math.round(weather.max)}°${weather.rainProb >= 20 ? ` · pluie ${Math.round(weather.rainProb)} %` : ''}</span>
              </span>`
          : html`<span class="wx-icon"><${Icon} name="location" /></span>
              <span class="info"><b>${settings.location ? (wxError ? 'Météo indisponible' : 'Météo en cours…') : 'Ajoute ta ville'}</b>
              <span>${settings.location ? wxError || 'Un instant' : 'Pour des tenues adaptées au temps qu’il fait'}</span></span>`}
        <${Icon} name="chevronRight" class="chev" />
      </button>
    </header>

    <div class="today-body">
      <div class="occasions">
        <${Chips}
          scroll
          options=${[
            { value: '__day', label: day.note ? 'Ma journée ✓' : 'Ma journée', icon: 'mic' },
            ...OCCASIONS.map((o) => ({ value: o.id, label: o.label, icon: o.icon })),
          ]}
          value=${occasion}
          onChange=${(v) => (v === '__day' ? openSheet('day') : setOccasion(v))}
        />
        ${day.events?.length
          ? html`<div class="chips scroll" style="margin-top:8px">${day.events.slice(0, 6).map((e) => html`<span class="tag"><${Icon} name="calendar" />${e.time ? e.time + ' · ' : ''}${e.title}</span>`)}</div>`
          : null}
      </div>

      ${!active.length
        ? html`<${EmptyToday} />`
        : !main
          ? html`<div class="card"><${Empty} title="Pas encore de tenue complète" text="Ajoute au moins un haut, un bas et des chaussures pour que je compose ta tenue." >
              <button class="btn primary" onClick=${() => openSheet('add')}><${Icon} name="plus" />Ajouter une pièce</button>
            <//></div>`
          : html`<${OutfitCard}
              main=${main}
              ctx=${ctx}
              rating=${rating}
              worn=${worn}
              liked=${day.liked === main.key}
              onPiece=${onPiece}
              onWear=${wear}
              onUnwear=${unwear}
              onLike=${like}
              onAnother=${() => another(false)}
              onDislike=${() => another(true)}
            />`}

      <${TomorrowCard} plan=${tomorrow} week=${!!(main && weather?.days?.length)} />

      ${main && ideas.length && !worn
        ? html`<section class="section">
            <h2 class="section-title">Autres idées <small>touche pour choisir</small></h2>
            <div class="ideas">
              ${ideas.map(
                (o) => html`<button class="idea card tight" onClick=${() => store.updateDay({ current: toRecord(o), liked: null })}>
                  <${OutfitBoard} outfit=${o} mini />
                  <div class="idea-title">${o.title || localTitle(o, ctx)}</div>
                  <div class="idea-sub">${o.colorNote || o.harmony?.label || ''}</div>
                </button>`,
              )}
            </div>
          </section>`
        : null}

      ${active.length ? html`<${Week} outfits=${outfits} itemsById=${itemsById} today=${day.date} />` : null}
    </div>
  </main>`;
}

/** Comment porter la tenue : col, chemise rentrée, ceinture… */
export function WearTips({ tips, title = 'Comment la porter' }) {
  if (!tips?.length) return null;
  return html`<div class="wear">
    <div class="wear-title">${title}</div>
    <ul>${tips.map((t) => html`<li><${Icon} name=${t.icon} />${t.text}</li>`)}</ul>
  </div>`;
}

// « Autre tenue » est en haut de la carte, bien visible dès l'ouverture : plus besoin de descendre.
// (L'occasion se lit déjà sur les bulles juste au-dessus.)
function OutfitCard({ main, ctx, rating, worn, liked, onPiece, onWear, onUnwear, onLike, onAnother, onDislike }) {
  // le détail de la note, avec la pièce qui l'aurait fait monter
  const onRating = () => {
    let swap = null;
    try {
      const rctx = { ...ctx, future: !!ctx.weather?.forTomorrow, outfitId: worn?.id, proposal: !worn };
      swap = rating.note < 9.5 ? bestSwap(rctx, main.slots, rating) : null;
    } catch (_) {}
    openSheet('rating', { rating, swap });
  };
  const title = main.title || localTitle(main, ctx);
  const cons = consFor(rating, main);
  return html`<article class="card outfit-card">
    <div class="outfit-top">
      <h2>${worn ? 'Ta tenue du jour · portée' : ctx.weather?.forTomorrow ? 'Ta tenue de demain' : 'Ta tenue du jour'}</h2>
      ${worn ? html`<span class="tag">${OCC[ctx.occasion]?.label || ''}</span>` : html`<button class="shuffle-top" onClick=${onAnother}><${Icon} name="shuffle" />Autre tenue</button>`}
    </div>
    <${OutfitBoard} outfit=${main} onPiece=${onPiece} />
    ${worn ? null : html`<p class="caption center" style="margin:8px 0 0"><${Icon} name="shuffle" style="width:13px;height:13px;vertical-align:-2px" /> Touche une pièce pour l'échanger</p>`}
    <div class="outfit-head">
      <h3 class="outfit-title">${title}</h3>
      ${rating
        ? html`<button class="note-btn" onClick=${onRating} aria-label=${`Pourquoi ${String(rating.note).replace('.', ',')} sur 10 ?`}><${NotePill} rating=${rating} /><${Icon} name="chevronRight" /></button>`
        : null}
    </div>
    ${worn
      ? html`<div class="stack outfit-actions-top">
          <div class="worn-banner"><${Icon} name="checkCircle" />Tenue enregistrée dans ton journal</div>
          <div class="btn-row">
            <button class=${'btn small' + (liked ? ' soft' : '')} onClick=${onLike}><${Icon} name=${liked ? 'heartFill' : 'heart'} />${liked ? 'Aimée' : "J'aime"}</button>
            <button class="btn small" onClick=${onUnwear}><${Icon} name="refresh" />Annuler</button>
          </div>
        </div>`
      : html`<div class="outfit-actions two outfit-actions-top">
          <button class=${'btn icon' + (liked ? ' soft' : '')} onClick=${onLike} aria-label="J'aime"><${Icon} name=${liked ? 'heartFill' : 'heart'} /></button>
          <button class="btn primary" onClick=${onWear}><${Icon} name="check" />Je la porte</button>
        </div>`}
    ${main.why ? html`<p class="outfit-why">${main.why}</p>` : null}
    <ul class="reasons">
      ${(main.reasons || []).slice(0, 1).map((r) => html`<li><${Icon} name=${r.icon === 'occasion' ? 'checkCircle' : r.icon} />${r.text}</li>`)}
      ${cons.map((t) => html`<li class="con"><${Icon} name="info" />${t}</li>`)}
      ${(main.reasons || []).slice(1, cons.length ? 4 : 5).map((r) => html`<li><${Icon} name=${r.icon === 'occasion' ? 'checkCircle' : r.icon} />${r.text}</li>`)}
    </ul>
    <${WearTips} tips=${main.wear} />
    ${main.tip || main.tips?.length
      ? html`<div class="tips">
          ${main.tip ? html`<div class="tip info"><${Icon} name="sparkles" />${main.tip}</div>` : null}
          ${(main.tips || []).map((t) => html`<div class="tip"><${Icon} name="umbrella" />${t}</div>`)}
        </div>`
      : null}
    ${worn
      ? null
      : html`<div class="row" style="margin-top:4px;justify-content:center">
          <button class="btn ghost small" onClick=${onDislike}><${Icon} name="xmark" />Pas pour moi</button>
        </div>`}
  </article>`;
}

function EmptyToday() {
  const demo = { type: 'Manteau', category: 'outer', colors: [{ name: 'Camel', hex: '#bf9563' }] };
  return html`<div class="card">
    <${Empty} item=${demo} title="Ton dressing est vide" text="Ajoute tes vêtements en photo : chaque matin, je te proposerai une tenue selon la météo, ta journée et tes goûts.">
      <div class="stack" style="width:100%;max-width:340px">
        <button class="btn primary block" onClick=${() => openSheet('add')}><${Icon} name="camera" />Ajouter ma première pièce</button>
        <button class="btn block" onClick=${() => store.addDemo().then(() => store.toast("Dressing d'exemple ajouté"))}><${Icon} name="hanger" />Essayer avec un dressing d'exemple</button>
      </div>
    <//>
  </div>`;
}

function Week({ outfits, itemsById, today }) {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(addDays(today, -i));
  const letters = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  return html`<section class="section">
    <h2 class="section-title">Ta semaine <button class="btn ghost small" style="margin:-8px -10px -8px 0" onClick=${() => openSheet('history')}><${Icon} name="calendar" />Historique</button></h2>
    <div class="card tight week">
      ${days.map((d) => {
        const o = outfits.find((x) => x.date === d && x.status === 'worn');
        const hero = o ? heroOf(o, itemsById) : null;
        return html`<button class=${'day-dot' + (d === today ? ' today' : '') + (!o && d < today ? ' unlogged' : '')} onClick=${() => (o || d < today) && openDay(d, outfits)} aria-label=${formatLongDate(parseDayKey(d)) + (o ? ' : tenue portée' : d < today ? ' : noter la tenue' : '')}>
          <span class="bubble">${hero ? html`<${ItemArt} item=${hero} />` : d < today ? html`<${Icon} name="plus" class="add" />` : null}</span>
          ${letters[parseDayKey(d).getDay()]}
        </button>`;
      })}
    </div>
  </section>`;
}

/* ---------------- Feuilles liées à la journée ---------------- */

export function SwapSheet({ id, closing, slot, current, outfit, ctx, onPick, onSkip }) {
  const alts = useMemo(() => alternativesFor(ctx, outfit, slot).filter((a) => a.item.id !== current?.id), [slot, current?.id]);
  const lastWorn = useMemo(() => lastWornMap(ctx.history), [ctx.history]);
  const best = alts.find((a) => !a.blocked)?.score ?? 1;
  const isToday = ctx.date === dayKey();
  const optional = ['outer', 'knit', 'accessory'].includes(slot);
  const label = slot === 'knit' ? 'Couche intermédiaire' : slot === 'accessory' ? 'Accessoire' : CAT[slot]?.one || 'Pièce';
  const pick = async (item) => {
    closeSheet(id);
    await onPick?.(item);
  };
  return html`<${Sheet} id=${id} closing=${closing} title=${'Changer : ' + label}>
    ${current
      ? html`<div class="card tight row" style="margin-bottom:16px">
          <${Thumb} item=${current} />
          <div class="grow"><div style="font-weight:600">${current.name}</div><div class="footnote">Pièce actuelle</div></div>
          <button class="btn small" onClick=${() => { closeSheet(id); openSheet('item', { itemId: current.id }); }}>Fiche</button>
        </div>`
      : null}
    <div class="group">
      ${optional
        ? html`<button class="cell no-icon" onClick=${() => pick(null)}><span class="label">Sans ${label.toLowerCase()}</span><${Icon} name="xmark" class="chev" /></button>`
        : null}
      ${alts.length
        ? alts.slice(0, 14).map((a) => {
            if (a.blocked)
              return html`<button class="cell blocked" onClick=${() => store.toast(`${blockLabel(a.blocked, isToday)} : pas deux jours de suite`, { icon: 'clock', tone: 'bad' })}>
                <${Thumb} item=${a.item} />
                <span class="label"><div style="font-weight:600;font-size:16px">${a.item.name}</div>
                  <div class="footnote">${blockLabel(a.blocked, isToday)} · pas deux jours de suite</div></span>
                <${Icon} name="clock" class="chev" />
              </button>`;
            const pct = Math.max(8, Math.min(100, Math.round(100 - (best - a.score) * 32)));
            return html`<button class="cell" onClick=${() => pick(a.item)}>
              <${Thumb} item=${a.item} />
              <span class="label"><div style="font-weight:600;font-size:16px">${a.item.name}</div>
                <div class="footnote">${a.item.status === 'laundry' ? 'Au lavage · ' : ''}${a.week ? `Déjà ${a.week} fois cette semaine · ` : ''}${lastWorn[a.item.id] ? 'Portée ' + agoLabel(lastWorn[a.item.id], ctx.date) : 'Jamais portée'}</div>
                <div class="bar" style="margin-top:6px;max-width:160px"><i style=${`width:${pct}%`}></i></div>
              </span>
              <${Icon} name="chevronRight" class="chev" />
            </button>`;
          })
        : html`<div class="cell static no-icon"><span class="label muted">Aucune autre pièce de ce type dans ton dressing.</span></div>`}
    </div>
    ${current && onSkip
      ? html`<button class="btn block" style="margin-top:16px" onClick=${() => { closeSheet(id); onSkip(); }}><${Icon} name="clock" />Pas cette pièce aujourd'hui</button>`
      : null}
  <//>`;
}

export function DaySheet({ id, closing, onSaved }) {
  const st = useStore();
  const [note, setNote] = useState(st.day.note || '');
  const [occ, setOcc] = useState(st.day.occasion || null);
  const [rec, setRec] = useState(null);
  const [partial, setPartial] = useState('');
  const ta = useRef(null);
  const detected = useMemo(() => (note ? dominantOccasion(detectOccasions(note)) : null), [note]);
  const canListen = voiceSupport().listen;
  const toggleMic = () => {
    if (rec) {
      rec.stop();
      setRec(null);
      return;
    }
    const r = listen({
      onPartial: (t) => setPartial(t),
      onFinal: (t) => {
        if (t) setNote((n) => (n ? n.trim() + ' ' : '') + t);
        setPartial('');
        setRec(null);
      },
      onError: () => {
        setRec(null);
        setPartial('');
        store.toast('Dictée indisponible : utilise le micro du clavier', { icon: 'mic', tone: 'bad' });
        ta.current?.focus();
      },
    });
    if (r) setRec(r);
    else ta.current?.focus();
  };
  const save = async () => {
    rec?.stop();
    const occasions = detectOccasions(note);
    await store.updateDay({ note: note.trim(), occasion: occ, variant: 0, shown: [], current: null });
    closeSheet(id);
    store.toast(occasions.length || occ ? `Compris : ${OCC[occ || dominantOccasion(occasions)].label.toLowerCase()}` : 'Journée notée');
    onSaved?.();
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Ma journée"
    footer=${html`<button class="btn primary block" onClick=${save}>Composer ma tenue</button>`}>
    <p class="muted" style="margin:4px 4px 14px;font-size:15px;line-height:1.45">Dis-moi ce que tu fais aujourd'hui : je choisis l'occasion et j'adapte la tenue.</p>
    <div class="input-wrap">
      <textarea ref=${ta} class="textarea" rows="4" placeholder="Ex. : réunion client le matin, puis apéro avec des amis" value=${note + (partial ? ' ' + partial : '')} onInput=${(e) => setNote(e.currentTarget.value)}></textarea>
    </div>
    <div class="row" style="margin-top:12px">
      <button class=${'btn small' + (rec ? ' danger' : ' soft')} onClick=${toggleMic}>
        <${Icon} name=${rec ? 'stop' : 'mic'} />${rec ? 'Arrêter' : canListen ? 'Dicter' : 'Dicter (clavier)'}
      </button>
      ${detected ? html`<span class="footnote">Occasion détectée : <b>${OCC[detected].label}</b></span>` : null}
    </div>
    <div class="group-title" style="margin-left:4px">Ou choisis l'occasion</div>
    <${Chips} options=${OCCASIONS.map((o) => ({ value: o.id, label: o.label }))} value=${occ} onChange=${(v) => setOcc(occ === v ? null : v)} />
  <//>`;
}

export function WeatherSheet({ id, closing }) {
  const st = useStore();
  const w = st.weather;
  const loc = st.settings.location;
  const presets = [
    ['freezing', 'Glacial'], ['cold', 'Froid'], ['cool', 'Frais'], ['rain', 'Pluie'], ['mild', 'Doux'], ['warm', 'Agréable'], ['hot', 'Chaud'],
  ];
  return html`<${Sheet} id=${id} closing=${closing} title="Météo">
    ${w
      ? html`<div class="card center" style="padding:22px 18px">
          <div style="width:72px;height:72px;margin:0 auto"><${WeatherIcon} sky=${w.sky} isDay=${w.isDay} /></div>
          <div style="font-size:64px;font-weight:200;letter-spacing:-0.05em;line-height:1">${Math.round(w.temp)}°</div>
          <div style="font-weight:600;margin-top:6px">${w.label}${w.place ? ' · ' + w.place : ''}${w.manual ? ' (simulée)' : ''}</div>
          <div class="footnote" style="margin-top:4px">${weatherAdvice(w)}</div>
          <div class="stats" style="margin-bottom:0">
            <div class="stat"><b>${Math.round(w.feels)}°</b><span>Ressenti</span></div>
            <div class="stat"><b>${Math.round(w.min)}° / ${Math.round(w.max)}°</b><span>Min / max</span></div>
            <div class="stat"><b>${Math.round(w.rainProb)} %</b><span>Pluie</span></div>
            <div class="stat"><b>${Math.round(w.wind)}</b><span>Vent km/h</span></div>
            <div class="stat"><b>${Math.round(w.uv)}</b><span>Indice UV</span></div>
            <div class="stat"><b>${Math.round(w.dressTemp)}°</b><span>Pour s'habiller</span></div>
          </div>
        </div>`
      : html`<div class="hint"><${Icon} name="info" />Ajoute ta ville pour que les tenues suivent la météo. Sans ville, tu peux aussi choisir le temps à la main ci-dessous.</div>`}
    <div class="group-title">Lieu</div>
    <div class="group">
      <${CellLoc} loc=${loc} onClick=${() => openSheet('location')} />
    </div>
    <div class="group-title">Simuler une autre météo</div>
    <${Chips} options=${presets.map(([v, l]) => ({ value: v, label: l }))} value=${w?.manual} onChange=${(v) => store.setWeather({ ...manualWeather(v), place: loc?.name || '' })} />
    ${w?.manual && loc
      ? html`<button class="btn block soft" style="margin-top:14px" onClick=${() => store.refreshWeather({ force: true }).catch((e) => store.toast(e.message, { tone: 'bad', icon: 'info' }))}><${Icon} name="refresh" />Revenir à la météo réelle</button>`
      : null}
    <p class="footnote" style="margin:16px 6px 0">Données météo : Open-Meteo, gratuit et sans compte.</p>
  <//>`;
}

function CellLoc({ loc, onClick }) {
  return html`<button class="cell" onClick=${onClick}>
    <span class="ic" style="background:#0a84ff"><${Icon} name="location" /></span>
    <span class="label">${loc ? loc.name : 'Choisir une ville'}</span>
    <span class="value">${loc?.region || ''}</span>
    <${Icon} name="chevronRight" class="chev" />
  </button>`;
}

export function LocationSheet({ id, closing, onDone }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const search = useMemo(
    () =>
      debounce(async (v) => {
        if (v.trim().length < 2) return setRes([]);
        try {
          setRes(await searchCity(v.trim()));
          setErr('');
        } catch (e) {
          setErr(e.message);
        }
      }, 350),
    [],
  );
  const choose = async (loc) => {
    await store.updateSettings({ location: loc });
    closeSheet(id);
    store.refreshWeather({ force: true }).catch(() => {});
    onDone?.(loc);
  };
  const here = async () => {
    setBusy(true);
    try {
      const p = await geolocate();
      await choose({ name: 'Ma position', region: '', lat: p.lat, lon: p.lon, auto: true });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Ta ville">
    <div class="input-wrap"><${Icon} name="search" /><input class="input" placeholder="Rechercher une ville" value=${q} onInput=${(e) => { setQ(e.currentTarget.value); search(e.currentTarget.value); }} autocomplete="off" /></div>
    <button class="btn block soft" style="margin-top:12px" onClick=${here} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="location" />`}Utiliser ma position</button>
    ${err ? html`<p class="footnote" style="color:var(--bad);margin:10px 6px">${err}</p>` : null}
    ${res.length
      ? html`<div class="group" style="margin-top:16px">${res.map((r) => html`<button class="cell no-icon" onClick=${() => choose(r)}><span class="label">${r.name}</span><span class="value">${r.region}</span></button>`)}</div>`
      : null}
  <//>`;
}

export function OutfitSheet({ id, closing, outfitId }) {
  const st = useStore();
  const rec = st.outfits.find((o) => o.id === outfitId);
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  useEffect(() => ensureWeather(rec), [rec?.id, !!rec?.weather]);
  const rated = useMemo(() => {
    if (!rec) return null;
    try {
      const rating = rateRecord(rec, st.profile, itemsById);
      const rctx = { date: rec.date, weather: weatherFromRecord(rec.weather), occasion: rec.occasion || 'casual', prefs: st.profile, items: st.items, history: st.outfits, outfitId: rec.id, outerUnknown: outerMissing(rec, st.profile, itemsById) };
      return { rating, swap: rating.note < 9.5 ? bestSwap(rctx, recSlots(rec, itemsById), rating) : null };
    } catch {
      return null;
    }
  }, [rec, st.profile, itemsById, st.outfits]);
  if (!rec) return html`<${Sheet} id=${id} closing=${closing} title="Tenue"><p class="muted">Tenue introuvable.</p><//>`;
  const ctx = { date: rec.date, weather: null, occasion: rec.occasion || 'casual', items: st.items, history: [], memory: st.memory, prefs: st.profile };
  const o = hydrate(rec, ctx, itemsById);
  const items = (rec.ids || []).map((x) => itemsById[x]).filter(Boolean);
  return html`<${Sheet} id=${id} closing=${closing} title=${formatLongDate(parseDayKey(rec.date))}>
    ${o ? html`<${OutfitBoard} outfit=${o} mini />` : null}
    <h3 class="outfit-title">${rec.title || 'Tenue portée'}</h3>
    <p class="footnote" style="margin:0 4px 12px">${OCC[rec.occasion]?.label || ''}${rec.weather ? ` · ${rec.weather.t}° · ${rec.weather.label}` : ''}</p>
    <button class="btn block soft" style="margin:0 0 16px" onClick=${() => openSheet('logday', { date: rec.date, outfitId: rec.id })}><${Icon} name="pencil" />Modifier la tenue</button>
    ${rated ? html`<${RatingCard} rating=${rated.rating} swap=${rated.swap} />` : null}
    ${rated?.rating?.outerMissing && st.items.some((i) => i.category === 'outer')
      ? html`<button class="cal-fix" onClick=${() => openSheet('jackets', { outfitId: rec.id })}><span class="cal-fix-ic"><${Icon} name="hanger" /></span><span class="grow"><b>Quelle veste portais-tu ?</b><small>Aucune n’est notée. Ajoute-la pour une note complète.</small></span><${Icon} name="chevronRight" class="chev" /></button>`
      : null}
    <div class="group">
      ${items.map((it) => html`<button class="cell" onClick=${() => openSheet('item', { itemId: it.id })}><${Thumb} item=${it} /><span class="label">${it.name}</span><${Icon} name="chevronRight" class="chev" /></button>`)}
    </div>
    <div class="btn-row" style="margin-top:16px">
      <button class="btn" onClick=${async () => { await store.learn({ type: 'like', ids: rec.ids }); store.toast('Noté !', { icon: 'heartFill' }); }}><${Icon} name="heart" />J'ai aimé</button>
      <button class="btn danger" onClick=${async () => { await store.deleteOutfit(rec.id); closeSheet(id); }}><${Icon} name="trash" />Retirer</button>
    </div>
  <//>`;
}
