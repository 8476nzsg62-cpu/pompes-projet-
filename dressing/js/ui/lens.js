// La lentille de la barre d'onglets : ce qui défile dessous se courbe sur les bords, comme à travers une goutte.
//
// Safari ne sait pas déformer l'arrière-plan d'un élément (backdrop-filter n'accepte que le flou). On pose donc
// dans la barre une copie de la page, calée sur le défilement, et c'est elle que le filtre SVG courbe.
// La copie ne fait qu'afficher : inerte, cachée aux lecteurs d'écran, sans identifiants ni animations.
// Si l'iPhone peine à suivre, la barre repasse d'elle-même au simple verre dépoli.

const NS = 'http://www.w3.org/2000/svg';
const BEND = 26; // largeur du bord qui dévie la lumière, en points
const POWER = 44; // force de la déviation, en points
const EDGE = 8; // marge autour de la barre, cachée : les bords du filtre n'y laissent pas de traces
const SCROLLERS = '.chips.scroll, .ideas, .thumbs, .pick-row, .mini-pieces';

/** De combien un point du verre dévie : 0 au centre, 1 tout au bord (profil arrondi, comme une vraie goutte). */
export function bendAt(depth, width = BEND) {
  if (depth >= width) return 0;
  const t = 1 - Math.max(0, depth) / width;
  return 1 - Math.sqrt(Math.max(0, 1 - t * t));
}

/** Carte de déviation d'une gélule : rouge = horizontal, vert = vertical, 128 = pas de déviation. */
function bendMap(barW, barH) {
  const w = barW + EDGE * 2, h = barH + EDGE * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const r = barH / 2, mid = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5, py = y + 0.5;
      const dx = px - Math.min(Math.max(px, EDGE + r), w - EDGE - r);
      const dy = py - mid;
      const d = Math.hypot(dx, dy) || 1;
      const k = bendAt(r - d);
      const o = (y * w + x) * 4;
      img.data[o] = 128 - 127 * k * (dx / d);
      img.data[o + 1] = 128 - 127 * k * (dy / d);
      img.data[o + 2] = 128;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

function filterFor(map, blur) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('class', 'lens-svg');
  svg.innerHTML =
    '<filter id="lens-bend" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
    `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="soft"/>` +
    `<feImage href="${map}" width="100%" height="100%" preserveAspectRatio="none" result="map"/>` +
    `<feDisplacementMap in="soft" in2="map" scale="${POWER}" xChannelSelector="R" yChannelSelector="G"/>` +
    '</filter>';
  return svg;
}

/** Installe la lentille dans `host` (la barre). `page()` renvoie la page affichée. */
export function createLens(host, page) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-transparency: reduce)').matches;
  if (reduced || !host) return { refresh() {}, stop() {} };
  const clip = document.createElement('div');
  clip.className = 'lens-clip';
  const sheet = document.createElement('div');
  sheet.className = 'lens-page';
  sheet.setAttribute('aria-hidden', 'true');
  sheet.inert = true;
  clip.append(sheet);
  let svg = null;
  let view = null;
  let pairs = [];
  let size = '';
  let raf = 0;
  let timer = 0;
  let copying = 0;
  let stopped = false;
  let last = 0;
  let slow = 0;

  const fit = () => {
    const w = Math.round(host.clientWidth), h = Math.round(host.clientHeight);
    if (!w || !h || size === `${w}x${h}`) return;
    size = `${w}x${h}`;
    const next = filterFor(bendMap(w, h), 1.6);
    svg?.remove();
    svg = next;
    host.append(svg);
  };

  const place = (now) => {
    raf = 0;
    if (stopped || !view?.isConnected) return;
    const v = view.getBoundingClientRect(), b = host.getBoundingClientRect();
    sheet.style.width = `${v.width}px`;
    sheet.style.transform = `translate3d(${v.left - b.left + EDGE}px, ${v.top - b.top + EDGE}px, 0)`;
    // l'iPhone ne suit plus (moins de 35 images par seconde pendant un long défilement) : verre dépoli
    const gap = now ? now - last : 0;
    last = now || 0;
    if (gap > 0 && gap < 120) slow = gap > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45) stop();
  };
  const ask = () => {
    if (!raf && !stopped) raf = requestAnimationFrame(place);
  };

  const copy = async () => {
    timer = 0;
    if (stopped || !view?.isConnected) return;
    const turn = ++copying;
    const from = view;
    const twin = from.cloneNode(true);
    for (const n of twin.querySelectorAll('[id], [name]')) {
      n.removeAttribute('id');
      n.removeAttribute('name');
    }
    // une toile ne se clone pas : la vue « Portant » recopie la sienne
    const drawn = twin.querySelectorAll('canvas');
    from.querySelectorAll('canvas').forEach((c, i) => c.paint?.(drawn[i]));
    const imgs = [...twin.querySelectorAll('img')];
    for (const i of imgs) i.decoding = 'sync';
    // on attend les images de la copie, pour que la barre ne clignote pas
    await Promise.race([Promise.allSettled(imgs.map((i) => i.decode?.())), new Promise((r) => setTimeout(r, 500))]);
    if (stopped || turn !== copying || from !== view) return;
    sheet.replaceChildren(twin);
    const a = from.querySelectorAll(SCROLLERS), b = twin.querySelectorAll(SCROLLERS);
    pairs = [...a].map((el, i) => [el, b[i]]);
    for (const [x, y] of pairs) if (y && x.scrollLeft) y.scrollLeft = x.scrollLeft;
    fit();
    if (!clip.isConnected) host.prepend(clip);
    host.classList.add('bent');
    place();
  };
  const refresh = () => {
    if (stopped) return;
    const v = page();
    if (v !== view) {
      view = v;
      copying++;
      host.classList.remove('bent'); // verre dépoli le temps de copier la nouvelle page
      watch.disconnect();
      if (v) watch.observe(v, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'src', 'style', 'checked'] });
    }
    clearTimeout(timer);
    timer = setTimeout(copy, 140);
  };
  const watch = new MutationObserver(refresh);
  const side = (e) => {
    const p = pairs.find(([x]) => x === e.target);
    if (p?.[1]) p[1].scrollLeft = p[0].scrollLeft;
    else ask();
  };
  const resize = () => {
    fit();
    ask();
  };
  addEventListener('scroll', side, { passive: true, capture: true });
  addEventListener('resize', resize, { passive: true });

  function stop() {
    if (stopped) return;
    stopped = true;
    watch.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    removeEventListener('scroll', side, { capture: true });
    removeEventListener('resize', resize);
    clip.remove();
    svg?.remove();
    host.classList.remove('bent');
  }
  refresh();
  return { refresh, stop };
}
