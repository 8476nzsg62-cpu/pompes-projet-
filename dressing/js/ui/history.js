// Historique : calendrier des tenues portées, et ajout après coup de la tenue d'un jour passé.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, ItemArt } from './kit.js';
import { Icon } from './icons.js';
import * as store from '../core/store.js';
import { repeatBlocks, blockLabel, CORE_SLOTS } from '../core/engine.js';
import { OCCASIONS } from '../core/taxonomy.js';
import { dayKey, parseDayKey, formatLongDate, capitalize } from '../core/util.js';
import { rateOutfit, fmtNote } from '../core/rating.js';
import { weatherFromRecord } from '../core/weather.js';
import { rateRecord, noteColor, weatherForDay, RatingMini } from './rating.js';

const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const DOW = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Pièce mise en avant pour illustrer une tenue (haut visible, sinon la première). */
export function heroOf(o, itemsById) {
  const its = (o?.ids || []).map((id) => itemsById[id]).filter(Boolean);
  return its.find((it) => ['knit', 'top', 'dress'].includes(it.category)) || its.find((it) => it.category === 'outer') || its[0] || null;
}

/** Ce qu'il se passe quand on touche un jour : voir la tenue, ou la noter si le jour est passé. */
export function openDay(date, outfits) {
  const o = outfits.find((x) => x.date === date && x.status === 'worn');
  if (o) openSheet('outfit', { outfitId: o.id });
  else if (date <= dayKey()) openSheet('logday', { date });
}

export function Calendar({ outfits, items, profile }) {
  const today = dayKey();
  const [month, setMonth] = useState(today.slice(0, 7));
  const itemsById = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const byDate = useMemo(() => {
    const m = {};
    for (const o of outfits) if (o.status === 'worn' && !m[o.date]) m[o.date] = o;
    return m;
  }, [outfits]);
  const [y, mo] = month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const nDays = new Date(y, mo, 0).getDate();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= nDays; d++) cells.push(dayKey(new Date(y, mo - 1, d, 12)));
  const shift = (n) => setMonth(dayKey(new Date(y, mo - 1 + n, 1, 12)).slice(0, 7));
  const count = cells.filter((d) => d && byDate[d]).length;
  const notes = useMemo(() => {
    const m = {};
    for (const d of Object.keys(byDate)) if (d.startsWith(month)) {
      try { m[d] = rateRecord(byDate[d], profile, itemsById).note; } catch { /* tenue incomplète */ }
    }
    return m;
  }, [byDate, month, profile, itemsById]);
  const vals = Object.values(notes);
  const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
  const isCurrent = month >= today.slice(0, 7);
  return html`<div class="cal">
    <div class="cal-head">
      <button class="icon-btn" onClick=${() => shift(-1)} aria-label="Mois précédent"><${Icon} name="chevronLeft" /></button>
      <b>${capitalize(fmtMonth.format(first))}</b>
      <button class="icon-btn" onClick=${() => shift(1)} disabled=${isCurrent} style=${isCurrent ? 'opacity:0.3' : ''} aria-label="Mois suivant"><${Icon} name="chevronRight" /></button>
    </div>
    <div class="cal-grid">
      ${DOW.map((l) => html`<span class="cal-dow">${l}</span>`)}
      ${cells.map((d) => {
        if (!d) return html`<span></span>`;
        const o = byDate[d];
        const hero = o ? heroOf(o, itemsById) : null;
        const future = d > today;
        return html`<button
          class=${'cal-day' + (o ? ' worn' : '') + (d === today ? ' today' : '') + (future ? ' future' : '')}
          onClick=${() => !future && openDay(d, outfits)}
          disabled=${future}
          aria-label=${formatLongDate(parseDayKey(d)) + (o ? ' : tenue portée' + (notes[d] != null ? `, notée ${fmtNote(notes[d])} sur 10` : '') : '')}
        >
          <span class="bubble">${hero ? html`<${ItemArt} item=${hero} />` : null}</span>
          ${notes[d] != null ? html`<span class="cal-note" style=${`background:${noteColor(notes[d])}`}>${fmtNote(notes[d])}</span>` : null}
          <span class="num">${Number(d.slice(8))}</span>
        </button>`;
      })}
    </div>
    <p class="footnote cal-foot">${count ? `${count} tenue${count > 1 ? 's' : ''} ce mois-ci${avg != null ? `, note moyenne ${fmtNote(avg)}/10` : ''}. ` : ''}Touche un jour passé pour ajouter ce que tu portais : je le note sur 10.</p>
  </div>`;
}

