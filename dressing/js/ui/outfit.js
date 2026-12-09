// Composition « à plat » d'une tenue et utilitaires associés.
import { html, ItemArt, isPhoto } from './kit.js';
import { Icon } from './icons.js';
import { CORE_SLOTS, describeOutfit, weatherPlan } from '../core/engine.js';
import { colorInfo } from '../core/colors.js';
import { typeInfo } from '../core/taxonomy.js';

const B = (x, y, w, h, r, z) => ({ x, y, w, h, r, z });

function layout(o) {
  const s = o.slots || {};
  const acc = o.accessories || [];
  const out = [];
  const put = (item, role, box) => item && out.push({ item, role, box });
  let accBoxes;
  if (s.dress) {
    if (s.outer) {
      put(s.outer, 'outer', B(1, 3, 46, 50, -3, 2));
      put(s.dress, 'dress', B(40, 1, 54, 64, 2, 3));
      put(s.knit, 'knit', B(4, 46, 34, 28, -5, 4));
    } else {
      put(s.dress, 'dress', B(18, 1, 60, 68, -1.5, 3));
      put(s.knit, 'knit', B(64, 6, 34, 30, 6, 4));
    }
    put(s.shoes, 'shoes', B(6, 68, 40, 28, 3, 5));
    accBoxes = [B(74, 66, 24, 19, -7, 6), B(76, 84, 21, 15, 8, 6), B(48, 80, 18, 15, -5, 6)];
  } else if (s.outer) {
    put(s.outer, 'outer', B(0, 2, 50, 52, -3, 2));
    if (s.knit) {
      put(s.knit, 'knit', B(46, 0, 46, 40, 2.5, 3));
      put(s.top, 'top', B(72, 31, 27, 24, 8, 4));
    } else put(s.top, 'top', B(47, 1, 47, 42, 2.5, 3));
    put(s.bottom, 'bottom', B(34, 40, 44, 56, -1.2, 1));
    put(s.shoes, 'shoes', B(1, 65, 38, 28, 3, 5));
    accBoxes = [B(78, 61, 21, 18, -7, 6), B(79, 81, 19, 16, 8, 6), B(4, 53, 21, 14, -5, 6)];
  } else {
    if (s.knit) {
      put(s.knit, 'knit', B(4, 2, 52, 46, -2.5, 3));
      put(s.top, 'top', B(56, 3, 34, 30, 6, 2));
    } else put(s.top, 'top', B(6, 2, 52, 46, -2.5, 3));
    put(s.bottom, 'bottom', B(46, 30, 46, 62, 1.5, 1));
    put(s.shoes, 'shoes', B(3, 62, 40, 30, -3, 5));
    accBoxes = s.knit ? [B(8, 47, 24, 16, -6, 6), B(28, 50, 16, 12, 5, 6), B(74, 4, 22, 18, 8, 2)] : [B(64, 3, 24, 20, 8, 6), B(8, 47, 24, 16, -6, 6), B(28, 50, 16, 12, 5, 6)];
  }
  acc.slice(0, 3).forEach((a, i) => put(a, 'accessory', accBoxes[i]));
  (o.extras || []).slice(0, 2).forEach((a, i) => put(a, 'extra', B(70 + i * 4, 60 + i * 18, 24, 20, 6, 6)));
  return out;
}

export function OutfitBoard({ outfit, mini = false, onPiece }) {
  if (!outfit) return null;
  const pieces = layout(outfit);
  if (!pieces.length) return html`<div class=${'board' + (mini ? ' mini' : '')}><div class="empty-note">Aucune pièce</div></div>`;
  return html`<div class=${'board' + (mini ? ' mini' : '')}>
    ${pieces.map(
      (p, i) => html`<button
        type="button"
        key=${p.item.id + p.role}
        class=${'piece' + (isPhoto(p.item) ? ' photo' : '')}
        style=${`left:${p.box.x}%;top:${p.box.y}%;width:${p.box.w}%;height:${p.box.h}%;--r:${p.box.r}deg;--d:${mini ? 0 : i * 70}ms;z-index:${p.box.z}`}
        onClick=${mini ? undefined : () => onPiece?.(p)}
        tabindex=${mini ? -1 : 0}
        aria-label=${mini ? p.item.name : `Changer : ${p.item.name}`}
      >
        <${ItemArt} item=${p.item} />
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
  const o = describeOutfit(ctx, slots, accessories);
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
