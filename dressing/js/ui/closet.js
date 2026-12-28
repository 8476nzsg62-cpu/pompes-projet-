// L'animation du matin, à la première ouverture de la journée : ton dressing vu de côté, rangé par
// catégorie. Une main invisible passe sur les cintres, les pièces du jour sortent, se tournent vers toi
// et se posent exactement à leur place dans « Ta tenue du jour » (dessin : closet-gl.js).
// Sans WebGL 2, ou si l'iPhone réduit les animations, rien ne se joue.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { getState } from '../core/store.js';
import { artSource, cleanURL, loadImage, metricsFor, shapeOf } from './outfit-art.js';
import { sizeUnits } from '../core/compose.js';
import { dayKey, greeting, formatLongDate } from '../core/util.js';
import { isDark } from '../core/themes.js';
import { EYE, introDue, sortCloset, layoutCloset, TIMES, endOf, swing, wave, smooth, outCubic, outQuint, clamp } from '../core/closet.js';
import { createScene, closetPieces, garmentOf, drawInside, drawFront, drawPiece, drawFlying, flightPose, restPose } from './closet-gl.js';

const LS_KEY = 'dressing-intro';
const lastPlayed = () => { try { return localStorage.getItem(LS_KEY); } catch (_) { return null; } };
export const markPlayed = () => { try { localStorage.setItem(LS_KEY, dayKey()); } catch (_) { /* stockage plein */ } };
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function shouldPlay(st = getState()) {
  if (!globalThis.WebGL2RenderingContext) return false;
  return introDue({ last: lastPlayed(), today: dayKey(), items: st.items, off: st.settings.intro === false, reduced: reduced() });
}

