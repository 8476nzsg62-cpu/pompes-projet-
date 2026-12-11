// Image de la tenue pour la notification du matin (via Raccourcis sur iPhone).
// L'app dessine la tenue du jour et celle de demain, et les dépose sur ton service de
// notifications ; Raccourcis récupère l'image du jour et l'affiche dans une notification.
import * as store from '../core/store.js';
import { recommend } from '../core/engine.js';
import { dayKey, addDays } from '../core/util.js';
import { uploadOutfitImage, supportsImages, NotifierOutdated } from '../core/notify.js';
import { renderOutfitImage, canvasToJpeg } from './outfit-art.js';
import { toRecord, localTitle } from './outfit.js';
import { autoOccasion } from './today.js';

const SIG_KEY = 'dressing-outfit-img';
const readSigs = () => {
  try {
    return JSON.parse(localStorage.getItem(SIG_KEY) || '{}');
  } catch (_) {
    return {};
  }
};
const writeSig = (date, sig) => {
  const today = dayKey();
  const sigs = Object.fromEntries(Object.entries(readSigs()).filter(([d]) => d >= today || d === 'fallback'));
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

/** Tenue de demain : celle affichée le soir (météo de demain), sinon une nouvelle, sans répéter aujourd'hui. */
export function planTomorrow({ ctx, main, worn, weather, profile, outfits, items }) {
  const t = weather?.tomorrow;
  if (!t) return null;
  const date = t.date || addDays(ctx.date, 1);
  if (weather.forTomorrow && !worn && main) return { date, outfit: main, ctx: { ...ctx, date, weather: t } };
  const today = ctx.date;
  const history = worn || !main ? outfits : [...outfits.filter((o) => !(o.date === today && o.status === 'worn')), { ...toRecord(main), date: today, status: 'worn' }];
  const tctx = { ...ctx, date, weather: t, occasion: autoOccasion({ date, note: '', events: [] }, profile), history, exclude: [], items };
  const [rec] = recommend(tctx, { count: 1 });
  return rec ? { date, outfit: rec, ctx: tctx } : null;
}

async function push(n, date, o, octx, weather) {
  const title = o.title || localTitle(o, octx);
  const canvas = await renderOutfitImage(o, { date: new Date(`${date}T12:00:00`), weather: weatherCaption(weather), title });
  const blob = await canvasToJpeg(canvas);
  await uploadOutfitImage(n, date, blob, outfitText(o));
  return title;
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
  const sigOf = (o, w) => [o.ids.join(','), o.title || '', w ? Math.round(w.temp ?? w.max ?? 0) : '', w?.label || ''].join('|');
  // Aujourd'hui (inutile le soir : la notification du jour est passée)
  if (!weather?.forTomorrow) {
    const sig = sigOf(main, weather);
    if (sigs[ctx.date] !== sig) {
      done.today = await push(n, ctx.date, main, ctx, weather);
      writeSig(ctx.date, sig);
    }
  }
  // Demain : on prépare la tenue et on la garde pour qu'elle s'affiche demain matin
  const plan = planTomorrow({ ctx, main, worn, weather, profile: st.profile, outfits: st.outfits, items: ctx.items });
  if (plan) {
    const sig = sigOf(plan.outfit, plan.ctx.weather);
    if (sigs[plan.date] !== sig) {
      const rec = { ...toRecord(plan.outfit), title: plan.outfit.title || localTitle(plan.outfit, plan.ctx), planned: true };
      await store.setPlan(plan.date, rec);
      done.tomorrow = await push(n, plan.date, plan.outfit, plan.ctx, plan.ctx.weather);
      writeSig(plan.date, sig);
    }
  }
  return done;
}
