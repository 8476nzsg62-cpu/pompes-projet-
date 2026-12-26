// Image de la tenue pour la notification du matin (via Raccourcis sur iPhone).
// L'app dessine la tenue du jour et celle de demain, et les dépose sur ton service de
// notifications ; Raccourcis récupère l'image du jour et l'affiche dans une notification.
import * as store from '../core/store.js';
import { recommend, needsKnit, repeatBlocks, laundryBlocks, weatherPlan, weatherItemFit } from '../core/engine.js';
import { dayKey, addDays, daysBetween } from '../core/util.js';
import { uploadOutfitImage, supportsImages, supportsWidget, supportsBoard, supportsLock, uploadBoard, NotifierOutdated } from '../core/notify.js';
import { widgetBoard, widgetSlot, mondayOf } from '../core/widget.js';
import { computeProfile } from '../core/profile.js';
import { missingPodium } from '../core/podium.js';
import { seasonOf } from '../core/util.js';
import { rateRecord, recSlots } from './rating.js';
import { artSource, renderOutfitImage, renderLockImage, renderWeekImage, canvasToJpeg, canvasToPng, STUDIO_BG, WIDGET_ART } from './outfit-art.js';
import { toRecord, localTitle, hydrate } from './outfit.js';
import { autoOccasion } from './today.js';
import { rateOutfit } from '../core/rating.js';
import { collarClash } from '../core/style.js';
import { colorInfo } from '../core/colors.js';
import { OCC } from '../core/taxonomy.js';

const SIG_KEY = 'dressing-outfit-img';
const WEEK = 'semaine:'; // signature de l'image d'une semaine (suivie de son lundi)
const readSigs = () => {
  try {
    return JSON.parse(localStorage.getItem(SIG_KEY) || '{}');
  } catch (_) {
    return {};
  }
};
const writeSig = (date, sig) => {
  const today = dayKey();
  const keep = (k) => k === 'fallback' || (k.startsWith(WEEK) ? k.slice(WEEK.length) >= addDays(today, -6) : k >= today);
  const sigs = Object.fromEntries(Object.entries(readSigs()).filter(([k]) => keep(k)));
  sigs[date] = sig;
  try {
    localStorage.setItem(SIG_KEY, JSON.stringify(sigs));
  } catch (_) {
    /* ignoré */
  }
};
export const forgetImageSigs = () => localStorage.removeItem(SIG_KEY);

/** Texte court de la notification : les pièces principales. */
export function outfitText(o) {
  const names = (o.items || []).filter((i) => i.category !== 'accessory').map((i) => i.name).filter(Boolean);
  return names.length ? names.join(', ') + '.' : '';
}

function weatherCaption(w) {
  if (!w) return null;
  const range = w.min != null && w.max != null ? ` · ${Math.round(w.min)}° / ${Math.round(w.max)}°` : '';
  return { temp: w.temp ?? w.max, label: (w.label || '') + range };
}

/**
 * Tenue de demain : celle que tu as gardée pour demain, sinon celle affichée le soir (météo de
 * demain), sinon une nouvelle, sans répéter ce que tu portes aujourd'hui.
 */
export function planTomorrow({ ctx, main, worn, weather, profile, outfits, items, plans = {} }) {
  const t = weather?.tomorrow;
  if (!t) return null;
  const date = t.date || addDays(ctx.date, 1);
  if (weather.forTomorrow && !worn && main) return { date, outfit: main, ctx: { ...ctx, date, weather: t }, same: true };
  return planDay({ ctx, date, weather: t, history: withToday({ ctx, main, worn, outfits }), profile, items, plans });
}

/** L'historique, avec la tenue d'aujourd'hui même si elle n'est pas encore marquée portée. */
const withToday = ({ ctx, main, worn, outfits }) =>
  worn || !main ? outfits : [...outfits.filter((o) => !(o.date === ctx.date && o.status === 'worn')), { ...toRecord(main), date: ctx.date, status: 'worn' }];