/** Les pièces affichées dans « Ta tenue du jour » : identifiant, cadre de l'image à l'écran, ordre. Vide si pas prêt. */
export function boardPieces() {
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
export function watchOutfit() {
  let seen = '', since = 0;
  return (t) => {
    const list = boardPieces();
    const s = getState(), w = s.weather;
    const key = list.length ? `${list.map((p) => p.id)}@${w?.at || 0}` : '';
    if (key !== seen) { seen = key; since = t; }
    // la météo du jour peut encore changer la tenue : on lui laisse le temps d'arriver (hors ligne, on n'attend pas plus)
    const wx = !s.settings.location || t > 3 || (w && (w.manual || Date.now() - w.at < 30 * 60 * 1000));
    return key && wx && t - since > 0.35 ? list : null;
  };
}

export function ClosetIntro({ onDone }) {
  const st = getState();
  const canvasRef = useRef(null);
  const [phase, setPhase] = useState('in'); // in → pick → out
  const done = useRef(false);
  const leave = (fast) => {
    if (done.current) return;
    done.current = true;
    markPlayed();
    setPhase(fast ? 'skip' : 'out');
    setTimeout(onDone, fast ? 260 : TIMES.fade * 1000 + 40);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const dark = isDark();
    let scene, raf = 0, alive = true;
    try { scene = createScene(canvas, dark); } catch (_) { scene = null; }
    if (!scene) { leave(true); return undefined; }
    canvas.addEventListener('webglcontextlost', () => { if (alive) leave(true); });
    window.scrollTo(0, 0);
    document.documentElement.style.overflow = 'hidden';

    const W = innerWidth, H = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2.5);
    const resize = () => { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); };
    resize();
    // zone libre entre l'encoche et la barre d'accueil
    const safe = canvas.parentNode.querySelector('.closet-safe');
    const top = safe.offsetTop + 128, bottom = H - safe.offsetTop - safe.offsetHeight + 82;

    const groups = sortCloset(st.items, st.day.current?.ids || []);
    let lay = null;
    const pieces = new Map(); // id → { g, m, slot }
    const loading = closetPieces(groups.flatMap((g) => g.items)).then(async (shop) => {
      if (!alive) return;
      lay = layoutCloset(groups, shop.size, { width: W, height: H, top, bottom, drawer: bottom + 40 });
      for (const s of lay.slots) pieces.set(s.id, { slot: s, m: shop.measure(shop.byId.get(s.id)), g: null, deep: lay.depth });
      // toutes les images en même temps, posées sur la carte graphique au fil de l'eau
      await Promise.all(lay.slots.map(async (s) => {
        try { const g = await shop.load(scene, s.id, s.stand ? 420 : 800); if (alive) pieces.get(s.id).g = g; } catch (_) { /* image illisible : la pièce manque, rien de grave */ }
      }));
    });

    let t0 = 0, last = 0, slow = 0, frames = 0;
    let pickAt = Infinity, chosen = [];
    const opened = performance.now();
    let ready = false;
    Promise.race([loading, new Promise((r) => setTimeout(r, 2200))]).then(() => { ready = true; });

    const lookForOutfit = watchOutfit();

    const frame = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      if (!ready || !lay) { if (now - opened > 4000) leave(true); return; }
      if (!t0) t0 = now;
      const t = (now - t0) / 1000;
      // un appareil qui peine passe à une définition plus légère, sans que ça se voie
      if (last && !done.current) { frames++; if (now - last > 40) slow++; if (frames === 14 && slow > 8 && dpr > 1.5) { dpr = 1.5; resize(); } }
      last = now;

      if (pickAt === Infinity && t > TIMES.pick - 0.2) {
        const list = lookForOutfit(t);
        if (list) {
          pickAt = Math.max(TIMES.pick, t + 0.05);
          const rank = (p) => { const s = pieces.get(p.id)?.slot; return s ? s.order : 1e4; };
          chosen = [...list].sort((a, b) => rank(a) - rank(b)).map((p, i) => ({ ...p, at: pickAt + i * TIMES.step }));
          // la tenue finit à la même netteté que l'app : images en grand, et pièces qui n'étaient pas exposées
          for (const c of chosen) {
            const it = getState().items.find((x) => x.id === c.id);
            if (!it) continue;
            const s = artSource(it, { full: true });
            cleanURL(s).then((u) => u && loadImage(u)).then((img) => { if (alive && img) c.g = garmentOf(scene, img, it, s, 1100); }).catch(() => {});
            c.m = sizeUnits(metricsFor(it, s, { guess: true }), shapeOf(it), it.category);
          }
          markPlayed();
          setPhase('pick');
        } else if (t > TIMES.giveUp) return leave(true);
      }

      const settle = outQuint(t / 1.5);
      // le dressing s'efface quand la dernière pièce est sortie du portant
      const away = pickAt === Infinity ? 0 : smooth((t - pickAt - (chosen.length - 1) * TIMES.step - TIMES.fly * 0.26) / 0.7);
      scene.begin(W, H, [(1 - settle) * -0.3, (1 - settle) * 0.04, EYE, (1 - settle) * 240 + away * 150]);
      const fadeIn = smooth(t / 0.45);
      const stage = fadeIn * (1 - away); // tout le dressing d'un bloc (voir veil)

      const list = [...pieces.values()].filter((p) => p.g).sort((a, b) => a.slot.row - b.slot.row || b.slot.x - a.slot.x);
      const restOf = (p) => {
        const s = p.slot;
        const u = clamp((s.x - lay.rails[0].x0) / Math.max(1, lay.rails[0].x1 - lay.rails[0].x0)) * 0.8 + s.row * 0.1;
        const a = outCubic((t - 0.04 - s.order * 0.014) / TIMES.arrive);
        const w = wave(t, u);
        let dx = 0, sw = swing(t - 0.04 - s.order * 0.014 - TIMES.arrive * 0.55, s.stand ? 0 : 0.06);
        // les voisines s'écartent quand une pièce sort
        for (const c of chosen) {
          const o = pieces.get(c.id)?.slot;
          if (!o || o.group !== s.group || o.id === s.id || s.stand) continue;
          const g = outCubic((t - c.at) / 0.45), far = Math.abs(s.x - o.x);
          dx += Math.sign(s.x - o.x) * 9 * g * Math.exp(-far / 34);
          sw += Math.sign(s.x - o.x) * swing(t - c.at - 0.05, 0.07) * Math.exp(-far / 40);
        }
        const r = restPose(p, { dx: dx + (s.stand ? 0 : (1 - a) * 9), sway: sw, open: w * 0.62 });
        return r;
      };

      const flight = (c) => {
        const p = pieces.get(c.id)?.g ? pieces.get(c.id) : null;
        const q = clamp((t - c.at) / TIMES.fly);
        return { q, z: c.z, g: c.g && (q > 0.32 || !p) ? c.g : p?.g || c.g, ...flightPose(c.m, p && restOf(p), c, q, { stand: p?.slot.stand, time: TIMES.fly, width: W }) };
      };
      const fly = chosen.filter((c) => t >= c.at && (c.g || pieces.get(c.id)?.g)).map((c) => ({ id: c.id, ...flight(c) }));
      const moving = new Map(fly.map((f) => [f.id, f]));

      if (stage > 0.002) {
        const there = list.filter((p) => !moving.has(p.slot.id) || moving.get(p.slot.id).racked).map((p) => [p, moving.get(p.slot.id)?.pose || restOf(p)]);
        drawInside(scene, lay, there);
        for (const [p, r] of there) { const f = moving.get(p.slot.id); drawPiece(scene, p, r, { hanger: f ? 1 - smooth(f.q / 0.26) : 1 }); }
        drawFront(scene, lay);
      }
      scene.veil(1 - stage);

      // sorties du portant, elles passent devant tout le reste
      fly.filter((f) => !f.racked).sort((a, b) => a.z - b.z).forEach((f) => drawFlying(scene, f.g, f));

      if (chosen.length && t > endOf(pickAt, chosen.length)) leave(false);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      document.documentElement.style.overflow = '';
      scene.end();
    };
  }, []);

  const name = st.profile.name;
  // le même titre, au même endroit que l'écran « Aujourd'hui » : il ne bouge pas quand l'animation s'efface
  return html`<div class=${'closet is-' + phase} onClick=${() => leave(true)} role="presentation">
    <span class="closet-safe"></span>
    <header class="closet-head today-hero"><div class="date">${formatLongDate(new Date())}</div><h1>${greeting()}${name ? ` ${name}` : ''}</h1></header>
    <canvas ref=${canvasRef} aria-hidden="true"></canvas>
    <button type="button" class="closet-skip" onClick=${(e) => { e.stopPropagation(); leave(true); }}>Passer</button>
  </div>`;
}
