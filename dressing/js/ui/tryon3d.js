// « Sur moi » : la tenue entière, portée par ton mannequin (core/mannequin.js : ta taille, ta carrure, ton buste, tes bras, tes jambes).
// Chaque pièce est mise à ses mesures, posée sur le corps, et les couches s'emboîtent (core/dressup.js) ; l'essayage dit
// ce qui tombe bien et ce qui cloche (core/drape.js). On tourne, on zoome, on échange une pièce : le mannequin se rhabille.
// Tout est calculé sur le téléphone, rien n'est envoyé.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { Sheet, Thumb, ScoreRing, Spinner, useStore, openSheet, closeSheet } from './kit.js';
import { Icon } from './icons.js';
import { OutfitBoard } from './outfit.js';
import { NotePill } from './rating.js';
import { can3D } from './dressing3d.js';
import { openStage } from './stage-gl.js';
import { readPiece } from './piece3d.js';
import { clamp, lerp, outCubic, spring } from '../core/closet.js';
import { canInflate, qMul, qTurn, readModel } from '../core/volume.js';
import { bodyOf, bestFit, tryOn } from '../core/drape.js';
import { mannequin } from '../core/mannequin.js';
import { dressSoon, opens } from '../core/dressup.js';
import { alternativesFor, describeOutfit } from '../core/engine.js';
import { rateOutfit, fmtNote } from '../core/rating.js';

const RAD = Math.PI / 180;
const WORN = ['outer', 'knit', 'top', 'bottom', 'shoes'];
const SLOT = { outer: 'Veste', knit: 'Pull', top: 'Haut', bottom: 'Bas', shoes: 'Chaussures' };
const KEEP = 9; // pièces gardées prêtes sur la carte graphique
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Une tenue s'essaie si elle a au moins un haut et un bas. */
export const canTry = (slots) => !!(slots && !slots.dress && slots.bottom && (slots.top || slots.knit || slots.outer));

/** Ouverts par défaut : on voit ce qu'il y a dessous. Ton dernier choix est gardé tant que l'app est ouverte. */
const wide = { outer: true, knit: true, col: false }; // col : celui de la chemise, sorti par-dessus le pull (sinon il dépasse juste)
/** Le mot juste pour ce qui s'ouvre : [nom, ouvert, fermé]. */
const noun = (it) => { const t = `${it?.type || ''} ${it?.name || ''}`.toLowerCase(), m = opens(it) === 'zip' ? 'Zip' : /manteau|parka|caban|trench/.test(t) ? 'Manteau' : /coupe|blouson|harrington|bomber/.test(t) ? 'Blouson' : /gilet|cardigan/.test(t) ? 'Gilet' : ''; return m ? [m, 'ouvert', 'fermé'] : ['Veste', 'ouverte', 'fermée']; };

let base = null; // le corps de départ, lu une seule fois
const readBody = () => (base ||= fetch('room/mannequin.vet').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('mannequin')))).then(readModel).catch((e) => { base = null; throw e; }));
const decode = (m) => Promise.all(m.images.map((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }))));

/* ---------------- Le mannequin ---------------- */