export function HistorySheet({ id, closing }) {
  const st = useStore();
  return html`<${Sheet} id=${id} closing=${closing} title="Historique">
    <div class="card"><${Calendar} outfits=${st.outfits} items=${st.items} profile=${st.profile} /></div>
    <p class="group-foot">Chaque tenue reçoit une note sur 10 : couleurs, silhouette, météo du jour et occasion. Un vêtement porté un jour ne t'est jamais reproposé le lendemain. Seules tes vestes, tes chaussures et tes accessoires peuvent revenir deux jours de suite.</p>
  <//>`;
}

const SECTIONS = [
  { slot: 'top', cat: 'top', label: 'Haut' },
  { slot: 'knit', cat: 'knit', label: 'Pull ou sweat', optional: true },
  { slot: 'bottom', cat: 'bottom', label: 'Bas' },
  { slot: 'dress', cat: 'dress', label: 'Robe ou combi', optional: true },
  { slot: 'outer', cat: 'outer', label: 'Veste ou manteau', optional: true },
  { slot: 'shoes', cat: 'shoes', label: 'Chaussures' },
  { slot: 'acc', cat: 'accessory', label: 'Accessoires', optional: true, multi: true },
];

/** Noter (ou corriger) la tenue d'un jour, en respectant la règle « pas deux jours de suite ». */
export function LogDaySheet({ id, closing, date, outfitId }) {
  const st = useStore();
  const existing = outfitId ? st.outfits.find((o) => o.id === outfitId) : null;
  const active = st.items.filter((i) => (i.status || 'active') !== 'archived');
  const others = st.outfits.filter((o) => o.id !== outfitId);
  const blocks = useMemo(() => repeatBlocks(others, date, st.items), [st.outfits, st.items, date, outfitId]);
  const isToday = date === dayKey();
  const [sel, setSel] = useState(() => {
    const s = { top: null, knit: null, bottom: null, dress: null, outer: null, shoes: null, acc: [] };
    if (existing?.slots) {
      for (const k of CORE_SLOTS) s[k] = existing.slots[k] || null;
      s.acc = [...(existing.accessories || [])];
    } else if (existing) {
      for (const iid of existing.ids || []) {
        const it = st.items.find((i) => i.id === iid);
        if (!it) continue;
        if (it.category === 'accessory') s.acc.push(iid);
        else if (!s[it.category]) s[it.category] = iid;
      }
    }
    return s;
  });
  const [occ, setOcc] = useState(existing?.occasion || 'casual');
  const byId = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  // Météo du jour (gratuite, Open-Meteo) pour que la note en tienne compte
  const [wx, setWx] = useState(existing?.weather || null);
  useEffect(() => {
    if (wx) return;
    let alive = true;
    weatherForDay(date).then((w) => alive && w && setWx(w)).catch(() => {});
    return () => { alive = false; };
  }, [date]);
  const chosen = [...CORE_SLOTS.map((k) => sel[k]), ...sel.acc].filter(Boolean);
  const conflicts = chosen.filter((x) => blocks.has(x)).map((x) => byId[x]).filter(Boolean);
  const complete = (sel.top || sel.knit || sel.dress) && (sel.bottom || sel.dress);
  const rating = useMemo(() => {
    if (!complete) return null;
    const slots = Object.fromEntries(CORE_SLOTS.map((k) => [k, sel[k] ? byId[sel[k]] || null : null]));
    try {
      return rateOutfit({ date, weather: weatherFromRecord(wx), occasion: occ, prefs: st.profile }, slots);
    } catch {
      return null;
    }
  }, [sel, occ, wx, st.profile, byId, date, complete]);

  const toggle = (sec, it) => {
    if (blocks.has(it.id)) {
      store.toast(`${blockLabel(blocks.get(it.id), isToday)} : pas deux jours de suite`, { icon: 'clock', tone: 'bad' });
      return;
    }
    if (sec.multi) {
      const cur = sel.acc;
      setSel({ ...sel, acc: cur.includes(it.id) ? cur.filter((x) => x !== it.id) : [...cur, it.id].slice(-3) });
      return;
    }
    const next = { ...sel, [sec.slot]: sel[sec.slot] === it.id ? null : it.id };
    if (sec.slot === 'dress' && next.dress) { next.top = null; next.bottom = null; }
    if ((sec.slot === 'top' || sec.slot === 'bottom') && next[sec.slot]) next.dress = null;
    setSel(next);
  };

  const save = async () => {
    const slots = Object.fromEntries(CORE_SLOTS.map((k) => [k, sel[k] || null]));
    const ids = [...CORE_SLOTS.map((k) => slots[k]).filter(Boolean), ...sel.acc];
    const rec = {
      ...(existing || {}),
      date,
      status: 'worn',
      slots,
      accessories: sel.acc,
      ids,
      occasion: occ,
      weather: wx || existing?.weather || null,
      source: existing?.source || 'manual',
      title: existing?.title || '',
    };
    await store.saveOutfit(rec);
    if (!existing) await store.learn({ type: 'wear', ids });
    closeSheet(id);
    store.toast(existing ? 'Tenue modifiée' : 'Tenue ajoutée à ton historique', { icon: 'checkCircle' });
  };

  return html`<${Sheet} id=${id} closing=${closing} title=${formatLongDate(parseDayKey(date))} full
    footer=${html`<${RatingMini} rating=${rating} /><button class="btn primary block" onClick=${save} disabled=${!complete || conflicts.length > 0}>${existing ? 'Enregistrer' : 'Ajouter à mon historique'}</button>`}>
    <p class="muted" style="margin:2px 4px 6px;font-size:15px;line-height:1.45">${existing ? 'Corrige la tenue de ce jour.' : 'Qu’est-ce que tu portais ce jour-là ? Touche les pièces.'}</p>
    ${conflicts.length
      ? html`<div class="hint"><${Icon} name="info" /><span>${conflicts.map((c) => c.name).join(', ')} : ${blockLabel(blocks.get(conflicts[0].id), isToday).toLowerCase()}. Choisis une autre pièce : pas deux jours de suite.</span></div>`
      : null}
    ${SECTIONS.map((sec) => {
      const list = active.filter((i) => i.category === sec.cat);
      if (!list.length) return null;
      list.sort((a, b) => !!blocks.has(a.id) - !!blocks.has(b.id));
      return html`<div class="log-sec">
        <div class="group-title" style="margin-left:4px">${sec.label}${sec.optional ? html` <span class="opt">facultatif</span>` : null}</div>
        <div class="pick-row">
          ${list.map((it) => {
            const on = sec.multi ? sel.acc.includes(it.id) : sel[sec.slot] === it.id;
            const bl = blocks.get(it.id);
            return html`<button type="button" class=${'pick' + (on ? ' on' : '') + (bl ? ' blocked' : '')} onClick=${() => toggle(sec, it)} aria-pressed=${on} aria-label=${it.name}>
              <span class="pick-art"><${ItemArt} item=${it} />${on ? html`<i class="pick-check"><${Icon} name="check" /></i>` : null}</span>
              <span class="pick-name">${it.name}</span>
              ${bl ? html`<span class="pick-tag">${blockLabel(bl, isToday)}</span>` : null}
            </button>`;
          })}
        </div>
      </div>`;
    })}
    <div class="group-title" style="margin-left:4px">Occasion</div>
    <${Chips} options=${OCCASIONS.map((o) => ({ value: o.id, label: o.label }))} value=${occ} onChange=${setOcc} />
  <//>`;
}

