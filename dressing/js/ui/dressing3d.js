// Le dressing virtuel : tes pièces en 3D, l'une à côté de l'autre, qui flottent dans un studio.
//  - à côté de la pièce, ou sur la frise du bas : tu passes de gauche à droite ;
//  - sur la pièce : elle tourne sous ton doigt dans tous les sens, le tissu suit avec un temps de retard ;
//  - à deux doigts : tu zoomes, tu l'inclines et tu la déplaces.
// La scène ne dessine que lorsqu'il se passe quelque chose. Dessin : stage-gl.js.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { ItemArt } from './kit.js';
import { Icon } from './icons.js';
import { isDark } from '../core/themes.js';
import { artSource } from './outfit-art.js';
import { clamp, lerp, smooth, outCubic, spring, flick, settle } from '../core/closet.js';
import { qMul, qNorm, qTurn, qSlerp, qBack, drag, FRONT } from '../core/volume.js';
import { openStage } from './stage-gl.js';
import { readPiece, setPiece, extent } from './piece3d.js';

export const can3D = () => !!globalThis.WebGL2RenderingContext;
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const HINT = 'dressing-3d-hint';
const STEP = 0.64; // écart entre deux pièces, en largeurs d'écran
const THUMB = 54; // pas de la frise, en points
const FLOAT = 14; // secondes pendant lesquelles la pièce flotte encore, une fois laissée tranquille
let kept = null; // la pièce affichée quand tu as quitté l'onglet

const same = (q) => { const a = Math.abs(q[3]); return 2 * Math.acos(Math.min(1, a)); }; // angle avec la position de face

