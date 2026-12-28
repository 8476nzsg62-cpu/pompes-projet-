// La vue « Portant » de l'onglet Dressing : le même dressing que l'animation du matin, mais que tu touches.
// Glisse le doigt sur les cintres : ils s'entrouvrent un à un, avec le nom de la pièce. Lâche ou touche :
// la pièce sort, se tourne vers toi et s'affiche en grand, avec sa fiche à portée de doigt.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { artSource } from './outfit-art.js';
import { Icon } from './icons.js';
import { isDark } from '../core/themes.js';
import { EYE, sortCloset, layoutRack, pieceAt, outCubic, smooth, clamp, swing } from '../core/closet.js';
import { PieceFilm } from './closet-film.js';
import { createScene, closetPieces, drawInside, drawFront, drawPiece, drawFlying, flightPose, restPose } from './closet-gl.js';

export const canRack = () => !!globalThis.WebGL2RenderingContext;
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FLY = 0.95; // secondes pour sortir une pièce

export function ClosetView({ items, onOpen, describe }) {
  const box = useRef(null);
  const canvasRef = useRef(null);
  const api = useRef(null);
  const [lay, setLay] = useState(null);
  const [tip, setTip] = useState(null); // pièce sous le doigt : { name, x, y }
  const [focus, setFocus] = useState(null); // pièce sortie : son identifiant
  const [failed, setFailed] = useState(false);
  const [gen, setGen] = useState(0); // la scène est refaite à neuf quand il le faut (voir renew)
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const key = items.map((i) => `${i.id}:${artSource(i, { full: true }).id}:${i.shotH || ''}`).join();

  // Une scène par passage sur l'écran ; elle ne dessine que lorsqu'il se passe quelque chose
  useEffect(() => {
    const canvas = canvasRef.current, dark = isDark();
    let scene = null;
    try { scene = createScene(canvas, dark); } catch (_) { /* pas de WebGL 2 */ }
    if (!scene) { setFailed(true); return undefined; }
    const speed = calm() ? 8 : 1;
    // L'iPhone peut vider la carte graphique quand l'app est en arrière-plan, et le mode clair ou sombre peut
    // changer tout seul le soir : dans les deux cas, le dressing est reconstruit au lieu de rester vide.
    let stale = false;
    const renew = () => { if (!st.alive || !stale || document.hidden) return; setFocus(null); setTip(null); setGen((g) => g + 1); };
    const onLost = (e) => { e.preventDefault(); stale = true; renew(); };
    canvas.addEventListener('webglcontextlost', onLost);
    document.addEventListener('visibilitychange', renew);
    const mode = new MutationObserver(() => { if (isDark() !== dark) { stale = true; renew(); } });
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    const st = { lay: null, W: 1, H: 1, pieces: new Map(), store: new Map(), hover: null, out: null, raf: 0, last: 0, alive: true, run: 0, dpr: 1, slow: 0, lite: false };
    const size = (k) => { const w = Math.round(st.W * k), h = Math.round(st.H * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } };

    const near = (s) => { const a = s.w / 2; return s.x + ((s.x - st.W / 2) * a * Math.sin(s.rest)) / EYE + a * Math.cos(s.rest); };
    const draw = (now) => {
      st.raf = 0;
      if (!st.alive || !st.lay) return;
      const gap = st.last ? Math.max(0, now - st.last) : 16;
      const dt = Math.min(0.05, gap / 1000) * speed;
      // si le téléphone peine, le mouvement passe en définition plus légère ; à l'arrêt, tout redevient net
      st.slow = clamp(st.slow + (gap > 40 ? 1 : -1), 0, 12);
      size(st.slow > 7 || (st.lite && st.last) ? Math.min(1.5, st.dpr) : st.dpr);
      st.lite = canvas.width < Math.round(st.W * st.dpr);
      st.last = now;
      let busy = false;
      const ease = (v, to, rate) => { const n = v + (to - v) * (1 - Math.exp(-rate * dt)); if (Math.abs(to - n) < 0.002) return to; busy = true; return n; };
      const { lay: l, W, H } = st;
      const list = [...st.pieces.values()].filter((p) => p.g).sort((a, b) => a.slot.row - b.slot.row || b.slot.x - a.slot.x);

      // la pièce sortie avance (ou rentre), le reste s'efface un peu
      let out = st.out;
      if (out) {
        const to = out.back ? 0 : 1;
        out.q = clamp(out.q + ((to - out.q > 0 ? 1 : -1) * dt) / FLY);
        if (out.q !== to) busy = true;
        else if (out.back) out = st.out = null;
      }
      const taken = out ? smooth(out.q / 0.4) : 0;

      // l'œil est à la hauteur de ce que tu regardes : en faisant défiler, la perspective suit
      scene.begin(W, H, [0, 0, EYE, 0], [W / 2, eyeY()]);
      const poses = new Map();
      for (const p of list) {
        const s = p.slot;
        p.in = Math.min(1, p.in + dt / 0.6);
        if (p.in < 1) busy = true;
        const a = outCubic(p.in);
        p.open = ease(p.open, st.hover === s.id ? 1 : 0, 13);
        // les voisines s'écartent sous le doigt, et quand une pièce sort
        let push = 0;
        const center = st.hover ? st.pieces.get(st.hover) : out ? st.pieces.get(out.id) : null;
        if (center && !s.stand && center.slot.row === s.row && center.slot.group === s.group && center !== p) {
          const far = s.x - center.slot.x;
          push = Math.sign(far) * (st.hover ? 13 : 9 * taken) * Math.exp(-Math.abs(far) / 46);
        }
        const was = p.dx;
        p.dx = ease(p.dx, push, 12);
        p.sway = ease(p.sway, clamp((was - p.dx) * 0.05, -0.09, 0.09), 9);
        poses.set(s.id, { ...restPose(p, { dx: p.dx + (p.slot.stand ? 0 : (1 - a) * 8), sway: p.sway + (1 - a) * -0.03, open: p.open * 0.8 }), alpha: a });
      }
      const flying = out && st.pieces.get(out.id);
      const flight = flying ? flightPose(flying.m, poses.get(out.id), out.to, out.q, { stand: flying.slot.stand, time: FLY, width: W }) : null;
      const there = list.filter((p) => p !== flying || flight.racked).map((p) => [p, p === flying ? { ...flight.pose, alpha: poses.get(out.id).alpha } : poses.get(p.slot.id)]);
      drawInside(scene, l, there);
      for (const [p, r] of there) drawPiece(scene, p, r, { hanger: p === flying ? 1 - smooth(out.q / 0.26) : r.alpha, shadow: r.alpha });
      drawFront(scene, l);
      // la pièce sortie est en pleine lumière, le dressing passe en pénombre derrière
      const f = l.frame;
      if (taken) scene.rect([f.x0, f.y0, l.depth + 2], [f.x1 - f.x0, 0, 0], [0, f.y1 - f.y0, 0], { top: dark ? [0.03, 0.025, 0.02, 1] : [0.13, 0.1, 0.07, 1], alpha: taken * (dark ? 0.66 : 0.5) });
      if (out && dark) {
        // la nuit, un halo doux derrière la pièce sortie : même un manteau noir se détache
        const { x, y, w, h } = out.to;
        scene.rect([x - w * 0.25, y - h * 0.2, 0], [w * 1.5, 0, 0], [0, h * 1.4, 0], { top: [0.78, 0.8, 0.88, 0.42], soft: 0.5, alpha: smooth((out.q - 0.3) / 0.6) });
      }
      if (flying && !flight.racked) drawFlying(scene, flying.g, flight);
      if (busy) return kick();
      st.last = 0;
      if (st.lite) { st.slow = 0; st.lite = false; return kick(); }
      // tout est posé : la barre du bas peut refaire son reflet (voir lens.js)
      if (st.moved) { st.moved = false; canvas.classList.toggle('still'); }
    };
    const kick = () => { st.moved = true; if (!st.raf && st.alive) st.raf = requestAnimationFrame(draw); };

    canvas.paint = (to) => {
      if (!st.lay || !to) return;
      cancelAnimationFrame(st.raf);
      draw(performance.now());
      to.width = st.W; to.height = st.H;
      to.getContext('2d').drawImage(canvas, 0, 0, st.W, st.H);
    };

    const eyeY = () => { const { y0, y1 } = visible(); return clamp((y0 + y1) / 2, 0, st.H); };
    const onScroll = () => { if (st.lay) kick(); };
    addEventListener('scroll', onScroll, { passive: true });

    /** Partie visible du dressing : entre le haut de l'écran et la barre d'onglets. */
    const visible = () => {
      const r = canvas.getBoundingClientRect();
      return { y0: Math.max(0, 70 - r.top), y1: Math.min(st.H, innerHeight - 236 - r.top) };
    };

    api.current = {
      /** Range ces pièces : place, tailles, photos (celles déjà chargées sont gardées). */
      async arrange(list) {
        const run = ++st.run;
        const groups = sortCloset(list, [], { all: true });
        const shop = await closetPieces(groups.flatMap((g) => g.items));
        if (!st.alive || run !== st.run) return;
        const W = box.current.clientWidth;
        const l = layoutRack(groups, shop.size, { width: W });
        const H = Math.max(120, l.height);
        const dpr = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(11e6 / (W * H)));
        Object.assign(st, { dpr, lay: l, W, H, hover: null, out: null, pieces: new Map() });
        for (const s of l.slots) {
          const i = shop.byId.get(s.id), id = `${s.id}:${artSource(i, { full: true }).id}`, had = st.store.get(id);
          st.pieces.set(s.id, { slot: s, m: shop.measure(i), g: had || null, in: had ? 0.35 : 0, open: 0, dx: 0, sway: 0, key: id, deep: l.depth });
        }
        setLay({ ...l, W, H });
        setFocus(null); setTip(null);
        kick();
        for (const s of l.slots) {
          const p = st.pieces.get(s.id);
          if (p.g) continue;
          shop.load(scene, s.id, s.stand ? 560 : 900).then((g) => {
            if (!g) return;
            if (!st.alive) return;
            st.store.set(p.key, g);
            p.g = g;
            kick();
          }).catch(() => { /* image illisible : la pièce manque sur le portant */ });
        }
      },
      at: (x, y) => { const s = st.lay && pieceAt(st.lay.slots, x, y, near); return s && st.pieces.get(s.id)?.g ? s : null; },
      hover(id) { if (st.hover === id) return; st.hover = id; kick(); },
      /** Sort une pièce et la montre en grand, au milieu de ce que tu vois. */
      take(id) {
        const p = st.pieces.get(id);
        if (!p?.g) return;
        const { y0, y1 } = visible();
        const bw = p.m.box[2] - p.m.box[0], bh = p.m.box[3] - p.m.box[1];
        const k = Math.min((Math.min(st.W, 520) * 0.8) / (bw * p.m.imgW), (Math.max(220, y1 - y0) * 0.92) / (bh * p.m.imgH));
        const w = p.m.imgW * k, h = p.m.imgH * k;
        const cx = st.W / 2, cy = clamp((y0 + y1) / 2, (bh * h) / 2 + 20, st.H - (bh * h) / 2 - 6);
        st.hover = null;
        st.out = { id, q: 0, back: false, to: { x: cx - ((p.m.box[0] + p.m.box[2]) / 2) * w, y: cy - ((p.m.box[1] + p.m.box[3]) / 2) * h, w, h } };
        kick();
      },
      back() { if (st.out) { st.out.back = true; kick(); } },
      isOut: () => !!st.out && !st.out.back,
      /** Le doigt est-il sur la pièce sortie ? */
      onOut(x, y) { const o = st.out?.to; const p = st.out && st.pieces.get(st.out.id); return !!p && x > o.x + p.m.box[0] * o.w && x < o.x + p.m.box[2] * o.w && y > o.y + p.m.box[1] * o.h && y < o.y + p.m.box[3] * o.h; },
    };
    return () => { st.alive = false; mode.disconnect(); document.removeEventListener('visibilitychange', renew); removeEventListener('scroll', onScroll); cancelAnimationFrame(st.raf); api.current = null; scene.end(); };
  }, [gen]);

  useEffect(() => {
    if (failed) return undefined;
    api.current?.arrange(items);
    let w = box.current?.clientWidth;
    const onSize = () => { if (box.current && box.current.clientWidth !== w) { w = box.current.clientWidth; api.current?.arrange(items); } };
    addEventListener('resize', onSize);
    return () => removeEventListener('resize', onSize);
  }, [key, failed, gen]);

  const take = (id) => { if (!byId.get(id)?.film) api.current?.take(id); setFocus(id); setTip(null); }; // avec un film, la pièce sort en 3D
  const back = () => { api.current?.back(); setFocus(null); };

  /* Le doigt : glisser en travers feuillette les cintres, monter ou descendre fait défiler la page. */
  const touch = useRef(null);
  const local = (e) => { const r = canvasRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const peek = (x, y) => {
    const s = api.current?.at(x, y);
    if (!s) return;
    if (touch.current) touch.current.id = s.id;
    api.current.hover(s.id);
    setTip({ id: s.id, name: byId.get(s.id)?.name || byId.get(s.id)?.type || '', x: s.x, y: s.stand ? s.y - s.h - 14 : s.y - 12 });
  };
  const onDown = (e) => {
    if (e.button) return;
    const [x, y] = local(e);
    touch.current = { x, y, slide: false, id: null };
  };
  const onMove = (e) => {
    const t = touch.current;
    const [x, y] = local(e);
    if (!t) { if (e.pointerType === 'mouse' && !focus) { const s = api.current?.at(x, y); if (s) peek(x, y); else { api.current?.hover(null); setTip(null); } } return; }
    if (focus) return;
    if (!t.slide && Math.abs(x - t.x) > 7 && Math.abs(x - t.x) > Math.abs(y - t.y)) { t.slide = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
    if (t.slide) peek(x, t.y);
  };
  const onUp = (e) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const [x, y] = local(e);
    api.current?.hover(null);
    if (focus) { if (api.current?.onOut(x, y)) onOpen(focus); else back(); return; }
    const id = t.slide ? t.id : Math.hypot(x - t.x, y - t.y) < 10 ? api.current?.at(x, y)?.id : null;
    if (id) take(id);
    else setTip(null);
  };
  const onCancel = () => { touch.current = null; api.current?.hover(null); setTip(null); };

  if (failed) return html`<p class="footnote" style="margin:18px 4px">Cette vue demande un appareil plus récent. Reviens à la grille pour voir tes pièces.</p>`;
  const cur = focus && byId.get(focus);
  return html`<div ref=${box} class=${'rack' + (focus ? ' has-focus' : '')} style=${lay ? `height:${lay.H}px` : ''}>
    <canvas key=${gen} ref=${canvasRef} aria-hidden="true"></canvas>
    <div class="rack-hit" role="img" aria-label=${`Ton dressing sur portant, ${items.length} pièce${items.length > 1 ? 's' : ''}`} onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onCancel} onPointerLeave=${(e) => { if (e.pointerType === 'mouse' && !touch.current) onCancel(); }}></div>
    ${tip && !focus ? html`<span class="rack-tip" style=${`left:${clamp(tip.x, 120, lay.W - 120)}px;top:${Math.max(4, tip.y)}px`}>${tip.name}</span>` : null}
    <ul class="sr-only">${items.map((i) => html`<li key=${i.id}><button type="button" onClick=${() => onOpen(i.id)}>${i.name || i.type}</button></li>`)}</ul>
    ${cur?.film ? html`<${PieceFilm} item=${cur} onOpen=${() => onOpen(cur.id)} onClose=${back} />` : null}
    ${cur ? html`<div class="rack-card" key=${cur.id}>
      <button type="button" class="grow" onClick=${() => onOpen(cur.id)}><b>${cur.name || cur.type || 'Sans nom'}</b><span>${describe(cur)}</span></button>
      <button type="button" class="btn primary small" aria-label="Voir la fiche" onClick=${() => onOpen(cur.id)}>Fiche</button>
      <button type="button" class="icon-btn" aria-label="Ranger" onClick=${back}><${Icon} name="xmark" /></button>
    </div>` : null}
  </div>`;
}