/** La météo a-t-elle nettement changé depuis que la tenue a été préparée ? */
const wxOf = (w) => ({ t: Math.round((w?.dressTemp ?? 0) * 10) / 10, rain: !!w?.rain });
const sameWx = (a, w) => !!a && Math.abs(a.t - wxOf(w).t) <= 4 && a.rain === !!w?.rain;

/**
 * Pour une semaine variée : un haut ou un pull sorti dans les 3 jours qui précèdent (ou prévu le jour
 * d'après) se repose, tant qu'il en reste d'autres qui vont avec la météo (au moins un pull, deux hauts, deux hauts clairs pour aller sous les pulls).
 */
const REST_GAP = 3;
function restingFor(date, weather, history, items, profile) {
  const P = weatherPlan(weather, profile);
  const wash = laundryBlocks(history, date, items, profile);
  const last = {};
  for (const o of history) {
    if (o.status !== 'worn' || !o.date) continue;
    const n = Math.abs(daysBetween(o.date, date));
    if (n >= 1 && n <= REST_GAP) for (const id of o.ids || []) last[id] = Math.min(last[id] ?? 9, n);
  }
  const out = [];
  for (const cat of ['top', 'knit']) {
    const ok = items.filter((i) => i.category === cat && (i.status || 'active') === 'active' && !wash.has(i.id) && weatherItemFit(i, P) > -0.7);
    const min = cat === 'knit' ? 1 : 2;
    let left = ok.length;
    const light = (i) => cat === 'top' && i.colors?.[0] && colorInfo(i.colors[0]).l >= 0.6;
    // ce qui est porté la veille ou le lendemain ne compte pas : on ne peut pas le remettre
    let clear = ok.filter((i) => light(i) && last[i.id] !== 1).length;
    // les plus récents d'abord
    for (const it of ok.filter((i) => last[i.id]).sort((a, b) => last[a.id] - last[b.id])) {
      if (left <= min) break;
      if (light(it) && last[it.id] !== 1) {
        if (clear <= 2) continue;
        clear--;
      }
      out.push(it.id);
      left--;
    }
  }
  return out;
}

/**
 * Tenue d'un jour à venir : celle que tu as gardée, sinon celle de ta semaine préparée si elle tient
 * toujours (même météo, rien de porté la veille), sinon une nouvelle.
 */
function planDay({ ctx, date, weather, history, profile, items, plans }) {
  const saved = plans[date];
  const next = plans[addDays(date, 1)];
  // une tenue gardée pour le lendemain compte aussi : on ne prend pas ses pièces la veille
  const hist = next?.chosen && next.ids?.length ? [...history, { ...next, date: addDays(date, 1), status: 'worn' }] : history;
  const dctx = { ...ctx, date, weather, occasion: saved?.occasion || autoOccasion({ date, note: '', events: [] }, profile), history: hist, exclude: [], items };
  const shown = saved?.shown || [];
  if (saved?.ids?.length && (saved.chosen || saved.week)) {
    const o = hydrate(saved, dctx, Object.fromEntries(items.map((i) => [i.id, i])));
    const whole = o && saved.ids.every((x) => o.ids.includes(x)) && o.items.every((i) => (i.status || 'active') === 'active');
    if (whole && saved.chosen) return { date, outfit: o, ctx: dctx, chosen: true, week: !!saved.week, saved: true, shown };
    const blocks = repeatBlocks(hist, date, items);
    const wash = laundryBlocks(hist, date, items, profile);
    const topped = o?.slots.top || o?.slots.dress || !items.some((i) => i.category === 'top' && (i.status || 'active') === 'active');
    if (whole && topped && !(o && collarClash(o.slots)) && sameWx(saved.wx, weather) && !o.ids.some((id) => blocks.has(id) || wash.has(id)) && (o.slots.knit || !needsKnit(weatherPlan(weather, profile), dctx))) {
      return { date, outfit: o, ctx: dctx, week: true, saved: true, shown };
    }
  }
  let [rec] = recommend({ ...dctx, exclude: restingFor(date, weather, hist, items, profile), avoidKeys: shown }, { count: 1 });
  // hauts clairs au sale ou au repos : plutôt reprendre une pièce un peu plus tôt que mal assortir le col
  if (rec && collarClash(rec.slots)) rec = recommend({ ...dctx, avoidKeys: shown, clearCollar: true }, { count: 1 })[0] || rec;
  return rec ? { date, outfit: rec, ctx: dctx, week: !!saved?.week, shown } : null;
}

