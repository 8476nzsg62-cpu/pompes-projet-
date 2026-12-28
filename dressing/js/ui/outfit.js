// Composition « à plat » d'une tenue et utilitaires associés.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { ItemArt } from './kit.js';
import { composeOutfit, fitComposition } from '../core/compose.js';
import { artSource, measureSource, metricsFor, outfitItems, shapeOf, cleanURL, cleanCached, cleanReady } from './outfit-art.js';
import { CORE_SLOTS, describeOutfit, weatherPlan } from '../core/engine.js';
import { colorInfo } from '../core/colors.js';
import { typeInfo } from '../core/taxonomy.js';

/** Image d'une pièce dans la tenue (modèle 3D sans ombre au sol, sinon l'image habituelle). */
function PieceArt({ item, src, full }) {
  const url = cleanCached(src);
  if (url) return html`<div class="art"><img src=${url} alt="" decoding="async" /></div>`;
  return html`<${ItemArt} item=${item} full=${full} />`;
}

/** Composition « mannequin invisible » d'une tenue, à la bonne échelle. */
export function OutfitBoard({ outfit, mini = false, onPiece }) {
  const items = outfit ? outfitItems(outfit) : [];
  const srcs = new Map(items.map((it) => [it.id, artSource(it, { full: !mini })]));
  const missing = items.filter((it) => !metricsFor(it, srcs.get(it.id)) || !cleanReady(srcs.get(it.id)));
  const [, setTick] = useState(0);
  const [late, setLate] = useState(false);
  const missingKey = missing.map((it) => srcs.get(it.id).id).join('|');
  useEffect(() => {
    if (!missingKey) return undefined;
    let alive = true;
    const jobs = missing.map((it) => Promise.all([measureSource(srcs.get(it.id)), cleanURL(srcs.get(it.id))]));
    Promise.all(jobs).then(() => alive && setTick((t) => t + 1));
    // si une image tarde, on affiche quand même avec une estimation
    const t = setTimeout(() => alive && setLate(true), 900);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [missingKey]);
  if (!outfit) return null;
  // photos studio : fond gris très clair dans tous les thèmes (une pièce noire reste visible la nuit)
  const studio = items.some((it) => srcs.get(it.id).kind === 'shot');
  const cls = 'board' + (mini ? ' mini' : '') + (studio ? ' studio' : '');
  if (!items.length) return html`<div class=${cls}><div class="empty-note">Aucune pièce</div></div>`;
  if (missing.length && !late) return html`<div class=${cls} aria-busy="true"></div>`;
  const comp = composeOutfit(outfit, (it) => metricsFor(it, srcs.get(it.id), { guess: true }), shapeOf);
  // en pourcentages de la largeur du plateau (le plateau fait 1 × 1,08)
  const placed = fitComposition(comp, 100, 108, { pad: mini ? 0.06 : 0.07 });
  return html`<div class=${cls}>
    ${placed.map(
      (p, i) => html`<button
        type="button"
        key=${p.item.id + p.role}
        data-id=${p.item.id}
        class=${'piece' + (srcs.get(p.item.id).kind === 'photo' ? ' photo' : '')}
        style=${`left:${p.left}%;top:${(p.top / 108) * 100}%;width:${p.width}%;height:${(p.height / 108) * 100}%;--d:${mini ? 0 : i * 60}ms;z-index:${p.z}`}
        onClick=${mini ? undefined : () => onPiece?.(p)}
        tabindex=${mini ? -1 : 0}
        aria-label=${mini ? p.item.name : `Changer : ${p.item.name}`}
      >
        <${PieceArt} item=${p.item} src=${srcs.get(p.item.id)} full=${!mini} />
      </button>`,
    )}
  </div>`;
}

/** Range une liste d'identifiants dans les cases d'une tenue. */
export function slotsFromIds(ids, itemsById) {
  const slots = Object.fromEntries(CORE_SLOTS.map((k) => [k, null]));
  const accessories = [];
  const extras = [];
  for (const id of ids || []) {
    const it = itemsById[id];
    if (!it) continue;
    const cat = it.category;
    if (cat === 'accessory') {
      if (accessories.length < 3) accessories.push(it);
      continue;
    }
    if (cat === 'outer') {
      const mid = ['blazer', 'overshirt'].includes(typeInfo(it.type, 'outer').shape);
      if (!slots.outer) slots.outer = it;
      else if (mid && !slots.knit) slots.knit = it;
      else if (!slots.knit && ['blazer', 'overshirt'].includes(typeInfo(slots.outer.type, 'outer').shape)) {
        slots.knit = slots.outer;
        slots.outer = it;
      } else extras.push(it);
      continue;
    }
    if (cat === 'top' && slots.top && !slots.knit) {
      slots.knit = it;
      continue;
    }
    if (slots[cat] == null && cat in slots) slots[cat] = it;
    else extras.push(it);
  }
  return { slots, accessories, extras };
}

/** Recompose une tenue enregistrée (identifiants) en tenue complète avec explications. */
export function hydrate(rec, ctx, itemsById) {
  if (!rec) return null;
  let slots, accessories, extras = [];
  if (rec.slots) {
    slots = Object.fromEntries(CORE_SLOTS.map((k) => [k, rec.slots[k] ? itemsById[rec.slots[k]] || null : null]));
    accessories = (rec.accessories || []).map((id) => itemsById[id]).filter(Boolean);
  } else {
    ({ slots, accessories, extras } = slotsFromIds(rec.ids, itemsById));
  }
  if (!CORE_SLOTS.some((k) => slots[k]) && !accessories.length) return null;
  // une tenue déjà portée reste telle qu'enregistrée
  const o = describeOutfit(rec.noBelt || rec.status === 'worn' ? { ...ctx, noBelt: true } : ctx, slots, accessories);
  if (!rec.noBelt) delete o.noBelt;
  o.extras = extras;
  if (extras.length) {
    o.items = [...o.items, ...extras];
    o.ids = o.items.map((i) => i.id);
  }
  o.source = rec.source || 'engine';
  o.title = rec.title || '';
  o.why = rec.why || '';
  o.tip = rec.tip || '';
  return o;
}

export function toRecord(o) {
  return {
    slots: Object.fromEntries(CORE_SLOTS.map((k) => [k, o.slots[k]?.id || null])),
    accessories: (o.accessories || []).map((a) => a.id),
    ids: o.ids,
    source: o.source || 'engine',
    title: o.title || '',
    why: o.why || '',
    tip: o.tip || '',
    ...(o.noBelt ? { noBelt: true } : {}),
  };
}

/** Titre court et naturel pour une tenue proposée par le moteur local. */
export function localTitle(o, ctx) {
  const P = weatherPlan(ctx.weather);
  const parts = o.items.filter((i) => i.category !== 'accessory');
  const f = parts.length ? parts.reduce((a, i) => a + (i.formality ?? 2), 0) / parts.length : 2;
  let base = f < 1.7 ? 'Décontracté' : f < 2.5 ? 'Casual soigné' : f < 3.3 ? 'Smart casual' : f < 4.2 ? 'Élégant' : 'Très habillé';
  if (ctx.occasion === 'sport') base = 'Sportif';
  if (ctx.occasion === 'home') base = 'Tout confort';
  const colors = parts.map((p) => p.colors?.[0]).filter(Boolean).map(colorInfo);
  const accents = colors.filter((c) => !c.neutral);
  let mood = '';
  if (!accents.length && colors.length) mood = colors.every((c) => c.l < 0.35) ? 'tons sombres' : colors.every((c) => c.l > 0.6) ? 'tons clairs' : 'tout en neutres';
  else if (accents.length === 1) mood = `touche de ${accents[0].name.toLowerCase()}`;
  let weather = '';
  if (P.known) {
    if (P.rain) weather = 'spécial pluie';
    else if (P.veryCold) weather = 'spécial grand froid';
    else if (P.cold) weather = 'bien chaud';
    else if (P.hot) weather = 'tout en légèreté';
  }
  const extra = weather || mood;
  return extra ? `${base}, ${extra}` : base;
}
