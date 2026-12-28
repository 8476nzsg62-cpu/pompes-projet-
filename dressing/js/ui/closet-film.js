// Le dressing en 3D : chaque pièce a son petit film, où elle sort du dressing et se tourne vers toi.
// Le matin, les pièces du jour sortent l'une après l'autre ; dans la vue Portant, celle que tu touches.
// Les films arrivent par un pack (shots.js). Sans eux, ou si l'iPhone refuse, l'animation dessinée prend le relais.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { getState, imageURL } from '../core/store.js';
import { FILM, TIMES, filmOrder } from '../core/closet.js';
import { ClosetIntro, watchOutfit, markPlayed } from './closet.js';

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

/** Prépare un lecteur : muet et dans la page, sinon l'iPhone ne lance rien tout seul. */
function quiet(v) {
  v.muted = true;
  for (const k of ['muted', 'playsinline', 'webkit-playsinline', 'disablepictureinpicture']) v.setAttribute(k, '');
}

/** Charge un film, sans attendre plus d'une seconde et demie. */
function load(v, url) {
  return new Promise((ok) => {
    const end = () => { v.removeEventListener('loadeddata', end); v.removeEventListener('error', end); clearTimeout(t); ok(v.readyState >= 2); };
    const t = setTimeout(end, 1500);
    v.addEventListener('loadeddata', end);
    v.addEventListener('error', end);
    v.src = url;
    v.load();
  });
}

const ready = () => getState().items.filter((i) => i.film && (i.status || 'active') === 'active');

export function MorningIntro({ onDone }) {
  const [film, setFilm] = useState(() => ready().length > 1);
  return film ? html`<${ClosetFilm} onDone=${onDone} onNone=${() => setFilm(false)} />` : html`<${ClosetIntro} onDone=${onDone} />`;
}

function ClosetFilm({ onDone, onNone }) {
  const box = useRef(null);
  const [phase, setPhase] = useState('in'); // in → pick → out
  const [name, setName] = useState('');
  const gone = useRef(false);
  const leave = (fast) => {
    if (gone.current) return;
    gone.current = true;
    markPlayed();
    setPhase(fast ? 'skip' : 'out');
    setTimeout(onDone, fast ? 260 : TIMES.fade * 1000 + 40);
  };

  useEffect(() => {
    let alive = true;
    const vids = [...box.current.querySelectorAll('video')];
    vids.forEach(quiet);
    window.scrollTo(0, 0);
    document.documentElement.style.overflow = 'hidden';
    let cur = 0;
    /** Fait passer un lecteur devant l'autre, en fondu. */
    const front = (k) => { vids[k].classList.add('on', 'top'); vids[1 - k].classList.remove('top'); cur = k; };

    (async () => {
      // le dressing au repos, le temps de savoir ce que tu portes aujourd'hui
      const any = await imageURL(ready()[0]?.film);
      if (!alive) return;
      if (any && (await load(vids[0], any)) && alive) {
        try { await vids[0].play(); vids[0].pause(); vids[0].currentTime = 0; } catch (_) { /* économie d'énergie : voir plus bas */ }
        if (alive && !gone.current) front(0);
      }
      const look = watchOutfit(), t0 = performance.now();
      let list = null;
      while (alive && !gone.current && !list) {
        const t = (performance.now() - t0) / 1000;
        list = look(t);
        if (!list && t > TIMES.giveUp) return leave(true);
        if (!list) await wait(0.06);
      }
      if (!alive || gone.current) return;
      const byId = new Map(getState().items.map((i) => [i.id, i]));
      const order = filmOrder(list.map((p) => byId.get(p.id)));
      if (!order.length) return onNone();
      markPlayed();
      setPhase('pick');
      for (const [i, item] of order.entries()) {
        const k = 1 - cur, v = vids[k];
        const url = await imageURL(item.film), end = await imageURL(item.filmEnd);
        if (!alive || gone.current) return;
        v.classList.remove('on');
        let moving = !!url && (await load(v, url));
        if (moving) try { v.currentTime = 0; await v.play(); } catch (_) { moving = false; }
        if (!alive || gone.current) return;
        // en mode économie d'énergie, l'iPhone refuse les vidéos : la pièce s'affiche alors directement sortie
        if (!moving) { if (!end) continue; v.removeAttribute('src'); v.poster = end; v.load(); }
        front(k);
        setName(item.name || item.type || '');
        await wait(i === order.length - 1 ? FILM.step + FILM.last : FILM.step);
        if (!alive || gone.current) return;
      }
      leave(false);
    })();
    return () => {
      alive = false;
      document.documentElement.style.overflow = '';
      for (const v of vids) { v.pause(); v.removeAttribute('src'); v.load(); }
    };
  }, []);

  return html`<div ref=${box} class=${'closet film is-' + phase} onClick=${() => leave(true)} role="presentation">
    <video aria-hidden="true"></video><video aria-hidden="true"></video>
    ${name ? html`<span class="film-name" key=${name}>${name}</span>` : null}
    <button type="button" class="closet-skip" onClick=${(e) => { e.stopPropagation(); leave(true); }}>Passer</button>
  </div>`;
}

/** Une pièce qui sort du dressing, dans la vue Portant. */
export function PieceFilm({ item, onOpen, onClose }) {
  const ref = useRef(null);
  const down = useRef(false);
  // l'appui qui a sorti la pièce ne compte pas une deuxième fois : il faut toucher le film lui-même
  const tap = (fn) => (e) => { e.stopPropagation(); if (down.current) fn(); };
  useEffect(() => {
    let alive = true;
    const v = ref.current;
    quiet(v);
    (async () => {
      const [url, end] = [await imageURL(item.film), await imageURL(item.filmEnd)];
      if (!alive) return;
      let ok = !!url && (await load(v, url));
      if (ok) try { await v.play(); } catch (_) { ok = false; }
      if (!alive) return;
      if (!ok && end) { v.removeAttribute('src'); v.poster = end; v.load(); }
      v.classList.add('on');
    })();
    return () => { alive = false; v.pause(); v.removeAttribute('src'); v.load(); };
  }, [item.id]);
  return html`<div class="piece-film" onPointerDown=${() => { down.current = true; }} onClick=${tap(onClose)}><video ref=${ref} aria-hidden="true" onClick=${tap(onOpen)}></video></div>`;
}
