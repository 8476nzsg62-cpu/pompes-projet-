// Le dressing virtuel. Une niche par rayon, où tes pièces en 3D sont rangées de profil, toutes visibles d'un coup d'œil.
// Tu en touches une : elle sort de sa niche, se tourne vers toi et vient au milieu de l'écran, où que tu sois dans la page.
//  - un coup rapide : la suivante ; un glissé : elle tourne dans tous les sens, le tissu suit avec un temps de retard ;
//  - à deux doigts : tu zoomes, tu l'inclines et tu la déplaces ;
//  - à côté, ou sur la croix : elle retourne à sa place.
// La scène ne dessine que lorsqu'il se passe quelque chose. Dessin : stage-gl.js ; profils : profile3d.js.
import { html, render, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { isDark } from '../core/themes.js';
import { artSource } from './outfit-art.js';
import { clamp, lerp, smooth, inOut, outCubic, spring, flick, settle, shelve, touched, FLIGHT } from '../core/closet.js';
import { qMul, qNorm, qTurn, qSlerp, qBack, drag, FRONT } from '../core/volume.js';
import { swing } from '../core/cloth.js';
import { openStage } from './stage-gl.js';
import { readPiece, setPiece, extent } from './piece3d.js';
import { profiles, sideOf, eyeOf } from './profile3d.js';

export const can3D = () => !!globalThis.WebGL2RenderingContext;
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const HINT = 'dressing-3d-hint';
const STEP = 0.64; // écart entre deux pièces, en largeurs d'écran
const FLOAT = 14; // secondes pendant lesquelles la pièce flotte encore, une fois laissée tranquille

const same = (q) => { const a = Math.abs(q[3]); return 2 * Math.acos(Math.min(1, a)); }; // angle avec la position de face

/** Un rayon : son nom, et ses pièces rangées de profil dans une niche. */
function Rayon({ group, shots, out, onTake, onNear, spots }) {
  const box = useRef(null);
  const [W, setW] = useState(0);
  const [near, setNear] = useState(-1);
  useEffect(() => {
    const read = () => setW(box.current.clientWidth), o = new ResizeObserver(read);
    o.observe(box.current); read();
    return () => o.disconnect();
  }, []);
  const ready = W && group.items.every((i) => shots.has(i.id));
  const items = ready ? group.items.filter((i) => shots.get(i.id)) : [];
  const lay = useMemo(() => shelve(group.id, items.length ? items.map((i) => shots.get(i.id)) : [{ w: 1, h: 1 }], W || 1), [W, ready, items.map((i) => i.id).join()]);
  const find = (e) => {
    if (e.target.dataset?.n !== undefined && !e.clientX) return Number(e.target.dataset.n); // au clavier
    return touched(lay.at, e.clientX - box.current.firstElementChild.getBoundingClientRect().left);
  };
  return html`<section class="rayon">
    <h2>${group.label}<span>${group.items.length}</span></h2>
    <div class=${'niche' + (lay.W > W + 1 ? ' long' : '')} ref=${box}>
      <div class=${'niche-in' + (items.length ? ' on' : '')} style=${`width:${lay.W}px;height:${lay.H}px`}
        onPointerDown=${(e) => { if (items.length) { const n = find(e); setNear(n); onNear(items[n].id); } }}
        onPointerUp=${() => setNear(-1)} onPointerCancel=${() => setNear(-1)} onPointerLeave=${() => setNear(-1)}
        onClick=${(e) => items.length && onTake(items[find(e)].id)}>
        ${items.map((i, n) => {
          const p = lay.at[n], s = shots.get(i.id), m = s.pad * p.k;
          return html`<button type="button" key=${i.id} data-n=${n} aria-label=${i.name || i.type} class=${'rangee' + (n === near ? ' near' : '') + (out === i.id ? ' out' : '') + (i.status === 'laundry' ? ' wash' : '')}
            ref=${(el) => { if (el) spots.set(i.id, { el, s, k: p.k }); else spots.delete(i.id); }}
            style=${`left:${p.x - p.w / 2 - m}px;top:${p.y - p.h / 2 - m}px;width:${p.w + 2 * m}px;height:${p.h + 2 * m}px;z-index:${items.length - n};--n:${n}`}>
            <img src=${s.url} alt="" draggable="false" /></button>
            <i class="sol" key=${i.id + 's'} style=${`left:${p.x - p.w * 0.56}px;width:${p.w * 1.12}px`}></i>`;
        })}
      </div>
    </div>
  </section>`;
}

export function Dressing3D({ groups, onOpen, describe }) {
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const key = items.map((i) => `${i.id}:${i.model || artSource(i, { full: true }).id}`).join();
  const [shots, setShots] = useState(() => new Map());
  const [out, setOut] = useState(null);
  const host = useRef(null), viewer = useRef(null), spots = useRef(new Map()), shown = useRef(null);

  useEffect(() => {
    let on = true;
    const got = new Map();
    let wait = 0;
    const show = () => { wait = 0; if (on) setShots(new Map(got)); };
    profiles(items, (id, s) => { got.set(id, s); if (!wait) wait = setTimeout(show, 30); }, () => on);
    return () => { on = false; clearTimeout(wait); };
  }, [key]);

  // La pièce sortie vit au-dessus de la page, calée sur l'écran : elle s'affiche toujours devant toi, sans remonter
  useEffect(() => {
    host.current = document.createElement('div');
    document.body.append(host.current);
    return () => { document.documentElement.classList.remove('piece-out'); render(null, host.current); host.current.remove(); };
  }, []);
  useEffect(() => {
    /** La place d'une pièce dans sa niche, à l'écran. Si elle n'est plus visible, la page y revient (cachée par la vue). */
    const spot = (id) => {
      const p = spots.current.get(id);
      if (!p) return null;
      const r0 = p.el.getBoundingClientRect();
      if (r0.top < 80 || r0.bottom > innerHeight - 110) p.el.closest('.rayon').scrollIntoView({ block: 'center', behavior: 'instant' });
      const strip = p.el.closest('.niche'), b = strip.getBoundingClientRect(), r1 = p.el.getBoundingClientRect();
      if (r1.left < b.left || r1.right > b.right) strip.scrollLeft += r1.left + r1.width / 2 - b.left - b.width / 2;
      const r = p.el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - p.s.cx * p.k, y: r.top + r.height / 2 - p.s.cy * p.k, k: p.k };
    };
    const show = (id) => { if (!id) spots.current.get(shown.current)?.el.focus({ preventScroll: true }); shown.current = id; setOut(id); };
    render(html`<${Viewer} items=${items} groups=${groups} key_=${key} describe=${describe} onOpen=${onOpen} spot=${spot} onShow=${show} api=${viewer} />`, host.current);
  });

  return html`<div class="dress">
    ${groups.map((g) => html`<${Rayon} key=${g.id} group=${g} shots=${shots} out=${out} spots=${spots.current} onNear=${(id) => viewer.current?.near(id)} onTake=${(id) => viewer.current?.take(id)} />`)}
  </div>`;
}