/** Les tenues des 7 prochains jours, une par une : chacune tient compte des précédentes. */
export function* weekPlans(args) {
  const { ctx, weather, profile, items, plans = {} } = args;
  let history = withToday(weather?.forTomorrow && !args.worn ? { ...args, main: null } : args);
  for (const w of weather?.days || []) {
    if (w.date <= ctx.date) continue;
    const plan = w.date === weather.tomorrow?.date ? planTomorrow(args) : planDay({ ctx, date: w.date, weather: w, history, profile, items, plans });
    if (!plan) continue;
    history = [...history, { ...toRecord(plan.outfit), date: plan.date, status: 'worn' }];
    yield plan;
  }
}

/** Tenue de demain telle qu'on la garde (elle s'affichera demain matin). */
export function planRecord(plan, extra = {}) {
  return { ...toRecord(plan.outfit), title: plan.outfit.title || localTitle(plan.outfit, plan.ctx), occasion: plan.ctx.occasion, planned: true, week: !!plan.week, wx: wxOf(plan.ctx.weather), shown: plan.shown || [], ...extra };
}

/** Résumé d'une tenue pour le widget : titre, note, météo, pièces, conseils de port. */
export function outfitMeta(o, octx, w, { worn = false } = {}) {
  const r = rateOutfit({ ...octx, future: true, proposal: !worn }, o.slots);
  return {
    title: o.title || localTitle(o, octx),
    note: r?.note ?? null,
    verdict: r?.verdict || '',
    occasion: OCC[octx.occasion]?.label || '',
    temp: w ? Math.round(w.temp ?? w.max ?? 0) : null,
    min: w?.min != null ? Math.round(w.min) : null,
    max: w?.max != null ? Math.round(w.max) : null,
    sky: w?.daySky || w?.sky || '',
    wx: w?.label || '',
    worn: !!worn,
    pieces: (o.items || []).filter((i) => i.category !== 'accessory').map((i) => i.name),
    tips: (o.wear || []).slice(0, 2).map((t) => t.text),
  };
}

async function push(n, date, o, octx, weather, { worn = false } = {}) {
  const title = o.title || localTitle(o, octx);
  const canvas = await renderOutfitImage(o, { date: new Date(`${date}T12:00:00`), weather: weatherCaption(weather), title });
  const blob = await canvasToJpeg(canvas);
  await uploadOutfitImage(n, date, blob, outfitText(o), { meta: outfitMeta(o, octx, weather, { worn }) });
  if (supportsWidget(n)) {
    // images sans en-tête pour les widgets, sur le gris clair des photos studio : la tenue composée
    // (carrée) et les pièces côte à côte (large)
    const bg = [STUDIO_BG, STUDIO_BG];
    const sq = await renderOutfitImage(o, { width: 1000, height: 1000, header: false, bg, pad: 0.03 });
    await uploadOutfitImage(n, date, await canvasToJpeg(sq, 0.88), '', { kind: 'w' });
    // silhouette blanche sur fond transparent, pour l'écran verrouillé (affiché sans couleur)
    if (supportsLock(n)) await uploadOutfitImage(n, date, await canvasToPng(await renderLockImage(o)), '', { kind: 'l' });
    if (n.widget) {
      const slot = widgetSlot('lineup', date);
      const [W, H] = WIDGET_ART.lineup;
      const row = await renderOutfitImage(o, { width: W, height: H, header: false, bg, layout: 'lineup', pad: 0.01 });
      await uploadOutfitImage(n, slot, await canvasToJpeg(row, 0.88), '', { kind: 'w' });
      if (supportsLock(n)) await uploadOutfitImage(n, slot, await canvasToPng(await renderLockImage(o, ...WIDGET_ART.lockLineup, { layout: 'lineup' })), '', { kind: 'l' });
    }
  }
  return title;
}

