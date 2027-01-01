// Le récap du mois, plein écran, en une trentaine de secondes : il avance tout seul, on touche pour passer,
// on garde le doigt appuyé pour s'arrêter, on glisse vers le bas pour fermer. Le calcul est dans core/wrap.js.
import { html, useState, useEffect, useMemo, useRef, useStore, openSheet, closeSheet, ItemArt } from './kit.js';
import { Icon } from './icons.js';
import { OutfitBoard, hydrate } from './outfit.js';
import { rateRecord, NotePill } from './rating.js';
import * as store from '../core/store.js';
import { monthWrap, wrapDue, wrapMonths, wornIn } from '../core/wrap.js';
import { capitalize, dayKey, formatLongDate, parseDayKey } from '../core/util.js';

const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long' });
const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const nameOf = (month) => fmtMonth.format(parseDayKey(`${month}-01`));
const ofMonth = (month) => (/^[aeiouyàâéèêîôû]/i.test(nameOf(month)) ? 'd’' : 'de ') + nameOf(month);
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const times = (n) => `${n} fois`;

/** Un nombre qui monte jusqu'à sa valeur. */
function Count({ to, wait = 0 }) {
  const [v, setV] = useState(calm() ? to : 0);
  useEffect(() => {
    if (calm()) return undefined;
    let raf = 0, t0 = 0;
    const tick = (t) => {
      t0 ||= t;
      const k = Math.min(1, Math.max(0, (t - t0 - wait) / 900));
      setV(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return html`<span class="wr-count" aria-label=${to}>${v}</span>`;
}

const StarRow = ({ n }) => html`<div class="wr-stars" role="img" aria-label=${`${n} étoile${n > 1 ? 's' : ''} sur 5`}>
  ${[1, 2, 3, 4, 5].map((v) => html`<span class=${v <= n ? 'on' : ''} style=${`--i:${v}`}><${Icon} name=${v <= n ? 'starFill' : 'star'} /></span>`)}
</div>`;

const Piece = ({ item, cls = '', style = '' }) => html`<div class=${'wr-piece ' + cls} style=${style}><${ItemArt} item=${item} full /></div>`;
const Halo = ({ item }) => html`<i class="wr-halo" style=${`--c:${item?.colors?.[0]?.hex || '#8e8e93'}`}></i>`;

function Head({ over, title, sub }) {
  return html`<header class="wr-text"><p>${over}</p><h2>${title}</h2>${sub ? html`<small>${sub}</small>` : null}</header>`;
}

// l'éventail d'ouverture : place (en % de la scène), taille, angle
const FAN = [[50, 40, 50, -2], [22, 26, 40, -9], [79, 27, 40, 8], [27, 66, 42, 5], [76, 68, 42, -6], [50, 80, 36, 3], [51, 12, 32, 4]];

function Intro({ w }) {
  return html`<div class="wr-slide">
    <${Head} over="Ton récap" title=${capitalize(nameOf(w.month))} />
    <div class="wr-stage wr-fan">
      ${w.top.slice(0, FAN.length).map((it, i) => html`<${Piece} item=${it} cls="fly" style=${`left:${FAN[i][0]}%;top:${FAN[i][1]}%;width:${FAN[i][2]}%;--r:${FAN[i][3]}deg;--i:${i};z-index:${9 - i}`} />`)}
    </div>
    <div class="wr-foot"><p class="wr-big"><${Count} to=${w.count} wait=${350} /> tenues</p><p>avec ${w.pieces} vêtements différents</p></div>
  </div>`;
}

function Look({ w, st, byId, low }) {
  const r = low ? w.least : w.fav, rec = r.outfit;
  const o = useMemo(() => hydrate(rec, { date: rec.date, weather: null, occasion: rec.occasion || 'casual', items: st.items, history: [], memory: st.memory, prefs: st.profile }, byId), [rec]);
  const say = r.by === 'note'
    ? low ? 'La moins bien notée par l’app. Tes étoiles rendront le prochain récap plus juste.' : 'La mieux notée par l’app. Mets des étoiles à tes tenues : ce sera ton avis.'
    : low ? (r.stars <= 2 ? 'Je mets déjà moins souvent ces pièces ensemble.' : r.stars === 3 ? 'Rien de raté : juste un peu moins ton truc.' : 'Même la moins aimée te plaît : beau mois.') : 'Je te proposerai plus souvent des tenues comme celle-ci.';
  return html`<div class=${'wr-slide' + (low ? ' low' : '')}>
    <${Head} over=${low ? 'La tenue la moins aimée' : 'Ta tenue préférée'} title=${formatLongDate(parseDayKey(rec.date))} sub=${rec.title || ''} />
    <div class="wr-stage"><div class="wr-board" inert><${OutfitBoard} outfit=${o} /></div></div>
    <div class="wr-foot">${r.by === 'stars' ? html`<${StarRow} n=${r.stars} />` : html`<div class="wr-pill"><${NotePill} rating=${{ note: r.note, verdict: '' }} /></div>`}<p>${say}</p></div>
  </div>`;
}

function Most({ w }) {
  const { item, n, dates } = w.most, on = new Set(dates.map((d) => Number(d.slice(8)))), pad = (parseDayKey(`${w.month}-01`).getDay() + 6) % 7;
  let k = 0;
  return html`<div class="wr-slide">
    <${Head} over="Ton vêtement le plus porté" title=${item.name} />
    <div class="wr-stage"><${Halo} item=${item} /><${Piece} item=${item} cls="solo rise" /></div>
    <div class="wr-foot wr-row">
      <p class="wr-big"><${Count} to=${n} wait=${250} /> fois</p>
      <div class="wr-dots" aria-hidden="true">
        ${Array.from({ length: pad }, () => html`<i class="off"></i>`)}
        ${Array.from({ length: w.days }, (_, d) => html`<i class=${on.has(d + 1) ? 'on' : ''} style=${on.has(d + 1) ? `--i:${k++}` : ''}></i>`)}
      </div>
    </div>
  </div>`;
}

function Idle({ w }) {
  const { item, n, last, others } = w.idle;
  const head = n ? `Porté ${times(n)} ce mois-ci.` : last ? `Pas sorti ce mois-ci. Dernière fois : le ${fmtDay.format(parseDayKey(last))}.` : 'Pas encore porté, d’après ton calendrier.';
  return html`<div class="wr-slide">
    <${Head} over="Ton vêtement le moins porté" title=${item.name} />
    <div class="wr-stage"><${Halo} item=${item} /><${Piece} item=${item} cls="solo wake" /></div>
    <div class="wr-foot"><p>${head}</p>${others ? html`<p>${others > 1 ? `${others} autres pièces de saison sont restées` : 'Une autre pièce de saison est restée'} au placard.</p>` : null}</div>
  </div>`;
}

function Colors({ w }) {
  const max = w.colors[0].share;
  return html`<div class="wr-slide">
    <${Head} over="Tes couleurs du mois" title=${w.colors.length > 1 ? `${w.colors[0].name}, puis ${w.colors[1].name.toLowerCase()}` : w.colors[0].name} />
    <div class="wr-stage wr-cols">
      ${w.colors.map((c, i) => html`<div class="wr-col" style=${`--i:${i}`}>
        <b>${c.share} %</b><span style=${`--c:${c.hex};height:${Math.max(9, (c.share / max) * 100)}%`}></span><small>${c.name}</small>
      </div>`)}
    </div>
    <div class="wr-foot"><p>La couleur principale de chaque vêtement porté.</p></div>
  </div>`;
}

function Duo({ w }) {
  const rank = (i) => ['outer', 'knit', 'top', 'dress', 'bottom'].indexOf(i.category), [a, b] = [...w.duo.items].sort((x, y) => rank(x) - rank(y));
  return html`<div class="wr-slide">
    <${Head} over="Ton duo du mois" title=${`Ensemble ${times(w.duo.n)}`} />
    <div class="wr-stage wr-duo"><${Halo} item=${a} /><${Piece} item=${a} cls="left" /><${Piece} item=${b} cls="right" /></div>
    <div class="wr-foot"><p>${a.name}<br />et ${b.name}</p></div>
  </div>`;
}

function Recap({ w, st, byId, again, done }) {
  const rec = w.fav.outfit;
  const o = useMemo(() => hydrate(rec, { date: rec.date, weather: null, occasion: rec.occasion || 'casual', items: st.items, history: [], memory: st.memory, prefs: st.profile }, byId), [rec]);
  const cell = (label, value, art) => html`<div class="wr-cell"><span>${label}</span>${art}<b>${value}</b></div>`;
  return html`<div class="wr-slide end">
    <${Head} over=${`${w.count} tenues`} title=${`${capitalize(nameOf(w.month))} en un coup d’œil`} />
    <div class="wr-grid">
      ${cell('Tenue préférée', capitalize(fmtDay.format(parseDayKey(rec.date))), html`<div class="wr-mini"><${OutfitBoard} outfit=${o} mini /></div>`)}
      ${w.most ? cell('Le plus porté', times(w.most.n), html`<div class="wr-mini"><${Piece} item=${w.most.item} /></div>`) : null}
      ${w.idle ? cell('Le moins porté', w.idle.n ? times(w.idle.n) : 'Au placard', html`<div class="wr-mini"><${Piece} item=${w.idle.item} /></div>`) : null}
      ${w.duo ? cell('Le duo', times(w.duo.n), html`<div class="wr-mini two">${w.duo.items.map((it) => html`<${Piece} item=${it} />`)}</div>`) : null}
      ${w.colors.length ? html`<div class="wr-band" role="img" aria-label=${`Couleurs : ${w.colors.map((c) => `${c.name} ${c.share} %`).join(', ')}`}>${w.colors.map((c) => html`<i style=${`background:${c.hex};flex:${c.share}`}></i>`)}</div>` : null}
    </div>
    <div class="wr-btns"><button class="btn" onClick=${again}><${Icon} name="refresh" />Revoir</button><button class="btn primary" onClick=${done}>Terminer</button></div>
  </div>`;
}

export function WrapSheet({ id, closing, month }) {
  const st = useStore();
  // figé à l'ouverture : rien ne bouge pendant qu'on regarde
  const [byId] = useState(() => Object.fromEntries(st.items.map((i) => [i.id, i])));
  const [w] = useState(() => monthWrap({ month, outfits: st.outfits, items: st.items, note: (o) => { try { return rateRecord(o, st.profile, byId)?.note ?? null; } catch { return null; } } }));
  const [step, setStep] = useState(0), [hold, setHold] = useState(false), [shown, setShown] = useState(false);
  const ref = useRef(null), touch = useRef(null);
  const slides = useMemo(() => (w ? [['intro', Intro], ['fav', Look], w.least && ['low', Look], w.most && ['most', Most], w.idle && ['idle', Idle], w.colors.length && ['colors', Colors], w.duo && ['duo', Duo], ['end', Recap]].filter(Boolean) : []), [w]);
  const last = slides.length - 1, close = () => closeSheet(id);
  const go = (n) => setStep(Math.max(0, Math.min(last, n)));
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    ref.current?.focus({ preventScroll: true });
    if (!w) close();
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => { if (w && step === last && !(st.settings.wrapSeen >= month)) store.updateSettings({ wrapSeen: month }); }, [step]);
  if (!w) return null;
  const onKey = (e) => {
    const f = { ArrowRight: () => go(step + 1), ArrowLeft: () => go(step - 1), Escape: close }[e.key];
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  };
  const down = (e) => { touch.current = { y: e.clientY, t: Date.now(), dy: 0 }; setHold(true); };
  const move = (e) => {
    if (!touch.current) return;
    const dy = (touch.current.dy = Math.max(0, e.clientY - touch.current.y));
    if (ref.current) ref.current.style.setProperty('--dy', `${dy > 8 ? dy : 0}px`);
  };
  const up = () => {
    const t = touch.current;
    touch.current = null;
    setHold(false);
    ref.current?.style.setProperty('--dy', '0px');
    if (t?.dy > 90) close();
    return t;
  };
  // un appui long ou un glissé n'est pas un « suivant »
  const tap = useRef(true), turn = (n) => () => tap.current && go(step + n);
  const end = () => { const t = up(); tap.current = !t || (Date.now() - t.t < 350 && t.dy < 12); setTimeout(() => { tap.current = true; }, 60); };
  const [key, C] = slides[step];
  return html`<section ref=${ref} class=${'recap' + (shown && !closing ? ' in' : '') + (hold ? ' hold' : '')} role="dialog" aria-modal="true" aria-label=${`Récap ${ofMonth(month)}`} tabindex="-1"
    onKeyDown=${onKey} onPointerDown=${down} onPointerMove=${move} onPointerUp=${end} onPointerCancel=${up}>
    <div class="wr-in">
      <div class="wr-bars" aria-hidden="true">${slides.map((_, k) => html`<i class=${k < step ? 'done' : k === step ? 'on' : ''}><b key=${`${k}-${step}`} onAnimationEnd=${() => k === step && k < last && go(step + 1)}></b></i>`)}</div>
      <div class="wr-top"><span>${capitalize(nameOf(month))} ${month.slice(0, 4)}</span><button class="icon-btn" onClick=${close} aria-label="Fermer"><${Icon} name="xmark" /></button></div>
      <div class="wr-view" aria-live="polite" key=${key + step}><${C} w=${w} st=${st} byId=${byId} low=${key === 'low'} again=${() => go(0)} done=${close} /></div>
      ${step < last ? html`<button class="wr-prev" aria-label="Précédent" onClick=${turn(-1)}></button><button class="wr-next" aria-label="Suivant" onClick=${turn(1)}></button>` : null}
    </div>
    <div class="wr-load" aria-hidden="true">${[...w.top, w.idle?.item].filter(Boolean).map((it) => html`<${ItemArt} item=${it} full />`)}</div>
  </section>`;
}

/** Sur « Aujourd'hui », en fin de mois : une ligne, jusqu'à ce que le récap soit vu. */
export function WrapRow({ outfits, seen }) {
  const month = wrapDue(outfits, dayKey(), seen);
  if (!month) return null;
  return html`<button class="wrap-row" onClick=${() => openSheet('wrap', { month })}>
    <span class="wrap-row-ic"><${Icon} name="sparkles" /></span>
    <span class="grow"><b>Ton récap ${ofMonth(month)}</b><small>Ta tenue préférée, tes couleurs, ton duo…</small></span>
    <${Icon} name="chevronRight" class="chev" />
  </button>`;
}

/** Sous le calendrier : les récaps des mois passés. */
export function WrapList({ outfits, max = 12 }) {
  const months = wrapMonths(outfits).slice(0, max);
  if (!months.length) return null;
  return html`<div class="group wrap-list">${months.map((m) => html`<button class="cell" onClick=${() => openSheet('wrap', { month: m })}>
    <span class="ic" style="background:#5e5ce6"><${Icon} name="sparkles" /></span><span class="label">Récap ${ofMonth(m)}</span><span class="value">${wornIn(outfits, m).length} tenues</span><${Icon} name="chevronRight" class="chev" /></button>`)}</div>`;
}