/** La pièce sortie de sa niche, au milieu de l'écran. Toujours prête, invisible tant que rien n'est sorti. */
function Viewer({ items, groups, key_: key, describe, onOpen, spot, onShow, api }) {
  const root = useRef(null), canvasRef = useRef(null), foot = useRef(null);
  const live = useRef({});
  live.current = { spot, onShow };
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState(false);
  const [turned, setTurned] = useState(false);
  const [gen, setGen] = useState(0); // la scène est refaite à neuf quand il le faut (voir renew)
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(HINT); } catch (_) { return false; } });
  const learnt = () => { setHint(false); try { localStorage.setItem(HINT, '1'); } catch (_) { /* stockage plein */ } };

  useEffect(() => {
    const canvas = canvasRef.current, dark = isDark(), still = calm();
    let stage = null;
    try { stage = openStage(canvas); } catch (_) { /* pas de WebGL 2 */ }
    if (!stage) return undefined;

    // L'iPhone peut vider la carte graphique quand l'app est en arrière-plan, et le mode clair ou sombre peut
    // changer tout seul le soir : dans les deux cas, la scène est reconstruite au lieu de rester vide.
    let stale = false, alive = true;
    const renew = () => { if (alive && stale && !document.hidden) { shut(); setGen((g) => g + 1); } };
    const lost = (e) => { e.preventDefault(); stale = true; renew(); };
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', renew);
    const mode = new MutationObserver(() => { if (isDark() !== dark) { stale = true; renew(); } });
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

    const s = {
      list: [], W: 1, H: 1, cx: 0, cy: 0, fitW: 1, fitH: 1, dpr: 1,
      pos: 0, v: 0, to: 0, held: false, shown: -1,
      zoom: 1, zv: 0, zoomTo: 1, px: 0, py: 0, // zoom et déplacement à deux doigts
      raf: 0, last: 0, slow: 0, touched: performance.now(), float: 0, clock: 0, turned: false,
      mode: 'shut', f: 0, t: 0, from: null, want: null, // sortie : shut (rangée), in (elle vient), on (elle est là), out (elle rentre) ; f : 0 dans sa niche, 1 devant toi
    };
    // une case par pièce : son volume, son orientation, son élan, le retard de son tissu
    const air = dark ? [0.075, 0.075, 0.085] : [0.95, 0.95, 0.955];
    const slot = (item) => ({ item, g: null, born: 0, q: FRONT, w: [0, 0], home: false, seen: null, lag: [0, 0, 0], lv: [0, 0, 0], cap: [0, 0, 0], cv: [0, 0, 0], slide: 0, sv: 0, load: 0 });

    const measure = () => {
      const r = canvas.getBoundingClientRect(), f = foot.current.getBoundingClientRect();
      if (!r.width || !r.height || s.mode === 'shut') return;
      s.W = r.width; s.H = r.height;
      const top = 96, low = f.top - r.top - 48; // la place libre, au-dessus du nom
      s.cx = 0; s.cy = (top + low) / 2 - s.H / 2;
      s.fitW = Math.min(s.W * 0.76, 520); s.fitH = Math.max(120, low - top);
      s.dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(5.2e6 / (s.W * s.H)));
      kick();
    };
    /** Points par mètre : chaque pièce occupe bien la place, une montre un peu moins qu'un manteau. */
    const scale = (g) => {
      const [hx, hz] = extent(g, g.base), small = clamp(Math.max(hx, hz) / 0.2, 0, 1);
      return Math.min(s.fitW / (2 * hx), s.fitH / (2 * hz)) * lerp(0.62, 1, smooth(small));
    };

    /* ---- chargement : la pièce affichée d'abord, puis ses voisines ; les autres rendent la mémoire ---- */
    let busyLoad = false;
    const feed = async () => {
      if (busyLoad || !alive) return;
      if (s.mode === 'shut' && !s.want) { for (const p of s.list) if (p.g) { p.g.free(); p.g = null; p.load = 0; p.seen = null; } return; }
      const near = s.list.map((p, i) => [Math.abs(i - s.pos), p]).sort((a, b) => a[0] - b[0]);
      for (const [d, p] of near) if (d > 3.6 && p.g) { p.g.free(); p.g = null; p.load = 0; p.seen = null; }
      const next = near.find(([d, p]) => d < (s.mode === 'on' ? 2.6 : 0.5) && !p.load)?.[1]; // pendant qu'elle sort, rien d'autre ne travaille
      if (!next) return;
      busyLoad = true; next.load = 1;
      try {
        const r = await readPiece(next.item);
        if (alive && r && s.list.includes(next)) { next.g = setPiece(stage, r); next.born = performance.now(); next.q = next.g.base; if (s.want === next.item.id) begin(); }
      } catch (_) { /* image illisible : la pièce manque, rien de grave */ }
      busyLoad = false;
      if (alive) { kick(); feed(); }
    };

    /* ---- elle sort de sa niche, elle y retourne ---- */
    const seat = (p) => { const r = live.current.spot(p.item.id), c = canvas.getBoundingClientRect(); return r && { x: r.x - c.left - c.width / 2, y: r.y - c.top - c.height / 2, k: r.k, q: sideOf(p.item, p.g) }; };
    const begin = () => {
      const i = s.list.findIndex((p) => p.item.id === s.want), p = s.list[i];
      s.want = null;
      if (!p?.g || s.mode !== 'shut') return;
      Object.assign(s, { mode: 'in', f: 0, t: 0, pos: i, to: i, v: 0, shown: i, zoom: 1, zoomTo: 1, zv: 0, px: 0, py: 0, held: false, last: 0, float: 0, turned: false, slow: 0 });
      s.from = seat(p);
      Object.assign(p, { q: p.g.base, w: [0, 0], home: false, seen: null, born: -1e5 });
      setCur(i); setTurned(false); setOpen(true);
      root.current.classList.add('on');
      document.documentElement.classList.add('piece-out');
      measure();
      live.current.onShow(p.item.id);
    };
    const shut = () => {
      if (s.mode === 'shut') return;
      s.mode = 'shut'; s.f = 0;
      setOpen(false);
      root.current?.classList.remove('on', 'near');
      document.documentElement.classList.remove('piece-out');
      live.current.onShow(null);
      stage.size(1, 1, 1);
      feed();
    };

    /* ---- image par image ---- */
    const draw = (now) => {
      s.raf = 0;
      if (!alive || !s.list.length || s.mode === 'shut') return;
      const gap = s.last ? Math.max(1, now - s.last) : 16, dt = Math.min(0.04, gap / 1000);
      s.last = now; s.clock += dt;
      // si le téléphone peine, le mouvement passe en définition plus légère
      s.slow = clamp(s.slow + (gap > 40 ? 1 : -0.25), 0, 12);
      stage.size(s.W, s.H, s.slow > 7 ? Math.min(1.5, s.dpr) : s.dpr);

      let busy = false;
      if (s.mode === 'in' || s.mode === 'out') {
        s.t += dt / (still ? 0.01 : s.mode === 'in' ? FLIGHT.in : FLIGHT.out);
        s.f = s.mode === 'in' ? 1 - Math.pow(1 - clamp(s.t), 3.4) : s.f0 * (1 - inOut(s.t));
        busy = true;
        if (s.t >= 1) {
          if (s.mode === 'out') return shut();
          s.mode = 'on'; s.f = 1; s.touched = now; feed();
        }
      }
      const fly = s.f, around = smooth((fly - 0.7) / 0.3); // les voisines n'apparaissent qu'à l'arrivée
      const step = s.W * STEP, was = s.pos;
      if (!s.held) {
        [s.pos, s.v] = spring(s.pos, s.v, s.to, dt, 150, 23);
        if (Math.abs(s.pos - s.to) < 0.0008 && Math.abs(s.v) < 0.004) { s.pos = s.to; s.v = 0; } else busy = true;
      } else busy = true;
      const on = clamp(Math.round(s.pos), 0, s.list.length - 1), speed = (s.pos - was) / dt;
      if (on !== s.shown) { s.shown = on; s.zoomTo = 1; s.px = s.py = 0; setCur(on); live.current.onShow(s.list[on].item.id); feed(); }

      [s.zoom, s.zv] = spring(s.zoom, s.zv, s.zoomTo, dt, 260, 30);
      if (Math.abs(s.zoom - s.zoomTo) > 0.001 || Math.abs(s.zv) > 0.004) busy = true; else { s.zoom = s.zoomTo; s.zv = 0; }
      // laissée tranquille, elle flotte doucement, puis se pose
      const rest = (now - s.touched) / 1000, want = still || s.mode !== 'on' || touch.mode === 'turn' || touch.mode === 'two' || rest > FLOAT ? 0 : 1;
      s.float += (want - s.float) * (1 - Math.exp(-dt * (want ? 1.2 : 2)));
      if (s.float > 0.004 || want) busy = true;

      stage.begin();
      const order = s.list.map((p, i) => [i - s.pos, p, i]).filter(([d, p]) => Math.abs(d) < 1.75 && p.g).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
      for (const [d, p, i] of order) {
        const g = p.g, main = i === on, a = Math.min(1, Math.abs(d));
        const come = still ? 1 : outCubic((now - p.born) / 420);
        if (come < 1) busy = true;
        // l'élan du doigt, puis le retour de face quand on la quitte ou qu'on le demande
        if (main && touch.mode !== 'turn' && touch.mode !== 'two') {
          const w = Math.hypot(...p.w);
          if (w > 0.03) { p.q = drag(p.q, p.w[0] * dt, p.w[1] * dt); const f = Math.exp(-dt * 2.1); p.w = [p.w[0] * f, p.w[1] * f]; busy = true; } else p.w = [0, 0];
        }
        if (!main || p.home) {
          p.w = [0, 0];
          p.q = qSlerp(p.q, g.base, 1 - Math.exp(-dt * 8));
          if (same(qMul(p.q, [-g.base[0], -g.base[1], -g.base[2], g.base[3]])) < 0.004) { p.q = g.base; p.home = false; } else busy = true;
        }
        const drift = main ? s.float * (1 - a) : 0;
        const side = clamp(d, -1.4, 1.4) * -0.82;
        let q = qMul(qTurn(0, 0, 1, side + Math.sin(s.clock * 0.8) * 0.05 * drift), p.q);
        q = main && fly < 1 && s.from ? qSlerp(s.from.q, q, fly) : qNorm(q);
        // le tissu traîne derrière le mouvement, puis se balance un peu en s'arrêtant
        if (p.seen && g.supple) {
          const c = p.seen, r = qMul(q, [-c[0], -c[1], -c[2], c[3]]), k = (r[3] < 0 ? -2 : 2) / dt;
          const aim = [0, 1, 2].map((n) => clamp(r[n] * k * 0.085, -0.5, 0.5));
          let go = 0;
          for (let n = 0; n < 3; n++) { [p.lag[n], p.lv[n]] = spring(p.lag[n], p.lv[n], aim[n], dt, 130, 10.5); go = Math.max(go, Math.abs(p.lag[n]), Math.abs(p.lv[n]) * 0.05); }
          // la capuche est plus légère : elle part plus loin et met plus de temps à se poser
          if (g.hood) for (let n = 0; n < 3; n++) { [p.cap[n], p.cv[n]] = spring(p.cap[n], p.cv[n], aim[n] * 1.4, dt, 62, 5.8); go = Math.max(go, Math.abs(p.cap[n]), Math.abs(p.cv[n]) * 0.05); }
          [p.slide, p.sv] = spring(p.slide, p.sv, clamp(speed * step * 0.00006, -0.07, 0.07), dt, 130, 10.5);
          // manches, jambes et capuche pendent pour de vrai : elles se balancent, puis se posent
          if (g.limbs && !still) go = Math.max(go, swing(g.limbs, q, [0, 1, 2].map((n) => clamp(r[n] * k, -9, 9)), dt, drift, s.clock) * 0.12);
          if (go > 0.002 || Math.abs(p.slide) > 0.0006) busy = true;
        }
        p.seen = q;
        const zoom = main ? s.zoom : 1; let size = scale(g) * lerp(1, 0.72, a) * lerp(0.94, 1, come) * zoom;
        const [hx, hz] = extent(g, q), bob = Math.sin(s.clock * 1.25) * 5 * drift;
        let x = s.cx + d * step * (1 - 0.06 * a) + (main ? s.px : 0), y = s.cy + bob + (main ? s.py : 0);
        if (main && fly < 1 && s.from) { x = lerp(s.from.x, x, fly); y = lerp(s.from.y, y, fly); size = s.from.k * Math.pow(size / s.from.k, fly); }
        const alpha = come * clamp((1.72 - Math.abs(d)) / 0.4) * (main ? (s.mode === 'out' ? clamp(fly / 0.05) : 1) : around);
        const ground = Math.min(y + hz * size + 26 - bob * 0.6, s.H / 2);
        stage.shadow(x, ground, hx * size * 0.86, 13 + hx * size * 0.05, alpha * around * (dark ? 0.5 : 0.17) * (1 - bob * 0.02) * clamp(2.2 - zoom));
        stage.over();
        stage.draw(g, { x, y, px: size, q, far: eyeOf(g), alpha, air: [...air, 0.42 * a], lagR: qBack(q, p.lag), hoodR: qBack(q, p.cap), lagT: qBack(q, [p.slide, 0, 0]), bend: still ? null : g.limbs?.out, drape: g.limbs?.drape });
        if (main) {
          const off = same(qMul(p.q, [-g.base[0], -g.base[1], -g.base[2], g.base[3]])) > 0.16 || s.zoomTo > 1.04;
          if (off !== s.turned) { s.turned = off; setTurned(off); }
          const near = s.zoomTo > 1.12;
          if (near !== s.near) { s.near = near; root.current.classList.toggle('near', near); }
        }
      }
      if (busy) kick(); else s.last = 0;
    };
    const kick = () => { if (!s.raf && alive) s.raf = requestAnimationFrame(draw); };

    /* ---- le doigt ---- */
    const touch = { mode: null, points: new Map(), id: null };
    const main = () => s.list[s.shown];
    // l'heure du toucher lui-même : un écran qui rame ne transforme pas un coup bref en geste lent
    const at = (e) => { const n = performance.now(), t = e.timeStamp; return t > 0 && Math.abs(n - t) < 4000 ? t : n; };
    const where = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left - s.W / 2, e.clientY - r.top - s.H / 2]; };
    const onPiece = (x, y) => {
      const p = main();
      if (!p?.g || Math.abs(s.pos - s.shown) > 0.3) return false;
      // de profil, elle garde la largeur qu'elle a de face : on peut continuer à la tourner
      const k = scale(p.g) * s.zoom, [hx, hz] = extent(p.g, p.q);
      return Math.abs(x - s.cx - s.px) < Math.max(56, Math.max(hx, extent(p.g, p.g.base)[0]) * k + 14) && Math.abs(y - s.cy - s.py) < Math.max(56, hz * k + 22);
    };
    const pair = () => { const [a, b] = [...touch.points.values()]; return { d: Math.hypot(b[0] - a[0], b[1] - a[1]), t: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const hold = () => { s.held = true; s.v = 0; };
    const api_ = {
      down(e) {
        if (e.button || touch.points.size > 1 || s.mode === 'out' || s.f < 0.9) return;
        const [x, y] = where(e);
        e.currentTarget.setPointerCapture?.(e.pointerId);
        touch.points.set(e.pointerId, [x, y]);
        s.touched = performance.now();
        const p = main();
        if (touch.points.size === 2) { touch.mode = 'two'; if (s.held) { s.held = false; s.to = s.shown; } touch.was = pair(); if (p) { p.w = [0, 0]; p.home = false; } return kick(); }
        Object.assign(touch, { x0: x, y0: y, x, y, t0: at(e), t: at(e), vx: 0, vy: 0, far: 0, from: s.shown });
        touch.mode = onPiece(x, y) ? 'turn' : 'slide';
        if (touch.mode === 'turn') { p.w = [0, 0]; p.home = false; }
        kick();
      },
      move(e) {
        if (!touch.points.has(e.pointerId)) return;
        const [x, y] = where(e), now = at(e), p = main();
        touch.points.set(e.pointerId, [x, y]);
        s.touched = performance.now();
        if (touch.mode === 'two') {
          if (touch.points.size < 2 || !p) return;
          const n = pair(), b = touch.was;
          let turn = n.t - b.t;
          if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
          p.q = qNorm(qMul(qTurn(0, 1, 0, turn), p.q));
          s.zoomTo = s.zoom = clamp((s.zoom * n.d) / Math.max(20, b.d), 0.7, 3.4); s.zv = 0;
          s.px += n.x - b.x; s.py += n.y - b.y;
          touch.was = n;
          if (hint) learnt();
          return kick();
        }
        const dx = x - touch.x, dy = y - touch.y, dt = Math.max(1, now - touch.t);
        touch.far = Math.max(touch.far, Math.hypot(x - touch.x0, y - touch.y0));
        const f = 1 - Math.exp(-dt / 40);
        touch.vx += (dx / dt - touch.vx) * f; touch.vy += (dy / dt - touch.vy) * f;
        Object.assign(touch, { x, y, t: now });
        if (touch.mode === 'turn' && p) {
          const r = 1 / clamp((p.g ? scale(p.g) * extent(p.g, p.g.base)[0] : 150) * 0.68 * Math.sqrt(s.zoom), 80, 160); // un grand glissé : elle montre son dos
          p.q = drag(p.q, dx * r, dy * r); touch.r = r;
        } else if (touch.mode === 'slide' && touch.far > 5) {
          hold();
          const per = s.W * STEP, next = s.pos - dx / per;
          s.pos = next < 0 || next > s.list.length - 1 ? s.pos - (dx / per) * 0.35 : next; // au bout, ça résiste
        }
        kick();
      },
      up(e) {
        if (!touch.points.delete(e.pointerId)) return;
        const now = at(e), p = main(), was = touch.mode;
        s.touched = performance.now();
        if (was === 'two') {
          if (touch.points.size) return; // le deuxième doigt est encore posé
          if (s.zoom < 1.06) { s.zoomTo = 1; s.px = s.py = 0; }
          touch.mode = null;
          return kick();
        }
        touch.mode = null;
        const idle = now - touch.t > 70, vx = idle ? 0 : touch.vx, vy = idle ? 0 : touch.vy, end = s.list.length - 1;
        if (was === 'turn' && p) {
          const go = s.zoom > 1.1 ? 0 : flick({ dx: touch.x - touch.x0, dy: touch.y - touch.y0, ms: now - touch.t0 });
          if (go && touch.from + go >= 0 && touch.from + go <= end) { s.to = touch.from + go; s.v = -vx * 1000 / (s.W * STEP); } else {
            p.w = [clamp(vx * 1000 * touch.r || 0, -9, 9), clamp(vy * 1000 * touch.r || 0, -9, 9)];
            if (touch.far > 30 && hint) learnt();
          }
          // deux petits touchers : elle revient de face
          if (touch.far < 8) { if (now - (touch.tap || 0) < 320) { api_.home(); touch.tap = 0; } else touch.tap = now; }
        } else if (was === 'slide') {
          if (touch.far > 5) { s.v = clamp((-vx * 1000) / (s.W * STEP), -14, 14); s.to = settle(s.pos, s.v, touch.from, s.list.length); }
          else if (Math.abs(touch.x) > s.W * 0.36 && Math.abs(touch.y - s.cy) < s.H * 0.26 && s.list[s.shown + Math.sign(touch.x)]) s.to = s.shown + Math.sign(touch.x); // toucher une voisine
          else { s.held = false; return api_.back(); } // toucher à côté : elle retourne à sa place
        }
        s.held = false;
        kick();
      },
      /** Le doigt se pose sur une pièce : elle se prépare déjà. */
      near(id) { if (s.mode === 'shut') { const i = s.list.findIndex((p) => p.item.id === id); if (i >= 0) { s.pos = s.to = i; s.want = 'near'; feed(); } } },
      /** Sort une pièce de sa niche. */
      take(id) {
        const i = s.list.findIndex((p) => p.item.id === id);
        if (i < 0 || s.mode !== 'shut') return;
        s.want = id; s.pos = s.to = i;
        if (s.list[i].g) begin(); else feed();
      },
      /** La remet à sa place. */
      back() {
        if (s.mode !== 'on' && s.mode !== 'in') return;
        const p = main(), to = p?.g && seat(p);
        if (!to) return shut();
        s.from = to; s.f0 = s.f; s.t = 0; s.mode = 'out'; s.held = false; p.w = [0, 0]; p.home = false;
        root.current.classList.remove('on', 'near'); setOpen(false);
        kick();
      },
      go(i) { s.held = false; s.to = clamp(i, 0, s.list.length - 1); if (Math.abs(s.to - s.pos) > 6) { s.pos = s.to - Math.sign(s.to - s.pos) * 3; } s.touched = performance.now(); kick(); feed(); },
      by(n) { api_.go(Math.round(s.to) + n); },
      spin(x, y) { const p = main(); if (p) { p.home = false; p.w = [p.w[0] + x, p.w[1] + y]; s.touched = performance.now(); kick(); } },
      home() { const p = main(); if (p) { p.home = true; p.w = [0, 0]; } s.zoomTo = 1; s.px = s.py = 0; s.touched = performance.now(); kick(); },
      /** Change la liste sans perdre ce qui est déjà chargé. */
      arrange(list) {
        const old = new Map(s.list.map((p) => [`${p.item.id}:${p.item.model || ''}:${artSource(p.item, { full: true }).id}`, p])), at = s.list[s.shown]?.item.id;
        const next = list.map((i) => { const k = `${i.id}:${i.model || ''}:${artSource(i, { full: true }).id}`, p = old.get(k); if (!p) return slot(i); old.delete(k); p.item = i; return p; });
        for (const p of old.values()) p.g?.free();
        const i = Math.max(0, list.findIndex((x) => x.id === at));
        if (list[i]?.id !== at) shut(); // la pièce sortie n'est plus dans le dressing
        Object.assign(s, { list: next, pos: i, to: i, v: 0, shown: -1, held: false });
        measure(); feed(); kick();
      },
    };
    api.current = api_;
    const sized = new ResizeObserver(measure);
    sized.observe(root.current);
    return () => {
      alive = false;
      sized.disconnect(); mode.disconnect();
      document.removeEventListener('visibilitychange', renew);
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(s.raf);
      api.current = null;
      stage.end();
    };
  }, [gen]);

  useEffect(() => { api.current?.arrange(items); }, [key, gen]);

  const item = items[Math.min(cur, items.length - 1)], group = groups.find((g) => cur >= g.start && cur < g.start + g.items.length);
  const hit = { onPointerDown: (e) => api.current?.down(e), onPointerMove: (e) => api.current?.move(e), onPointerUp: (e) => api.current?.up(e), onPointerCancel: (e) => api.current?.up(e) };
  const onKey = (e) => {
    const k = { ArrowLeft: () => api.current?.by(-1), ArrowRight: () => api.current?.by(1), ArrowUp: () => api.current?.spin(0, -2), ArrowDown: () => api.current?.spin(0, 2), Enter: () => onOpen(item.id), Escape: () => api.current?.back() }[e.key];
    if (k && (e.key === 'Escape' || e.target === e.currentTarget)) { e.preventDefault(); k(); }
  };
  const zone = useRef(null);
  useEffect(() => { if (open) zone.current?.focus({ preventScroll: true }); }, [open]);
  if (!item) return null;
  return html`<section ref=${root} class="vd" inert=${!open} aria-hidden=${!open} onKeyDown=${(e) => e.key === 'Escape' && !document.querySelector('.sheet') && onKey(e)}>
    <canvas key=${gen} ref=${canvasRef} aria-hidden="true"></canvas>
    <div class="vd-hit" ref=${zone} tabindex="0" role="group" aria-label=${`${item.name || item.type}, en 3D. Flèches gauche et droite pour changer de pièce, Entrée pour ouvrir sa fiche, Échap pour la ranger.`} onKeyDown=${onKey} ...${hit}></div>
    <div class="vd-top">
      <p>${group?.label}<span>${group ? cur - group.start + 1 : 1} sur ${group?.items.length}</span></p>
      <button type="button" class=${'icon-btn vd-home' + (turned ? ' on' : '')} aria-label="Remettre de face" tabindex=${turned ? 0 : -1} onClick=${() => api.current?.home()}><${Icon} name="refresh" /></button>
      <button type="button" class="icon-btn" aria-label="Ranger la pièce" onClick=${() => api.current?.back()}><${Icon} name="xmark" /></button>
    </div>
    <div class="vd-foot" ref=${foot}>
      ${hint ? html`<p class="vd-hint">Tourne-la du doigt, un coup rapide pour la suivante.</p>` : null}
      <div class="vd-line">
        <button type="button" class="vd-name" onClick=${() => onOpen(item.id)}><b>${item.name || item.type || 'Sans nom'}</b><span>${describe(item)}</span></button>
        <button type="button" class="btn small" onClick=${() => onOpen(item.id)}>Fiche</button>
      </div>
    </div>
  </section>`;
}
