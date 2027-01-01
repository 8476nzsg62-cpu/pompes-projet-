// Le dressing, une vraie pièce : un module par rayon, tu glisses de l'un à l'autre, les vêtements flottent sous la lumière.
// Tu en touches un : il sort de son meuble (voir Viewer dans dressing3d.js) et la pièce devient floue derrière lui.
// Le jour ou le soir selon le thème. Rien ne se redessine quand rien ne bouge. Placement : core/room.js ; dessin : room-gl.js.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { isDark } from '../core/themes.js';
import { clamp, lerp, smooth, outCubic, spring } from '../core/closet.js';
import { ROOM, KINDS, furnish, arrange, frame, project, rest } from '../core/room.js';
import { openRoom } from './room-gl.js';

const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const DAY = [1, 0.985, 0.965], NIGHT = [0.98, 0.925, 0.85]; // la couleur que prend un vêtement, le jour et le soir

export function Room({ groups, shots, out, onTake, onNear, onFail, api }) {
  const root = useRef(null), canvasRef = useRef(null), dock = useRef(null), ctl = useRef(null), live = useRef({});
  live.current = { onTake, onNear, onFail };
  const [cur, setCur] = useState(0);
  const [size, setSize] = useState([0, 0]);
  const [gen, setGen] = useState(0);
  const bays = useMemo(() => furnish(groups), [groups]);
  // un module se remplit quand toutes ses pièces sont prêtes : elles ne changent plus de place ensuite
  const lays = useMemo(() => bays.map((b) => {
    if (!b.items.every((i) => shots.has(i.id))) return null;
    const list = b.items.filter((i) => shots.get(i.id)), at = arrange(b.kind, list.map((i) => shots.get(i.id)));
    return list.map((item, n) => ({ item, shot: shots.get(item.id), ...at[n] }));
  }), [bays, shots]);

  useEffect(() => {
    const canvas = canvasRef.current, still = calm();
    let gl = null, alive = true, raf = 0;
    const kick = () => { if (!raf && alive) raf = requestAnimationFrame(draw); };
    try { gl = openRoom(canvas, kick); } catch (_) { /* pas de WebGL 2 */ }
    if (!gl) { live.current.onFail?.(); return undefined; } // pas de carte graphique : le dressing repasse en vignettes
    // l'iPhone peut vider la carte graphique quand l'app est en arrière-plan : la pièce est alors refaite à neuf
    let stale = false;
    const renew = () => { if (alive && stale && !document.hidden) setGen((g) => g + 1); };
    const lost = (e) => { e.preventDefault(); stale = true; renew(); };
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', renew);
    // clair ↔ sombre : la lumière du jour baisse, les bandeaux prennent le relais
    const mode = new MutationObserver(kick);
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

    const s = {
      W: 0, H: 0, dpr: 1, top: 0, low: 0, pos: ctl.current?.pos || 0, v: 0, to: ctl.current?.pos || 0, held: false, cur: ctl.current?.pos || 0,
      dark: isDark() ? 1 : 0, focus: 0, fv: 0, blur: 0, sway: 0, sv: 0, near: null, lift: new Map(), start: 0, last: 0, slow: 0, lays: [], bays: [], tex: new Map(), out: null,
    };
    const measure = () => {
      const r = root.current.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const head = root.current.parentElement.querySelector('.head')?.getBoundingClientRect(), d = dock.current.getBoundingClientRect();
      Object.assign(s, { W: r.width, H: r.height, top: head ? head.bottom - r.top - 4 : 90, low: r.bottom - d.top - 6 });
      s.dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(4.4e6 / (s.W * s.H)));
      setSize([s.W, s.H]);
      kick();
    };
    /** Le cadrage : il se resserre en douceur devant les petites pièces. */
    const view = (pos = s.pos) => {
      const i = clamp(Math.floor(pos), 0, Math.max(0, s.bays.length - 1)), j = Math.min(i + 1, s.bays.length - 1), t = smooth(clamp(pos - i)), m = { top: s.top, low: s.low };
      const a = frame(s.W, s.H, m, s.bays[i]?.kind), b = frame(s.W, s.H, m, s.bays[j]?.kind);
      return { s: lerp(a.s, b.s, t), up: lerp(a.up, b.up, t), x: pos * ROOM.bay, far: ROOM.far, W: s.W, H: s.H };
    };
    /** L'image en relief d'une pièce ; null tant qu'elle n'est pas arrivée. */
    const texOf = (e) => {
      const k = e.shot.url;
      if (!s.tex.has(k)) {
        const slot = { t: null, born: 0 };
        s.tex.set(k, slot);
        fetch(k).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((img) => { if (alive) { slot.t = gl.load(img, e.shot); slot.born = performance.now(); kick(); } img.close?.(); }).catch(() => { /* image illisible : la pièce manque */ });
      }
      return s.tex.get(k);
    };

    const draw = (now) => {
      raf = 0;
      if (!alive || !s.W || !s.bays.length) return;
      const gap = s.last ? Math.max(1, now - s.last) : 16, dt = Math.min(0.04, gap / 1000);
      s.last = now;
      s.slow = clamp(s.slow + (gap > 40 ? 1 : -0.25), 0, 12);
      let busy = false;
      const was = s.pos;
      if (!s.held) {
        if (still) { s.pos = s.to; s.v = 0; } else [s.pos, s.v] = spring(s.pos, s.v, s.to, dt, 105, 19.5);
        if (Math.abs(s.pos - s.to) < 0.0006 && Math.abs(s.v) < 0.003) { s.pos = s.to; s.v = 0; } else busy = true;
      } else busy = true;
      // les vêtements suivent la caméra avec un temps de retard
      const drive = still ? 0 : clamp(((s.pos - was) / dt) * -0.034, -0.085, 0.085);
      [s.sway, s.sv] = spring(s.sway, s.sv, drive, dt, 70, 5.2);
      if (Math.abs(s.sway) > 0.0008 || Math.abs(s.sv) > 0.004) busy = true; else s.sway = s.sv = 0;
      const night = isDark() ? 1 : 0, aim = s.out && !s.leave ? 1 : 0;
      if (Math.abs(s.dark - night) > 0.004) { s.dark = still ? night : lerp(s.dark, night, 1 - Math.exp(-dt * 4.5)); busy = true; } else s.dark = night;
      [s.focus, s.fv] = still ? [aim, 0] : spring(s.focus, s.fv, aim, dt, 90, 19);
      if (Math.abs(s.focus - aim) > 0.002 || Math.abs(s.fv) > 0.01) busy = true; else { s.focus = aim; s.fv = 0; }

      // la première fois : la pièce s'éclaire, module après module
      const names = ['floor', 'roof', ...new Set(s.bays.slice(Math.max(0, s.cur - 1), s.cur + 2).map((b) => b.kind))];
      if (!s.start && gl.ready(names)) { s.start = now; root.current?.classList.add('lit'); }
      const t = s.start ? (now - s.start) / 1000 : 0, first = s.cur0 ?? (s.cur0 = s.cur);
      const lamp = (i) => (still ? 1 : smooth((t - 0.12 - Math.abs(i - first) * 0.16) / 0.85));
      const amb = still ? 1 : smooth(t / 0.9), come = still ? 1 : outCubic(t / 1.5);
      if (t < 1.9) busy = true;

      const v = view();
      v.far = ROOM.far * (1 + 0.16 * (1 - come)) - 0.35 * s.focus; // on entre dans la pièce ; et on s'approche quand une pièce sort
      const hw = s.W / 2 / v.s + 0.45, from = Math.floor((v.x - hw) / ROOM.bay + 0.5), upto = Math.ceil((v.x + hw) / ROOM.bay - 0.5), scene = { bays: [], things: [], back: [0, 0, 0] };
      for (let i = from; i <= upto; i++) {
        const l = lamp(clamp(i, 0, s.bays.length - 1));
        scene.bays.push({ kind: s.bays[i]?.kind || 'bout', x: i * ROOM.bay, light: [lerp(1, 0.085, s.dark) * (0.25 + 0.75 * amb), lerp(0.5, 0.86, s.dark) * l] });
      }
      const near = scene.bays.map((b) => Math.round(b.x / ROOM.bay)).filter((i) => s.lays[i]).sort((a, b) => Math.abs(b - s.pos) - Math.abs(a - s.pos));
      for (const i of near) {
        const l = lamp(i), day = 0.45 + 0.55 * Math.max(l, amb * 0.7), eve = 0.12 + 0.88 * l, tint = DAY.map((c, n) => lerp(c * day, NIGHT[n] * eve, s.dark));
        const x0 = i * ROOM.bay, open = [x0 - ROOM.bay / 2 + ROOM.side, x0 + ROOM.bay / 2 - ROOM.side, lerp(0.1, 0.27, s.dark)], shoes = s.bays[i].kind === 'chaussures', stand = shoes || s.bays[i].kind === 'vitrine';
        for (const e of [...s.lays[i]].reverse()) {
          const x = texOf(e);
          if (!x.t) continue;
          const age = still ? 1 : clamp((now - Math.max(x.born, s.start || now)) / 700), a = smooth(age) * (e.item.id === s.out ? 0 : 1) * (e.item.status === 'laundry' ? 0.42 : 1);
          if (age < 1) busy = true;
          let [up, uv] = s.lift.get(e.item.id) || [0, 0];
          const want = s.near === e.item.id ? 1 : 0;
          if (up !== want || uv) { [up, uv] = still ? [want, 0] : spring(up, uv, want, dt, 320, 21); if (Math.abs(up - want) < 0.002 && Math.abs(uv) < 0.02) { up = want; uv = 0; } else busy = true; s.lift.set(e.item.id, [up, uv]); }
          const w = e.shot.w, thing = { tex: x.t, x: x0 + e.x, y: e.y, z: e.z + (1 - outCubic(age)) * -0.035 + up * 0.012, k: e.k, w, row: e.row, open, tint, fall: open[2], alpha: a, sway: stand ? 0 : s.sway, lift: up * 0.055, shade: a * lerp(0.31, 0.44, s.dark) * (stand ? 0.4 : 1), ground: a * (stand ? 0.62 : lerp(0.2, 0.3, s.dark)), floor: e.row[0] + 0.001, flatY: stand ? 0.085 : 0.12 };
          // une paire : la deuxième chaussure est rangée juste derrière
          if (shoes) scene.things.push({ ...thing, x: thing.x + 0.035, y: e.y + 0.15, lift: 0, z: thing.z - up * 0.012, tint: tint.map((c) => c * 0.86) });
          scene.things.push(thing);
        }
      }
      gl.size(s.W, s.H, s.slow > 7 ? Math.min(1.5, s.dpr) : s.dpr);
      gl.draw(scene, v, s.focus, lerp(0, 1, s.dark) > 0.5 ? [0.05, 0.046, 0.042, 0.46] : [1, 1, 1, 0.34]);
      const on = clamp(Math.round(s.pos), 0, s.bays.length - 1);
      if (on !== s.cur) { s.cur = on; setCur(on); }
      if (busy) kick(); else s.last = 0;
    };

    /* ---- le doigt ---- */
    const touch = { id: null };
    const where = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    /** Une pièce à l'écran : [x, y, points par mètre de la pièce]. */
    const seen = (i, e, v = view()) => { const [x, y, k] = project([i * ROOM.bay + e.x, e.y, e.z], v, s.W, s.H); return [x, y, k * e.k]; };
    /** La pièce sous le doigt : la première, d'avant en arrière ; sinon la plus proche, si elle est vraiment à côté. */
    const under = (x, y) => {
      const v = view();
      let best = null, far = 34;
      for (const i of [s.cur, s.cur - 1, s.cur + 1]) for (const e of s.lays[i] || []) {
        const [px, py, k] = seen(i, e, v), dx = Math.abs(x - px) - e.shot.w * k * 0.42, dy = Math.abs(y - py) - e.shot.h * k * 0.5;
        if (dx < 0 && dy < 0) return e.item.id;
        const d = Math.max(dx, dy);
        if (d < far) { far = d; best = e.item.id; }
      }
      return best;
    };
    const c = (ctl.current = {
      get pos() { return s.cur; },
      down(e) {
        if (e.isPrimary) touch.id = null; // un doigt oublié par l'iPhone ne bloque pas les suivants
        if (e.button || touch.id !== null || (s.out && !s.leave)) return;
        const [x, y] = where(e);
        e.currentTarget.setPointerCapture?.(e.pointerId);
        Object.assign(touch, { id: e.pointerId, x0: x, y0: y, x, t: e.timeStamp, vx: 0, far: 0, from: Math.round(s.to), slide: false });
        s.near = under(x, y);
        if (s.near) live.current.onNear(s.near);
        kick();
      },
      move(e) {
        if (e.pointerId !== touch.id) return;
        const [x, y] = where(e), dt = Math.max(1, e.timeStamp - touch.t), dx = x - touch.x, f = 1 - Math.exp(-dt / 40), per = view().s * ROOM.bay;
        touch.far = Math.max(touch.far, Math.hypot(x - touch.x0, y - touch.y0));
        touch.vx += (dx / dt - touch.vx) * f;
        Object.assign(touch, { x, t: e.timeStamp });
        if (!touch.slide && Math.abs(x - touch.x0) > 7) { touch.slide = true; s.near = null; }
        if (touch.slide) {
          s.held = true; s.v = 0;
          const next = s.pos - dx / per;
          s.pos = next < 0 || next > s.bays.length - 1 ? s.pos - (dx / per) * 0.32 : next; // au bout du dressing, ça résiste
        }
        kick();
      },
      up(e) {
        if (e.pointerId !== touch.id) return;
        touch.id = null;
        const id = s.near, tap = !touch.slide && touch.far < 14 && e.type === 'pointerup';
        s.near = null;
        if (touch.slide) {
          const vx = e.timeStamp - touch.t > 80 ? 0 : (-touch.vx * 1000) / (view().s * ROOM.bay);
          s.held = false; s.v = clamp(vx, -9, 9); s.to = rest(s.pos, s.v, touch.from, s.bays.length);
        } else if (tap && id) live.current.onTake(id);
        kick();
      },
      go(i, now) { s.held = false; s.to = clamp(i, 0, s.bays.length - 1); if (now || still) { s.pos = s.to; s.v = 0; if (s.cur !== s.to) { s.cur = s.to; setCur(s.to); } } else if (Math.abs(s.to - s.pos) > 3) s.pos = s.to - Math.sign(s.to - s.pos) * 3; kick(); },
      fill(b, l) { s.bays = b; s.lays = l; s.to = clamp(s.to, 0, Math.max(0, b.length - 1)); if (s.cur > b.length - 1) { s.pos = s.cur = Math.max(0, b.length - 1); setCur(s.cur); } kick(); },
      take(id) { s.out = id; s.leave = false; kick(); },
      kick,
    });
    api.current = {
      /** La place d'une pièce à l'écran ; la caméra y va d'abord, si besoin (cachée par la pièce sortie). */
      spot(id) {
        const i = s.lays.findIndex((l) => l?.some((e) => e.item.id === id));
        if (i < 0) return null;
        if (s.cur !== i || s.pos !== i) c.go(i, true);
        const e = s.lays[i].find((x) => x.item.id === id), [x, y, k] = seen(i, e), r = canvas.getBoundingClientRect();
        return { x: r.left + x - e.shot.cx * k, y: r.top + y - e.shot.cy * k, k, yaw: Math.atan2(e.x, ROOM.far + e.y) };
      },
      /** La pièce sortie rentre : la mise au point revient tout de suite sur le dressing. */
      leave() { s.leave = true; kick(); },
      focus(id) { root.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); },
    };
    const sized = new ResizeObserver(measure);
    sized.observe(root.current); sized.observe(dock.current);
    measure();
    return () => {
      alive = false;
      sized.disconnect(); mode.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', renew);
      cancelAnimationFrame(raf);
      api.current = null;
      gl.end();
    };
  }, [gen]);

  useEffect(() => { ctl.current?.fill(bays, lays); }, [bays, lays, gen]);
  useEffect(() => { ctl.current?.take(out); }, [out, gen]);
  // la page ne défile pas : la pièce occupe tout l'écran
  useEffect(() => { document.documentElement.classList.add('in-room'); return () => document.documentElement.classList.remove('in-room'); }, []);
  const bay = bays[Math.min(cur, bays.length - 1)], total = groups.reduce((n, g) => n + g.items.length, 0);
  useEffect(() => {
    const b = dock.current?.querySelector('.on');
    if (b) dock.current.scrollTo({ left: b.offsetLeft - (dock.current.clientWidth - b.offsetWidth) / 2, behavior: calm() ? 'instant' : 'smooth' });
  }, [bay?.group]);

  const [W, H] = size, box = root.current?.getBoundingClientRect();
  const head = root.current?.parentElement.querySelector('.head')?.getBoundingClientRect(), low = dock.current?.getBoundingClientRect();
  const v = W && head && low ? { ...frame(W, H, { top: head.bottom - box.top - 4, low: box.bottom - low.top - 6 }, bay?.kind), x: 0 } : null;
  const hit = { onPointerDown: (e) => ctl.current?.down(e), onPointerMove: (e) => ctl.current?.move(e), onPointerUp: (e) => ctl.current?.up(e), onPointerCancel: (e) => ctl.current?.up(e) };
  const onKey = (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); ctl.current?.go(cur + n); } };
  return html`<section ref=${root} class="room" aria-label="Dressing" onKeyDown=${onKey}>
    <canvas key=${gen} ref=${canvasRef} aria-hidden="true"></canvas>
    <div class="room-hit" ...${hit}>
      ${v && lays[cur]?.map((e) => {
        const [x, y, k] = project([e.x, e.y, e.z], v, W, H), w = e.shot.w * k * e.k, h = e.shot.h * k * e.k;
        return html`<button type="button" class="rangee" key=${e.item.id} data-id=${e.item.id} aria-label=${e.item.name || e.item.type} style=${`left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px`} onClick=${(ev) => { if (!ev.detail || !ev.clientX) onTake(e.item.id); }}></button>`;
      })}
    </div>
    ${bay && !lays[cur] ? html`<p class="room-wait" role="status"><span class="spinner"></span>Je range tes vêtements… ${Math.min(shots.size, total)} sur ${total}</p>` : null}
    <nav class="room-dock" ref=${dock} aria-label="Rayons">
      ${groups.map((g) => html`<button type="button" key=${g.id} class=${g.id === bay?.group ? 'on' : ''} aria-pressed=${g.id === bay?.group} onClick=${() => ctl.current?.go(bays.findIndex((b) => b.group === g.id))}>${g.label}<span>${g.items.length}</span></button>`)}
    </nav>
  </section>`;
}