export function Dressing3D({ groups, onOpen, describe, onGroup }) {
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const key = items.map((i) => `${i.id}:${i.model || artSource(i, { full: true }).id}`).join();
  const root = useRef(null), canvasRef = useRef(null), rail = useRef(null), foot = useRef(null);
  const api = useRef(null);
  const [cur, setCur] = useState(() => Math.max(0, items.findIndex((i) => i.id === kept)));
  const [turned, setTurned] = useState(false);
  const [failed, setFailed] = useState(false);
  const [gen, setGen] = useState(0); // la scène est refaite à neuf quand il le faut (voir renew)
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(HINT); } catch (_) { return false; } });
  const learnt = () => { setHint(false); try { localStorage.setItem(HINT, '1'); } catch (_) { /* stockage plein */ } };

  useEffect(() => {
    const canvas = canvasRef.current, dark = isDark(), still = calm();
    let stage = null;
    try { stage = openStage(canvas); } catch (_) { /* pas de WebGL 2 */ }
    if (!stage) { setFailed(true); return undefined; }

    // L'iPhone peut vider la carte graphique quand l'app est en arrière-plan, et le mode clair ou sombre peut
    // changer tout seul le soir : dans les deux cas, la scène est reconstruite au lieu de rester vide.
    let stale = false, alive = true;
    const renew = () => { if (alive && stale && !document.hidden) setGen((g) => g + 1); };
    const lost = (e) => { e.preventDefault(); stale = true; renew(); };
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', renew);
    const mode = new MutationObserver(() => { if (isDark() !== dark) { stale = true; renew(); } });
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

    const s = {
      list: [], W: 1, H: 1, cx: 0, cy: 0, fitW: 1, fitH: 1, dpr: 1,
      pos: 0, v: 0, to: 0, held: false, shown: -1,
      zoom: 1, zv: 0, zoomTo: 1, px: 0, py: 0, // zoom et déplacement à deux doigts
      raf: 0, last: 0, slow: 0, touched: performance.now(), float: 0, clock: 0, turned: false, first: true,
    };
    // une case par pièce : son volume, son orientation, son élan, le retard de son tissu
    const air = dark ? [0.075, 0.075, 0.085] : [0.95, 0.95, 0.955];
    const slot = (item) => ({ item, g: null, born: 0, q: FRONT, w: [0, 0], home: false, seen: null, lag: [0, 0, 0], lv: [0, 0, 0], slide: 0, sv: 0, load: 0 });

    const measure = () => {
      const r = canvas.getBoundingClientRect(), f = foot.current.getBoundingClientRect();
      if (!r.width || !r.height) return;
      s.W = r.width; s.H = r.height;
      const top = 34, low = f.top - r.top - 44; // la place libre, au-dessus du nom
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
      const near = s.list.map((p, i) => [Math.abs(i - s.pos), p]).sort((a, b) => a[0] - b[0]);
      for (const [d, p] of near) if (d > 3.6 && p.g) { p.g.free(); p.g = null; p.load = 0; p.seen = null; }
      const next = near.find(([d, p]) => d < 2.6 && !p.load)?.[1];
      if (!next) return;
      busyLoad = true; next.load = 1;
      try {
        const r = await readPiece(next.item);
        if (alive && r && s.list.includes(next)) { next.g = setPiece(stage, r); next.born = performance.now(); next.q = next.g.base; }
      } catch (_) { /* image illisible : la pièce manque, rien de grave */ }
      busyLoad = false;
      if (alive) { kick(); feed(); }
    };

    /* ---- image par image ---- */
    const draw = (now) => {
      s.raf = 0;
      if (!alive || !s.list.length) return;
      const gap = s.last ? Math.max(1, now - s.last) : 16, dt = Math.min(0.04, gap / 1000);
      s.last = now; s.clock += dt;
      // si le téléphone peine, le mouvement passe en définition plus légère
      s.slow = clamp(s.slow + (gap > 40 ? 1 : -0.25), 0, 12);
      stage.size(s.W, s.H, s.slow > 7 ? Math.min(1.5, s.dpr) : s.dpr);

      let busy = false;
      const step = s.W * STEP, was = s.pos;
      if (!s.held) {
        [s.pos, s.v] = spring(s.pos, s.v, s.to, dt, 150, 23);
        if (Math.abs(s.pos - s.to) < 0.0008 && Math.abs(s.v) < 0.004) { s.pos = s.to; s.v = 0; } else busy = true;
      } else busy = true;
      const on = clamp(Math.round(s.pos), 0, s.list.length - 1), speed = (s.pos - was) / dt;
      if (on !== s.shown) { s.shown = on; s.zoomTo = 1; s.px = s.py = 0; kept = s.list[on].item.id; setCur(on); feed(); }
      if (rail.current) rail.current.style.transform = `translate3d(${(-s.pos * THUMB).toFixed(2)}px,0,0)`;

      [s.zoom, s.zv] = spring(s.zoom, s.zv, s.zoomTo, dt, 260, 30);
      if (Math.abs(s.zoom - s.zoomTo) > 0.001 || Math.abs(s.zv) > 0.004) busy = true; else { s.zoom = s.zoomTo; s.zv = 0; }
      // laissée tranquille, elle flotte doucement, puis se pose
      const rest = (now - s.touched) / 1000, want = still || touch.mode === 'turn' || touch.mode === 'two' || rest > FLOAT ? 0 : 1;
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
        const side = clamp(d, -1.4, 1.4) * -0.82, intro = s.first && main ? (1 - outCubic((now - p.born) / 1100)) * -1.15 : 0;
        if (s.first && main && now - p.born > 1100) s.first = false;
        let q = qMul(qTurn(0, 0, 1, side + intro + Math.sin(s.clock * 0.8) * 0.05 * drift), p.q);
        q = qNorm(q);
        // le tissu traîne derrière le mouvement, puis se balance un peu en s'arrêtant
        if (p.seen && g.supple) {
          const c = p.seen, r = qMul(q, [-c[0], -c[1], -c[2], c[3]]), k = (r[3] < 0 ? -2 : 2) / dt;
          const aim = [0, 1, 2].map((n) => clamp(r[n] * k * 0.085, -0.5, 0.5));
          let go = 0;
          for (let n = 0; n < 3; n++) { [p.lag[n], p.lv[n]] = spring(p.lag[n], p.lv[n], aim[n], dt, 130, 10.5); go = Math.max(go, Math.abs(p.lag[n]), Math.abs(p.lv[n]) * 0.05); }
          [p.slide, p.sv] = spring(p.slide, p.sv, clamp(speed * step * 0.00006, -0.07, 0.07), dt, 130, 10.5);
          if (go > 0.002 || Math.abs(p.slide) > 0.0006) busy = true;
        }
        p.seen = q;
        const zoom = main ? s.zoom : 1, size = scale(g) * lerp(1, 0.72, a) * lerp(0.94, 1, come) * zoom;
        const [hx, hz] = extent(g, q), bob = Math.sin(s.clock * 1.25) * 5 * drift;
        const x = s.cx + d * step * (1 - 0.06 * a) + (main ? s.px : 0), y = s.cy + bob + (main ? s.py : 0);
        const alpha = come * clamp((1.72 - Math.abs(d)) / 0.4);
        const ground = Math.min(y + hz * size + 26 - bob * 0.6, s.H / 2);
        stage.shadow(x, ground, hx * size * 0.86, 13 + hx * size * 0.05, alpha * (dark ? 0.5 : 0.17) * (1 - bob * 0.02) * clamp(2.2 - zoom));
        stage.over();
        stage.draw(g, { x, y, px: size, q, far: 2.6 * Math.max(0.35, (g.hi[0] - g.lo[0]) / 0.75), alpha, air: [...air, 0.42 * a], lagR: qBack(q, p.lag), lagT: qBack(q, [p.slide, 0, 0]) });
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
      down(e, zone) {
        if (e.button || touch.points.size > 1) return;
        const [x, y] = where(e);
        e.currentTarget.setPointerCapture?.(e.pointerId);
        touch.points.set(e.pointerId, [x, y]);
        s.touched = performance.now();
        const p = main();
        if (touch.points.size === 2 && zone === 'stage') { touch.mode = 'two'; if (s.held) { s.held = false; s.to = s.shown; } touch.was = pair(); if (p) { p.w = [0, 0]; p.home = false; } return kick(); }
        Object.assign(touch, { x0: x, y0: y, x, y, t0: at(e), t: at(e), vx: 0, vy: 0, far: 0, from: s.shown, zone, pos0: s.pos });
        touch.mode = zone === 'stage' && onPiece(x, y) ? 'turn' : 'slide';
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
          const per = touch.zone === 'rail' ? THUMB : s.W * STEP, next = s.pos - dx / per;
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
          const per = touch.zone === 'rail' ? THUMB : s.W * STEP;
          if (touch.far > 5) { s.v = clamp((-vx * 1000) / per, -14, 14); s.to = touch.zone === 'rail' ? clamp(Math.round(s.pos + s.v * 0.12), 0, end) : settle(s.pos, s.v, touch.from, s.list.length); }
          else if (touch.zone === 'rail') s.to = clamp(Math.round(s.pos + (touch.x - railMid()) / THUMB), 0, end);
          else if (Math.abs(touch.x) > s.W * 0.2) s.to = clamp(s.shown + Math.sign(touch.x), 0, end); // toucher une voisine
        }
        s.held = false;
        kick();
      },
      go(i) { s.held = false; s.to = clamp(i, 0, s.list.length - 1); if (Math.abs(s.to - s.pos) > 6) { s.pos = s.to - Math.sign(s.to - s.pos) * 3; } s.touched = performance.now(); kick(); feed(); },
      by(n) { api_.go(Math.round(s.to) + n); },
      spin(x, y) { const p = main(); if (p) { p.home = false; p.w = [p.w[0] + x, p.w[1] + y]; s.touched = performance.now(); kick(); } },
      home() { const p = main(); if (p) { p.home = true; p.w = [0, 0]; } s.zoomTo = 1; s.px = s.py = 0; s.touched = performance.now(); kick(); },
      /** Change la liste sans perdre ce qui est déjà chargé. */
      arrange(list) {
        const old = new Map(s.list.map((p) => [`${p.item.id}:${p.item.model || ''}:${artSource(p.item, { full: true }).id}`, p])), at = s.list[s.shown]?.item.id || kept;
        const next = list.map((i) => { const k = `${i.id}:${i.model || ''}:${artSource(i, { full: true }).id}`, p = old.get(k); if (!p) return slot(i); old.delete(k); p.item = i; return p; });
        for (const p of old.values()) p.g?.free();
        const i = Math.max(0, list.findIndex((x) => x.id === at));
        Object.assign(s, { list: next, pos: i, to: i, v: 0, shown: -1, held: false });
        measure(); feed(); kick();
      },
    };
    const railMid = () => { const r = rail.current.parentNode.getBoundingClientRect(), c = canvas.getBoundingClientRect(); return r.left + r.width / 2 - c.left - s.W / 2; };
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

  useEffect(() => { if (!failed) api.current?.arrange(items); }, [key, failed, gen]);

  // le rayon affiché, pour les bulles du haut ; et l'inverse : toucher une bulle va à sa première pièce
  const group = groups.find((g) => cur >= g.start && cur < g.start + g.items.length);
  useEffect(() => { onGroup?.({ id: group?.id, go: (g) => api.current?.go(g.start) }); }, [group?.id]);

  if (failed) return html`<p class="footnote" style="margin:18px 4px">Cette vue demande un appareil plus récent. Reviens aux vignettes pour voir tes pièces.</p>`;
  const item = items[Math.min(cur, items.length - 1)];
  const zone = (name) => ({ onPointerDown: (e) => api.current?.down(e, name), onPointerMove: (e) => api.current?.move(e), onPointerUp: (e) => api.current?.up(e), onPointerCancel: (e) => api.current?.up(e) });
  const onKey = (e) => {
    const k = { ArrowLeft: () => api.current?.by(-1), ArrowRight: () => api.current?.by(1), ArrowUp: () => api.current?.spin(0, -2), ArrowDown: () => api.current?.spin(0, 2), Enter: () => onOpen(item.id), Escape: () => api.current?.home() }[e.key];
    if (k && e.target === e.currentTarget) { e.preventDefault(); k(); }
  };
  return html`<section ref=${root} class="vd">
    <canvas key=${gen} ref=${canvasRef} aria-hidden="true"></canvas>
    <div class="vd-hit" tabindex="0" role="group" aria-label="Ton dressing en 3D. Flèches gauche et droite pour changer de pièce, Entrée pour ouvrir sa fiche." onKeyDown=${onKey} ...${zone('stage')}></div>
    <button type="button" class=${'icon-btn vd-home' + (turned ? ' on' : '')} aria-label="Remettre de face" tabindex=${turned ? 0 : -1} onClick=${() => api.current?.home()}><${Icon} name="refresh" /></button>
    <div class="vd-foot" ref=${foot}>
      ${hint ? html`<p class="vd-hint">Tourne-la du doigt, un coup rapide pour la suivante.</p>` : null}
      <div class="vd-line">
        <button type="button" class="vd-name" onClick=${() => onOpen(item.id)}><b>${item.name || item.type || 'Sans nom'}</b><span>${describe(item)}</span></button>
        <button type="button" class="btn small" onClick=${() => onOpen(item.id)}>Fiche</button>
      </div>
      <div class="vd-rail" aria-hidden="true" ...${zone('rail')}><div ref=${rail}>
        ${items.map((i, n) => html`<span key=${i.id} class=${'vd-thumb' + (n === cur ? ' on' : '') + (groups.some((g) => g.start === n && n) ? ' new' : '')}><${ItemArt} item=${i} /></span>`)}
      </div></div>
    </div>
    <ul class="sr-only">${items.map((i) => html`<li key=${i.id}><button type="button" onClick=${() => onOpen(i.id)}>${i.name || i.type}</button></li>`)}</ul>
  </section>`;
}