/** La scène : slots, les pièces portées ({} : le mannequin seul) ; body : tes mensurations ; mini : posé dans une page qui défile ; onFail : pas de 3D ici. */
export function Mannequin({ slots, body, tuck = false, mini = false, onFail, children }) {
  const root = useRef(null), canvasRef = useRef(null), api = useRef(null);
  const [state, setState] = useState('load'); // load : première fois ; swap : il se change ; on
  const [gen, setGen] = useState(0);
  const [open, setOpen] = useState(() => ({ ...wide }));
  const [can, setCan] = useState([]); // ce qui s'ouvre dans cette tenue
  const toggle = (k) => { wide[k] = !open[k]; setOpen({ ...open, [k]: !open[k] }); };
  const key = WORN.map((k) => { const i = slots[k]; return i ? `${i.id}:${i.model || i.image || i.photo || ''}:${JSON.stringify(i.measures || '')}:${i.size || ''}:${i.fit || ''}` : ''; }).join('|') + JSON.stringify(body || '') + tuck, gape = ['outer', 'knit', 'col'].filter((k) => k === 'col' || opens(slots[k])).map((k) => `${k}${open[k] ? 1 : 0}`).join();

  useEffect(() => {
    const canvas = canvasRef.current;
    let stage = null;
    try { stage = can3D() && canInflate() ? openStage(canvas) : null; } catch (_) { /* pas de WebGL 2 */ }
    if (!stage) { onFail?.(); return undefined; }
    let alive = true, lost = false;
    const still = calm(), kept = new Map(); // pièce → { m, images, tex, at }
    const s = { W: 1, H: 1, dpr: 1, px: 1, tall: 1.8, parts: [], turn: 0, yaw: still ? -22 : -70, yv: 0, yawTo: still ? null : -22, pitch: 3, zoom: 1, zoomTo: null, x: 0, y: 0, to: null, raf: 0, last: 0, held: false, mix: 1, lag: 0, lv: 0, was: null, memo: {}, key: '' };

    const kick = () => { if (!s.raf && alive) { s.last = 0; s.raf = requestAnimationFrame(frame); } };
    /** Le mannequin ne sort jamais du cadre : on ne se promène que sur ce qui dépasse. */
    const bound = () => { const ex = Math.max(0, (s.zoom - 1) * s.W * 0.32), ey = Math.max(0, (s.tall * s.px * s.zoom - s.H * 0.9) / 2); s.x = clamp(s.x, -ex, ex); s.y = clamp(s.y, -ey, ey); };
    const paint = () => {
      const q = qMul(qTurn(1, 0, 0, s.pitch * RAD), qTurn(0, 0, 1, s.yaw * RAD)), px = s.px * s.zoom, y = s.y + s.H * 0.004 * s.zoom, tilt = s.pitch * RAD;
      stage.begin();
      if (!s.parts.length) return;
      const foot = y + (s.tall / 2) * px * Math.cos(tilt), deep = Math.max(0.05, Math.abs(Math.sin(tilt)));
      stage.shadow(s.x, foot, px * 0.34, px * (0.03 + 0.24 * deep), 0.2); stage.shadow(s.x, foot, px * 0.19, px * (0.016 + 0.15 * deep), 0.26);
      const lagR = [0, 0, s.lag], m = s.mix < 1 ? s.mix * s.mix * (3 - 2 * s.mix) : 1;
      for (const p of s.parts) stage.draw(p.g, { x: s.x, y, px, q, far: 6, sink: p.sink, hole: p.hole, fold: p.fold, shade: p.shade, mix: m, lagR });
    };
    function frame(t) {
      s.raf = 0;
      if (!alive || lost) return;
      const dt = s.last ? Math.min(0.034, (t - s.last) / 1000) : 1 / 60;
      s.last = t;
      let go = false;
      if (s.mix < 1) { s.mix = Math.min(1, s.mix + dt / 0.55); go = true; } // la veste s'ouvre, ou se referme
      if (s.yawTo != null) { [s.yaw, s.yv] = spring(s.yaw, s.yv, s.yawTo, dt, 26, 9.4); go = true; if (Math.abs(s.yaw - s.yawTo) < 0.05 && Math.abs(s.yv) < 0.3) { s.yaw = s.yawTo; s.yawTo = null; s.yv = 0; } } else if (!s.held && Math.abs(s.yv) > 2) { s.yaw += s.yv * dt; s.yv *= Math.exp(-dt * 3.1); go = true; }
      if (s.to) { const k = outCubic((s.to.t += dt / 0.34)); s.zoom = lerp(s.to.a[0], s.to.b[0], k); s.x = lerp(s.to.a[1], s.to.b[1], k); s.y = lerp(s.to.a[2], s.to.b[2], k); if (s.to.t >= 1) s.to = null; bound(); go = true; }
      // le tissu suit avec un temps de retard : plus il tourne vite, plus le bas des vêtements traîne, puis il se repose
      const speed = s.was == null ? 0 : (s.yaw - s.was) / dt; s.was = s.yaw;
      if (!still) { [s.lag, s.lv] = spring(s.lag, s.lv, clamp(-speed * 0.0011, -0.24, 0.24), dt, 150, 11); if (Math.abs(s.lag) > 0.0008 || Math.abs(s.lv) > 0.004) go = true; else s.lag = s.lv = 0; }
      paint();
      if (go) s.raf = requestAnimationFrame(frame);
    }
    const measure = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      s.W = r.width; s.H = r.height; s.dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(4.4e6 / (s.W * s.H)));
      s.px = Math.min((s.H * 0.915) / s.tall, s.W / 0.78);
      stage.size(s.W, s.H, s.dpr); bound(); s.raf ||= 0; if (s.parts.length) paint(); // tout de suite : une toile redimensionnée est vide
    };

    /** Une pièce, lue une fois puis gardée le temps de l'essayage. */
    const piece = async (id, read) => {
      let p = kept.get(id);
      if (!p) { p = read(); kept.set(id, p); p.catch(() => kept.delete(id)); }
      const r = await p;
      if (r) r.at = performance.now(); else kept.delete(id);
      return r;
    };
    const wear = async ({ slots, body, tuck, open, key }) => {
      const turn = ++s.turn, B = bodyOf(body || {}), got = {}, same = s.key === key && s.parts.length > 0; // same : la même tenue, on ouvre ou on ferme seulement
      if (s.parts.length && !same) setState('swap');
      let nude;
      try {
        nude = await piece('corps', async () => { const m = await readBody(); return { m, images: await decode(m) }; });
      } catch (_) { if (alive) onFail?.(); return; }
      await Promise.all(WORN.map(async (k) => {
        const it = slots[k];
        if (!it) return;
        try { const r = await piece(`${it.id}:${it.model || ''}`, () => readPiece(it, { raw: true })); if (r) got[k] = { ...r, item: it, from: r }; } catch (_) { /* image illisible : il se passe de cette pièce */ }
      }));
      await new Promise((ok) => setTimeout(ok, s.parts.length && !same ? 170 : 0)); // le temps que l'ancienne tenue s'efface
      if (!alive || turn !== s.turn) return;
      const any = WORN.some((k) => got[k]);
      const R = any ? await dressSoon(() => alive && turn === s.turn, nude.m, B, got, { tuck, open, memo: s.memo }) : { height: B.height / 100, parts: [{ key: 'body', m: mannequin(nude.m, B), sink: 0, hole: 0 }] };
      if (!R || !alive || turn !== s.turn) return;
      const old = s.parts, before = {};
      if (same && !still) old.forEach((p) => { before[p.key] = p.key === 'shoes' ? null : p.pose; });
      s.parts = R.parts.map(({ key: k, m, sink, hole, fold, shade, from }) => {
        const src = k === 'body' ? nude : got[k === 'col' || k === 'ombre' ? 'top' : k].from, g = stage.load(m, src.images, src.tex, before[k] || (same && !still ? from : null)); // le col se déplie, depuis le cou
        if (!src.tex) { src.tex = g.tex; src.images.forEach((i) => i.close?.()); src.images = null; }
        return { g, key: k, sink, hole, fold, shade, pose: { pos: m.pos, E: m.E, idx: m.idx } };
      });
      s.key = key; s.mix = same && !still ? 0 : 1;
      old.forEach((p) => p.g.free(true));
      s.tall = R.height;
      // les pièces essayées il y a longtemps rendent leur place
      const worn = new Set([nude, ...Object.values(got).map((p) => p.from)]), spare = [];
      for (const [id, p] of kept) { const r = await p.catch(() => null); if (r?.tex && !worn.has(r)) spare.push([r.at, id, r]); }
      spare.sort((a, b) => b[0] - a[0]).slice(Math.max(0, KEEP - worn.size)).forEach(([, id, r]) => { stage.drop(r.tex); kept.delete(id); });
      if (!alive) return;
      measure(); kick(); setState('on'); setCan(['outer', 'knit', 'col'].filter((k) => R.can?.[k]));
    };

    const gone = (e) => { e.preventDefault(); lost = true; if (alive && !document.hidden) setGen((g) => g + 1); }; // l'iPhone a vidé la carte graphique : on recommence à neuf
    const back = () => { if (lost && alive && !document.hidden) setGen((g) => g + 1); };
    canvas.addEventListener('webglcontextlost', gone);
    document.addEventListener('visibilitychange', back);
    const ro = new ResizeObserver(measure);
    ro.observe(canvas); measure();

    const glide = (zoom, x, y) => { s.to = { t: 0, a: [s.zoom, s.x, s.y], b: [zoom, x, y] }; if (still) s.to.t = 1; kick(); };
    /** Zoomer en gardant le même point sous le doigt (x, y : depuis le milieu de la scène). */
    const at = (z, x, y) => { const k = z / s.zoom; return [z, x - (x - s.x) * k, y - (y - s.y) * k]; };
    api.current = {
      wear, kick,
      hold() { s.held = true; s.yawTo = null; s.yv = 0; s.to = null; },
      turn(dx, dy, ms) {
        const v = (dx * 0.55) / Math.max(0.008, ms / 1000);
        s.yaw += dx * 0.55; s.yv = lerp(s.yv, clamp(v, -900, 900), 0.4);
        if (s.zoom > 1.05) s.y += dy; else s.pitch = clamp(s.pitch + dy * 0.18, -14, 42);
        bound(); kick();
      },
      pinch(k, x, y, dx, dy) { [s.zoom, s.x, s.y] = at(clamp(s.zoom * k, 1, 4.2), x, y); s.x += dx; s.y += dy; bound(); kick(); },
      release(ms) { s.held = false; if (ms > 90) s.yv = 0; if (s.zoom < 1.04 && !s.to) glide(1, 0, 0); kick(); },
      tap2(x, y) { if (s.zoom > 1.2) glide(1, 0, 0); else glide(...at(2.3, x, y)); },
      spin(d) { s.yawTo = Math.round((s.yaw + d) / 45) * 45; kick(); },
    };
    return () => {
      alive = false; cancelAnimationFrame(s.raf); ro.disconnect(); api.current = null;
      canvas.removeEventListener('webglcontextlost', gone); document.removeEventListener('visibilitychange', back);
      stage.end();
    };
  }, [gen]);
  useEffect(() => { api.current?.wear({ slots, body, tuck, open, key }); }, [key, gape, gen]);

  // un doigt : il tourne (et se penche, ou défile quand on est de près) ; deux doigts : zoom ; deux touches : de près, puis en entier
  const touch = useRef({ at: new Map(), t: 0, tap: null });
  const spot = (e) => { const r = canvasRef.current.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  const down = (e) => {
    if (e.target.closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const T = touch.current, p = spot(e);
    if (mini && T.at.size) return; // dans une page, un seul doigt : le reste sert à défiler
    T.at.set(e.pointerId, p); T.t = e.timeStamp; T.moved = T.at.size > 1; T.from = p;
    api.current?.hold();
  };
  const move = (e) => {
    const T = touch.current, was = T.at.get(e.pointerId);
    if (!was) return;
    const p = spot(e);
    if (Math.hypot(p[0] - T.from[0], p[1] - T.from[1]) > 7) T.moved = true;
    if (T.at.size === 1) { if (T.moved) api.current?.turn(p[0] - was[0], mini ? 0 : p[1] - was[1], e.timeStamp - T.t); } else {
      const o = [...T.at].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(was[0] - o[0], was[1] - o[1]) || 1, b = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1;
      api.current?.pinch(b / a, (was[0] + o[0]) / 2, (was[1] + o[1]) / 2, (p[0] - was[0]) / 2, (p[1] - was[1]) / 2);
    }
    T.at.set(e.pointerId, p); T.t = e.timeStamp;
  };
  const up = (e) => {
    const T = touch.current, p = T.at.get(e.pointerId);
    if (!p) return;
    T.at.delete(e.pointerId);
    if (T.at.size) return;
    if (!T.moved && !mini) { if (T.tap && e.timeStamp - T.tap.t < 320 && Math.hypot(p[0] - T.tap.p[0], p[1] - T.tap.p[1]) < 34) { T.tap = null; api.current?.tap2(...p); } else T.tap = { t: e.timeStamp, p }; }
    api.current?.release(e.timeStamp - T.t);
  };
  const keys = (e) => { const d = { ArrowLeft: 45, ArrowRight: -45 }[e.key]; if (d) { e.preventDefault(); api.current?.spin(-d); } };
  return html`<div ref=${root} class=${`tryon-stage is-${state}${mini ? ' mini' : ''}`} tabindex="0" role="img" aria-label=${`${mini ? 'Ton mannequin' : 'Ton mannequin, avec la tenue'}. Fais-le tourner avec les flèches.`} aria-busy=${state !== 'on'}
    onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onKeyDown=${keys}>
    <canvas key=${gen} ref=${canvasRef} aria-hidden="true"></canvas>
    ${state === 'on' ? null : html`<div class="tryon-wait"><${Spinner} />${state === 'load' ? (mini ? 'Ton mannequin arrive…' : 'Ton mannequin s’habille…') : null}</div>`}
    ${can.length && state !== 'load' ? html`<div class="tryon-open">${can.filter((k) => k === 'col' || opens(slots[k])).map((k) => { if (k === 'col') return html`<button key="col" aria-pressed=${!!open.col} aria-label=${open.col ? 'Col sorti, par-dessus le pull. Toucher pour qu’il dépasse juste.' : 'Col visible, il dépasse un peu du pull. Toucher pour le sortir.'} onClick=${() => toggle('col')}><${Icon} name=${open.col ? 'collarOut' : 'collarIn'} /><span><b>Col</b><small>${open.col ? 'sorti' : 'visible'}</small></span></button>`; const [n, o, f] = noun(slots[k]); return html`<button key=${k} aria-label=${`${n} ${open[k] ? o : f}. Toucher pour ${open[k] ? 'fermer' : 'ouvrir'}.`} onClick=${() => toggle(k)}><${Icon} name=${open[k] ? 'openFront' : 'closeFront'} /><span><b>${n}</b><small>${open[k] ? o : f}</small></span></button>`; })}</div>` : null}
    ${children}
  </div>`;
}

/* ---------------- La feuille ---------------- */

const verdict = (n) => (n >= 9 ? 'Ça tombe parfaitement' : n >= 8 ? 'Ça tombe très bien' : n >= 7 ? 'Ça tombe bien' : n >= 5.5 ? 'Ça passe, avec un détail à revoir' : 'Ça ne tombe pas bien');
const ICON = { bad: 'xmark', warn: 'info', good: 'checkCircle', info: 'info' };
const TONE = { bad: 'var(--bad)', warn: 'var(--warn)', good: 'var(--good)', info: 'var(--ink-3)' };

/** La ligne qui ouvre l'essayage, sous une tenue : la tenue est déjà essayée, voici le résultat. */
export function TryOnRow({ outfit, ctx, locked = false, onChoose }) {
  const st = useStore();
  const fit = useMemo(() => (canTry(outfit?.slots) ? tryOn(outfit.slots, st.profile) : null), [outfit, st.profile]);
  if (!fit) return null;
  const first = fit.tests.find((t) => t.real && t.tone !== 'info' && t.key !== 'weight'); // une taille seulement estimée ne s'annonce pas ici
  return html`<button class="tryon-row card tight" onClick=${() => openSheet('tryon', { outfit, ctx, locked, onChoose })}>
    <span class="tryon-ic"><${Icon} name="person" /></span>
    <span class="grow"><b>Essayée sur toi</b><small>${first?.text || 'Vois la tenue portée par ton mannequin.'}</small></span>
    <span class="tryon-fit">${fit.sure ? '' : '≈ '}${fmtNote(fit.note)}</span><${Icon} name="chevronRight" class="chev" />
  </button>`;
}

export function TryOnSheet({ id, closing, outfit, ctx, locked = false, onChoose }) {
  const st = useStore();
  const byId = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  const start = useMemo(() => Object.fromEntries([...WORN, 'dress'].map((k) => [k, outfit.slots[k]?.id || null])), []);
  const [ids, setIds] = useState(start);
  const [slot, setSlot] = useState(null);
  const [all, setAll] = useState(false);
  const [flat, setFlat] = useState(false);
  const slots = useMemo(() => Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, byId[v] || null])), [ids, byId]);
  const prefs = st.profile, body = prefs.body || {};
  const now = useMemo(() => ({ ...ctx, items: st.items, prefs, proposal: !locked }), [ctx, st.items, prefs, locked]);
  const rate = (x) => { try { return rateOutfit(now, x)?.note ?? 0; } catch (_) { return 0; } };
  const fit = useMemo(() => tryOn(slots, prefs), [slots, prefs]);
  const rating = useMemo(() => { try { return rateOutfit(now, slots); } catch (_) { return null; } }, [slots, now]);
  const others = (k) => { try { return alternativesFor(now, { slots }, k).filter((a) => !a.blocked && a.item.status !== 'laundry').map((a) => a.item); } catch (_) { return []; } };
  // ce que donnerait chaque pièce à la place, sur toi et dans la tenue
  const alts = useMemo(() => {
    if (!slot) return [];
    const list = others(slot);
    if (slots[slot] && !list.some((i) => i.id === slots[slot].id)) list.unshift(slots[slot]);
    return list.map((item) => { const next = { ...slots, [slot]: item }; return { item, note: tryOn(next, prefs).note, all: rate(next) }; }).sort((a, b) => b.all + b.note * 0.6 - a.all - a.note * 0.6);
  }, [slot, ids, now]);
  const best = useMemo(() => (locked || fit.note >= 9 ? null : bestFit(slots, Object.fromEntries(['bottom', 'shoes', 'top', 'knit', 'outer'].filter((k) => slots[k]).map((k) => [k, others(k)])), prefs, rate)), [ids, now, fit]);
  const swap = (k, item) => { setIds({ ...ids, [k]: item?.id || null }); setAll(false); };
  const changed = WORN.some((k) => ids[k] !== start[k]);
  const tests = all ? fit.tests : fit.tests.slice(0, 4), need = fit.missing, mixed = fit.tests.some((t) => t.real && t.key !== 'weight');
  const tuck = prefs.answers?.tuck === 'often' && !slots.knit && !slots.outer;
  const choose = async () => { closeSheet(id); await onChoose(describeOutfit({ ...ctx, items: st.items, prefs, noBelt: outfit.noBelt }, { ...outfit.slots, ...slots }, outfit.accessories || []), changed); };
  const stage = flat
    ? html`<div class="tryon-stage is-on"><${OutfitBoard} outfit=${{ ...outfit, slots, items: WORN.map((k) => slots[k]).filter(Boolean), accessories: [] }} /></div>`
    : html`<${Mannequin} slots=${slots} body=${body} tuck=${tuck} onFail=${() => setFlat(true)} />`;
  return html`<${Sheet} id=${id} closing=${closing} title="Sur moi" full cls="tryon"
    footer=${changed && onChoose ? html`<button class="btn primary block" onClick=${choose}><${Icon} name="check" />Prendre cette tenue</button>` : null}>
    ${stage}
    <div class="tryon-panel">
      <div class="tryon-slots">
        ${WORN.filter((k) => slots[k] || (!locked && k !== 'top')).map((k) => html`<button key=${k} class=${'tryon-slot' + (slot === k ? ' on' : '')} disabled=${locked} aria-expanded=${slot === k} onClick=${() => setSlot(slot === k ? null : k)}>
          ${slots[k] ? html`<${Thumb} item=${slots[k]} />` : html`<span class="thumb tryon-none"><${Icon} name="plus" /></span>`}<span>${SLOT[k]}</span></button>`)}
      </div>
      ${slot && !locked
        ? html`<div class="tryon-alts" role="listbox" aria-label=${`Autres : ${SLOT[slot]}`}>
            ${slots[slot] && (slot === 'outer' || slot === 'knit') ? html`<button class="tryon-alt" onClick=${() => swap(slot, null)}><span class="thumb tryon-none"><${Icon} name="xmark" /></span><small>Sans</small></button>` : null}
            ${alts.map(({ item, note }) => html`<button key=${item.id} class=${'tryon-alt' + (item.id === ids[slot] ? ' on' : '')} role="option" aria-selected=${item.id === ids[slot]} aria-label=${`${item.name}, tombé ${fmtNote(note)} sur 10`} onClick=${() => swap(slot, item)}>
              <${Thumb} item=${item} /><b>${fmtNote(note)}</b></button>`)}
            ${alts.length < 2 ? html`<p class="footnote">Rien d’autre à essayer ici pour l’instant.</p>` : null}
          </div>`
        : null}
      <div class="tryon-note">
        <${ScoreRing} score=${fit.note} />
        <div class="grow"><div class="rating-verdict">${verdict(fit.note)}</div>
          <div class="footnote">${fit.sure ? 'Tombé, d’après tes mesures' : 'Tombé estimé : il manque des mesures'}</div></div>
        ${rating ? html`<span class="tryon-all"><${NotePill} rating=${rating} small /><small>la tenue</small></span>` : null}
      </div>
      ${best
        ? html`<button class="tip info tryon-best" onClick=${() => { setSlot(best.slot); swap(best.slot, best.to); }}><${Icon} name="sparkles" /><span class="grow">Avec <b>${best.to.name}</b>${best.from ? html` au lieu de ${best.from.name}` : null}, le tombé passe à <b>${fmtNote(best.note)}</b>.</span><b class="tryon-go">Essayer</b></button>`
        : null}
      <ul class="reasons">
        ${tests.map((t) => html`<li key=${t.text}><${Icon} name=${ICON[t.tone]} style=${`color:${TONE[t.tone]}`} /><span>${t.text}${t.real || !mixed ? null : html` <small class="tryon-est">estimé</small>`}</span></li>`)}
      </ul>
      ${fit.tests.length > 4 ? html`<button class="btn ghost small" onClick=${() => setAll(!all)}>${all ? 'Voir moins' : `Voir les ${fit.tests.length} points`}</button>` : null}
      ${!body.height || need.length
        ? html`<div class="group tryon-need">
            ${!body.height ? html`<button class="cell" onClick=${() => openSheet('bigquiz')}><span class="ic" style="background:#30b0c7"><${Icon} name="person" /></span><span class="label">Règle ton mannequin<small>Ta taille et tes mensurations : il aura tes proportions</small></span><${Icon} name="chevronRight" class="chev" /></button>` : null}
            ${need.map((it) => html`<button key=${it.id} class="cell" onClick=${() => openSheet('measures', { itemId: it.id })}><${Thumb} item=${it} /><span class="label">${it.name}<small>Taille estimée : ajoute ses mesures</small></span><${Icon} name="chevronRight" class="chev" /></button>`)}
          </div>`
        : null}
      <p class="footnote tryon-foot">Ton mannequin est calculé ici, sur ton téléphone. Tes mesures n’en sortent pas.</p>
    </div>
  <//>`;
}
