// L'arrivée du matin, à la première ouverture de la journée : les pièces du jour arrivent ensemble, de profil,
// tournent vers toi et se posent pile à leur place dans « Ta tenue du jour ». Moins de deux secondes, sans rien à passer
// (toucher l'écran la termine tout de suite). Sans WebGL 2, ou si l'iPhone réduit les animations, rien ne se joue.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { getState } from '../core/store.js';
import { artSource, metricsFor } from './outfit-art.js';
import { dayKey, greeting, formatLongDate } from '../core/util.js';
import { introDue, GROUPS, TIMES, clamp, lerp, smooth, outCubic, spring } from '../core/closet.js';
import { swing } from '../core/cloth.js';
import { qMul, qTurn, qBack } from '../core/volume.js';
import { openStage } from './stage-gl.js';
import { readPiece, setPiece } from './piece3d.js';

const LS_KEY = 'dressing-intro';
const lastPlayed = () => { try { return localStorage.getItem(LS_KEY); } catch (_) { return null; } };
const markPlayed = () => { try { localStorage.setItem(LS_KEY, dayKey()); } catch (_) { /* stockage plein */ } };
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function shouldPlay(st = getState()) {
  if (!globalThis.WebGL2RenderingContext) return false;
  return introDue({ last: lastPlayed(), today: dayKey(), items: st.items, off: st.settings.intro === false, reduced: reduced() });
}