/**
 * Les 7 cases d'une semaine : la tenue portée chaque jour, celle proposée aujourd'hui, et celle
 * prévue demain en transparence (`plans` = { date: tenue }). Une case vide vaut null.
 */
export function weekDays(monday, { outfits = [], items = [], plans = {}, today = dayKey() } = {}) {
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const rec = outfits.filter((o) => o.status === 'worn' && o.date === date).pop();
    const slots = rec ? recSlots(rec, byId) : plans[date]?.slots;
    const list = Object.values(slots || {}).filter(Boolean);
    return list.length ? { outfit: { slots, items: list }, ghost: !rec && date > today } : null;
  });
}

/** Dépose l'image d'une semaine si elle a changé (et une fois par jour : le service la garde 3 jours). */
async function pushWeek(n, monday, plans, sigs) {
  const st = store.getState();
  const days = weekDays(monday, { outfits: st.outfits, items: st.items, plans });
  if (!days.some(Boolean)) return;
  const sig = [dayKey(), 'v1', ...days.map((d) => (d ? (d.ghost ? '~' : '') + d.outfit.items.map((i) => artSource(i, { full: true }).id).join(',') : ''))].join('|');
  if (sigs[WEEK + monday] === sig) return;
  const slot = widgetSlot('week', monday);
  await uploadOutfitImage(n, slot, await canvasToJpeg(await renderWeekImage(days), 0.88), '', { kind: 'w' });
  if (supportsLock(n)) await uploadOutfitImage(n, slot, await canvasToPng(await renderWeekImage(days, { lock: true })), '', { kind: 'l' });
  writeSig(WEEK + monday, sig);
}

/** Image « ouvre Dressing » quand aucune tenue n'est prête (l'app n'a pas été ouverte la veille). */
async function fallbackImage() {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fbfbfd');
  bg.addColorStop(1, '#eeeef2');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const font = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
  // cintre
  g.strokeStyle = '#1d1d1f';
  g.lineWidth = 16;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(W / 2 - 50, 470);
  g.bezierCurveTo(W / 2 - 50, 420, W / 2 + 50, 420, W / 2 + 50, 470);
  g.bezierCurveTo(W / 2 + 50, 510, W / 2, 520, W / 2, 560);
  g.lineTo(W / 2 - 230, 690);
  g.lineTo(W / 2 + 230, 690);
  g.lineTo(W / 2, 560);
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = '#1d1d1f';
  g.font = `700 64px ${font}`;
  g.fillText('Ta tenue du jour', W / 2, 820);
  g.fillStyle = '#86868b';
  g.font = `500 42px ${font}`;
  g.fillText('Ouvre Dressing pour la découvrir', W / 2, 890);
  return canvasToJpeg(c);
}

const BOARD_KEY = 'dressing-widget-board';

