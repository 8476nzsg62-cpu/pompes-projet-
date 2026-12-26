// Barre d'onglets en verre : une bulle glisse d'un onglet à l'autre et s'étire comme une goutte.
// Dans la bulle, une copie des onglets (en bleu) est agrandie pendant le mouvement : c'est elle qui fait loupe.
import { html, useEffect, useRef } from './kit.js';
import { Icon } from './icons.js';
import { createLens } from './lens.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Un pas de ressort : renvoie [position, vitesse]. */
export function spring(x, v, target, dt, stiffness, damping) {
  const a = (target - x) * stiffness - v * damping;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** Forme de la goutte : allongée quand elle file, un peu plus haute quand elle est soulevée. */
export function dropShape(speed, lift) {
  const s = Math.abs(speed);
  return { sx: 1 + lift * 0.1 + Math.min(0.34, s / 2600), sy: 1 + lift * 0.2 - Math.min(0.14, s / 6500), zoom: 1 + lift * 0.16 };
}

function dropMotion(nav, first) {
  const row = nav.querySelector('.tab-row');
  const drop = nav.querySelector('.tab-drop');
  const copy = nav.querySelector('.tab-copy');
  const count = row.children.length;
  let col = 0, high = 0, x = 0, v = 0, lift = 0, lv = 0, at = first, held = null, raf = 0, last = 0;

  const draw = () => {
    const { sx, sy, zoom } = dropShape(v, lift);
    const mid = x + col / 2;
    drop.style.transform = `translate3d(${x}px, 0, 0) scale(${sx}, ${sy})`;
    copy.style.transform = `translate(${col / 2 - (zoom / sx) * mid}px, ${(high / 2) * (1 - zoom / sy)}px) scale(${zoom / sx}, ${zoom / sy})`;
    drop.style.setProperty('--lift', lift.toFixed(3));
    // les onglets gris disparaissent sous la goutte : on y voit leur copie agrandie
    const a = mid - (col / 2) * sx, b = mid + (col / 2) * sx;
    const hole = `linear-gradient(90deg, #000 ${a}px, transparent ${a + 6}px, transparent ${b - 6}px, #000 ${b}px)`;
    row.style.webkitMaskImage = hole;
    row.style.maskImage = hole;
  };
  const step = (now) => {
    const dt = Math.min(0.032, (now - (last || now - 16)) / 1000);
    last = now;
    const target = held ?? at * col;
    // deux demi-pas : le ressort reste stable même quand une image saute
    for (let i = 0; i < 2; i++) [x, v] = spring(x, v, target, dt / 2, held != null ? 900 : 230, held != null ? 58 : 25);
    const up = held != null || Math.abs(target - x) > col * 0.06 ? 1 : 0;
    for (let i = 0; i < 2; i++) [lift, lv] = spring(lift, lv, up, dt / 2, up ? 420 : 190, up ? 38 : 24);
    const still = held == null && Math.abs(target - x) < 0.2 && Math.abs(v) < 4 && Math.abs(lift) < 0.004 && Math.abs(lv) < 0.02;
    if (still) [x, v, lift, lv] = [target, 0, 0, 0];
    draw();
    raf = still ? 0 : requestAnimationFrame(step);
    if (still) last = 0;
  };
  const run = () => {
    if (!raf) raf = requestAnimationFrame(step);
  };
  const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const measure = () => {
    col = row.clientWidth / count;
    high = row.clientHeight;
    drop.style.width = `${col}px`;
    copy.style.width = `${row.clientWidth}px`;
    if (!raf) {
      x = at * col;
      draw();
    }
  };
  const seen = new ResizeObserver(measure);
  seen.observe(row);
  measure();

  return {
    to(i) {
      at = i;
      if (calm()) {
        x = i * col;
        draw();
      } else run();
    },
    /** Le doigt tient la goutte : elle le suit, avec un peu de résistance aux deux bouts. */
    hold(clientX) {
      const p = clientX - row.getBoundingClientRect().left - col / 2;
      const max = (count - 1) * col;
      held = p < 0 ? p * 0.18 : p > max ? max + (p - max) * 0.18 : p;
      run();
    },
    /** Le doigt se lève : renvoie l'onglet le plus proche. */
    release() {
      const i = clamp(Math.round((held ?? x) / col), 0, count - 1);
      held = null;
      run();
      return i;
    },
    stop() {
      cancelAnimationFrame(raf);
      seen.disconnect();
    },
  };
}

export function TabBar({ tabs, tab, go }) {
  const at = tabs.findIndex((t) => t.id === tab);
  const nav = useRef(null);
  const motion = useRef(null);
  const lens = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    motion.current = dropMotion(nav.current, at);
    lens.current = createLens(nav.current.querySelector('.lens'), () => document.querySelector('.shell > .view'));
    return () => {
      motion.current.stop();
      lens.current.stop();
    };
  }, []);
  useEffect(() => {
    motion.current.to(at);
    lens.current.refresh();
  }, [at]);

  const onDown = (e) => {
    drag.current = { x: e.clientX, on: false };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x) < 7) return;
      d.on = true;
      try {
        nav.current.setPointerCapture(e.pointerId);
      } catch (_) {
        /* ignoré */
      }
    }
    motion.current.hold(e.clientX);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    const i = motion.current.release();
    if (i !== at) go(tabs[i].id);
  };

  const face = (t) => html`<${Icon} name=${t.icon} /><span>${t.label}</span>`;
  return html`<nav ref=${nav} class="tabbar" aria-label="Navigation" onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp}>
    <div class="lens"></div>
    <div class="tab-tint"></div>
    <div class="tab-row">
      ${tabs.map((t) => html`<button class=${tab === t.id ? 'on' : ''} aria-current=${tab === t.id ? 'page' : undefined} onClick=${() => go(t.id)}>${face(t)}</button>`)}
    </div>
    <div class="tab-drop" aria-hidden="true"><i class="tab-rest"></i><i class="tab-wet"></i><div class="tab-clip"><div class="tab-copy">${tabs.map((t) => html`<span class="tab-face">${face(t)}</span>`)}</div></div></div>
  </nav>`;
}