/** Les pièces affichées dans « Ta tenue du jour » : identifiant, cadre de l'image à l'écran, ordre. Vide si pas prêt. */
function boardPieces() {
  const out = [];
  for (const b of document.querySelectorAll('.shell > .view .outfit-card .outfit-top ~ .board .piece[data-id]')) {
    const img = b.querySelector('.art img, .art svg');
    if (!img || (img.tagName === 'IMG' && !img.complete)) return [];
    // l'entrée en douceur du plateau ne doit pas fausser la mesure : on lit la boîte de mise en page
    const host = b.offsetParent.getBoundingClientRect();
    out.push({ id: b.dataset.id, z: Number(b.style.zIndex) || 0, x: host.left + b.offsetLeft, y: host.top + b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
  }
  return out;
}

/** Surveille l'écran : renvoie une fonction (t en secondes) → les pièces, dès que la tenue est prête (météo comprise) et stable. */
function watchOutfit() {
  let seen = '', since = 0;
  return (t) => {
    const list = boardPieces();
    const s = getState(), w = s.weather;
    const key = list.length ? `${list.map((p) => p.id)}@${w?.at || 0}` : '';
    if (key !== seen) { seen = key; since = t; }
    // la météo du jour peut encore changer la tenue : on lui laisse le temps d'arriver (hors ligne, on n'attend pas plus)
    const wx = !s.settings.location || t > 2 || (w && (w.manual || Date.now() - w.at < 30 * 60 * 1000));
    return key && wx && t - since > 0.2 ? list : null;
  };
}

/** Le cadre d'une pièce à l'écran → sa place dans la scène : centre et points par mètre, d'après les bords du vêtement. */
function placeOf(g, item, c, W, H) {
  const src = artSource(item, { full: true }), m = metricsFor(item, src, { guess: true });
  // l'image est contenue dans le cadre, sans être déformée
  const w = Math.min(c.w, c.h / m.ar), h = w * m.ar, x0 = c.x + (c.w - w) / 2, y0 = c.y + (c.h - h) / 2;
  if (g.photo) return { x: x0 + w / 2 - W / 2, y: y0 + h / 2 - H / 2, px: w / g.size };
  const [a, b, d, e] = m.box;
  return { x: x0 + ((a + d) / 2) * w - W / 2, y: y0 + ((b + e) / 2) * h - H / 2, px: ((d - a) * w) / (g.hi[0] - g.lo[0]) };
}

const settled = (list) => Promise.race([Promise.allSettled(list), new Promise((r) => setTimeout(r, 1600))]);

export function MorningIntro({ onDone }) {
  const canvasRef = useRef(null);
  const [phase, setPhase] = useState('wait'); // wait → open → out
  const end = useRef(null);

  useEffect(() => {
    const root = document.documentElement;
    let stage = null, raf = 0, alive = true, over = false;
    root.classList.add('intro-on', 'intro-wait');
    root.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    /** Les vraies pièces de la page prennent la place des volumes : elles sont exactement dessous. */
    const leave = () => {
      if (over) return;
      over = true;
      markPlayed();
      root.classList.remove('intro-on', 'intro-wait');
      root.style.overflow = '';
      setPhase('out');
      setTimeout(onDone, TIMES.fade * 1000 + 60);
    };
    end.current = leave;
    try { stage = openStage(canvasRef.current); } catch (_) { /* pas de WebGL 2 */ }
    if (!stage) { leave(); return undefined; }
    canvasRef.current.addEventListener('webglcontextlost', () => alive && leave());

    const W = innerWidth, H = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(4.4e6 / (W * H)));
    stage.size(W, H, dpr);

    (async () => {
      // la tenue du jour, puis ses pièces : la photo pour les accessoires, dont la pose doit être exactement la même
      const look = watchOutfit(), t0 = performance.now();
      let list = null;
      while (alive && !over && !list) {
        const t = (performance.now() - t0) / 1000;
        list = look(t);
        if (!list && t > TIMES.giveUp) return leave();
        if (!list) await new Promise((r) => setTimeout(r, 40));
      }
      if (!alive || over) return;
      const byId = new Map(getState().items.map((i) => [i.id, i])), read = new Map();
      await settled(list.map(async (c) => { const it = byId.get(c.id), r = it && (await readPiece(it, { photo: it.category === 'accessory' })); if (r) read.set(c.id, r); }));
      if (!alive || over) return;
      const rank = (c) => GROUPS.findIndex((g) => g.cats.includes(byId.get(c.id)?.category));
      const play = [];
      for (const c of [...list].sort((a, b) => rank(a) - rank(b) || a.x - b.x)) {
        const r = read.get(c.id);
        if (!r) continue;
        const g = setPiece(stage, r);
        play.push({ ...c, g, ...placeOf(g, byId.get(c.id), c, W, H), at: play.length * TIMES.step, lag: [0, 0], lv: [0, 0], seen: null });
        await new Promise((ok) => requestAnimationFrame(ok)); // une pièce par image : rien ne saccade
        if (!alive || over) return;
      }
      if (play.length < list.length) return leave(); // une pièce manque : la page s'affiche telle quelle
      const order = [...play].sort((a, b) => a.z - b.z), last = Math.max(...play.map((p) => p.at)) + TIMES.fly;
      setPhase('open');
      root.classList.remove('intro-wait');
      let start = 0, before = 0, slow = 0, frames = 0;
      const frame = (now) => {
        if (!alive || over) return;
        if (!start) start = before = now;
        const t = (now - start) / 1000, dt = clamp((now - before) / 1000, 0.001, 0.05);
        frames++; if (now - before > 40) slow++;
        if (frames === 8 && slow > 4 && dpr > 1.5) { dpr = 1.5; stage.size(W, H, dpr); }
        before = now;
        stage.begin();
        for (const p of order) {
          const q = clamp((t - p.at) / TIMES.fly), e = 1 - Math.pow(1 - q, 3.2), rest = 1 - e;
          const yaw = -1.75 * rest, tilt = 0.16 * rest;
          // le tissu traîne pendant qu'elle tourne, et se pose avec elle
          if (p.seen !== null) [p.lag[0], p.lv[0]] = spring(p.lag[0], p.lv[0], clamp(((yaw - p.seen) / dt) * 0.075, -0.45, 0.45), dt, 150, 13);
          if (p.g.limbs) swing(p.g.limbs, qTurn(0, 0, 1, yaw), [0, 0, p.seen === null ? 0 : clamp((yaw - p.seen) / dt, -9, 9)], dt);
          p.seen = yaw;
          const rot = qMul(qTurn(1, 0, 0, tilt), qTurn(0, 0, 1, yaw)), land = 1 - smooth((q - 0.72) / 0.28);
          stage.over();
          stage.draw(p.g, {
            x: lerp(p.x + W * 0.16, p.x, e), y: p.y + 34 * rest, px: p.px * lerp(0.86, 1, outCubic(q)), q: rot,
            far: 3 / Math.max(0.0006, rest), alpha: smooth(q / 0.22), lagR: qBack(rot, [0, 0, p.lag[0] * land]),
            bend: p.g.limbs?.out.map((a) => a * land), drape: p.g.limbs?.drape.map((a) => a * land),
          });
        }
        if (t >= last) return leave();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    })().catch(leave);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      root.classList.remove('intro-on', 'intro-wait');
      root.style.overflow = '';
      stage.end();
    };
  }, []);

  const st = getState(), name = st.profile.name;
  // le même titre, au même endroit que l'écran « Aujourd'hui » : il ne bouge pas quand la page apparaît dessous
  return html`<div class=${'intro is-' + phase} onClick=${() => end.current?.()} role="presentation">
    <header class="intro-head today-hero"><div class="date">${formatLongDate(new Date())}</div><h1>${greeting()}${name ? ` ${name}` : ''}</h1></header>
    <canvas ref=${canvasRef} aria-hidden="true"></canvas>
  </div>`;
}