/** Tableau de bord des autres widgets (semaine, chiffres, à ressortir, achats), à partir de l'état. */
export function currentBoard(st = store.getState()) {
  const today = dayKey();
  const byId = Object.fromEntries(st.items.map((i) => [i.id, i]));
  const from = addDays(today, -20);
  const notes = {};
  for (const o of st.outfits) {
    if (o.status !== 'worn' || !o.date || o.date < from || o.date > today) continue;
    try {
      notes[o.date] = rateRecord(o, st.profile, byId).note;
    } catch (_) {
      /* tenue incomplète */
    }
  }
  let podium = [];
  try {
    podium = missingPodium(st.items, st.profile, { memory: st.memory, history: st.outfits, wishlist: st.wishlist, count: 3 });
  } catch (_) {
    podium = [];
  }
  return widgetBoard({
    items: st.items,
    outfits: st.outfits,
    prof: computeProfile(st.items, st.outfits, st.memory, st.profile),
    notes,
    podium,
    season: seasonOf(new Date(), st.settings.location?.lat ?? 45),
    today,
  });
}

/** Envoie le tableau de bord des widgets s'il a changé. Ne lève jamais d'erreur. */
export async function syncWidgetBoard({ force = false } = {}) {
  try {
    const n = store.getState().settings.notifier;
    if (!n.widget || !n.enabled || !(await supportsImages(n, { fresh: force })) || !supportsBoard(n)) return false;
    const board = currentBoard();
    const sig = JSON.stringify(board);
    if (!force && localStorage.getItem(BOARD_KEY) === sig) return false;
    await uploadBoard(n, board);
    localStorage.setItem(BOARD_KEY, sig);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Dépose l'image de la tenue du jour et celle de demain si elles ont changé.
 * Renvoie { today, tomorrow } (titres envoyés) ; lève une erreur si le service n'est pas à jour.
 */
export async function syncOutfitImages({ ctx, main, worn, weather, force = false }) {
  const st = store.getState();
  const n = st.settings.notifier;
  if (!n.enabled || !n.url || !n.ownerKey || !main) return {};
  if (!(await supportsImages(n, { fresh: force }))) throw new NotifierOutdated();
  const sigs = force ? {} : readSigs();
  const done = {};
  if (!sigs.fallback) {
    await uploadOutfitImage(n, 'fallback', await fallbackImage(), '');
    writeSig('fallback', 'v1');
  }
  const w2 = supportsWidget(n) ? (supportsLock(n) ? 'w5' : 'w4') + (n.widget ? 'r' : '') : '';
  // les visuels comptent aussi : une nouvelle photo studio refait l'image
  const sigOf = (o, w, extra = '') => [o.items.map((i) => i.id + ':' + artSource(i, { full: true }).id).join(','), o.title || '', w ? Math.round(w.temp ?? w.max ?? 0) : '', w?.label || '', w2, extra].join('|');
  // Aujourd'hui (inutile le soir : la notification du jour est passée)
  if (!weather?.forTomorrow) {
    const sig = sigOf(main, weather, worn ? 'worn' : '');
    if (sigs[ctx.date] !== sig) {
      done.today = await push(n, ctx.date, main, ctx, weather, { worn: !!worn });
      writeSig(ctx.date, sig);
    }
  }
  // Demain : on prépare la tenue et on la garde pour qu'elle s'affiche demain matin
  const plan = planTomorrow({ ctx, main, worn, weather, profile: st.profile, outfits: st.outfits, items: ctx.items, plans: st.plans });
  if (plan) {
    const sig = sigOf(plan.outfit, plan.ctx.weather);
    if (sigs[plan.date] !== sig) {
      if (!plan.chosen) await store.setPlan(plan.date, planRecord(plan), { quiet: true });
      done.tomorrow = await push(n, plan.date, plan.outfit, plan.ctx, plan.ctx.weather);
      writeSig(plan.date, sig);
    }
  }
  if (n.widget) {
    done.board = await syncWidgetBoard({ force });
    if (supportsWidget(n)) {
      // la semaine en cours, et la suivante quand demain est un lundi
      const plans = { ...(weather?.forTomorrow ? {} : { [ctx.date]: main }), ...(plan ? { [plan.date]: plan.outfit } : {}) };
      for (const monday of new Set([dayKey(), plan?.date || dayKey()].map(mondayOf))) await pushWeek(n, monday, plans, sigs);
    }
  }
  return done;
}
