// Widgets de l'écran d'accueil (et de l'écran verrouillé) : la prochaine tenue à porter, ta
// semaine, ton dressing en chiffres, les pièces à ressortir et le prochain achat.
// Une web app ne peut pas créer de widget sur iPhone : on passe par Scriptable, une app gratuite
// qui affiche des widgets écrits en JavaScript. Le script lit /next.json sur ton service ; le
// mot écrit dans « Parameter » choisit le widget.

import { lastWornMap } from './engine.js';
import { colorByName } from './colors.js';
import { addDays, daysBetween, dayKey } from './util.js';

/** Les widgets : le mot à écrire dans « Parameter » (vide pour la prochaine tenue). */
export const WIDGETS = [
  { id: 'tenue', word: '', name: 'Prochaine tenue', line: 'Les photos de la tenue du jour, puis de celle de demain, avec la météo et la note.', icon: 'tshirt', color: '#0a84ff' },
  { id: 'semaine', word: 'semaine', name: 'Ta semaine', line: 'Les photos de tes tenues du lundi au dimanche, et ta série de jours.', icon: 'calendar', color: '#34c759' },
  { id: 'chiffres', word: 'chiffres', name: 'Ton dressing en chiffres', line: 'La part du dressing portée sur 30 jours, tes pièces, ta série et tes favorites.', icon: 'layers', color: '#5e5ce6' },
  { id: 'ressortir', word: 'ressortir', name: 'À ressortir', line: 'Les pièces que tu n’as pas portées depuis longtemps, à remettre en tenue.', icon: 'refresh', color: '#ff9500' },
  { id: 'achat', word: 'achat', name: 'Prochain achat', line: 'Le podium des pièces qui manquent le plus à ton dressing.', icon: 'bag', color: '#ff2d55' },
];

/**
 * Images en plus des widgets. Le service range une image par date ; ces images vont donc à une date
 * qui n'existe pas (l'an 1026 pour la tenue en rang, l'an 3026 pour la semaine, au nom de son
 * lundi) : rien à changer sur le service.
 */
export const widgetSlot = (kind, date) => (kind === 'week' ? '3' : '1') + date.slice(1);

/** Lundi de la semaine d'une date (AAAA-MM-JJ). */
export const mondayOf = (date) => addDays(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7));

/** Pièces pas portées depuis au moins ce nombre de jours : « à ressortir ». */
const SLEEP_DAYS = 14;

/**
 * Tableau de bord des widgets, envoyé à ton service : notes des tenues des 3 dernières semaines,
 * chiffres du profil, pièces à ressortir et podium des achats. Rien d'autre (ni photo ni mesure).
 * notes : { 'AAAA-MM-JJ': note sur 10 } des tenues portées.
 */
export function widgetBoard({ items = [], outfits = [], prof = null, notes = {}, podium = [], season = '', today = dayKey() } = {}) {
  const from = addDays(today, -20);
  const days = {};
  for (const o of outfits) {
    if (o.status !== 'worn' || !o.date || o.date < from || o.date > today) continue;
    const n = notes[o.date];
    days[o.date] = { n: typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : null, t: (o.title || '').slice(0, 60) };
  }
  const s = prof?.stats || {};
  const last = lastWornMap(outfits);
  const sleep = items
    .filter((i) => (i.status || 'active') === 'active' && i.category !== 'accessory')
    .filter((i) => !season || !i.seasons?.length || i.seasons.includes(season))
    .map((i) => {
      const since = last[i.id] || (i.createdAt ? dayKey(new Date(i.createdAt)) : null);
      return { i, since, never: !last[i.id] };
    })
    .filter((x) => x.since && daysBetween(x.since, today) >= SLEEP_DAYS)
    .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0))
    .slice(0, 6)
    .map(({ i, since, never }) => {
      const c = i.colors?.[0];
      const hex = (c?.hex && /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : colorByName(c?.name)?.hex) || null;
      return { name: (i.name || '').slice(0, 60), since, hex, never };
    })
    .filter((x) => x.name);
  const round = (v, k = 100) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * k) / k : null);
  return {
    v: 1,
    date: today,
    days,
    stats: { pieces: s.pieces ?? null, worn: s.worn ?? null, use: round(s.utilization), streak: s.streak ?? null, cpw: round(s.costPerWear), likes: s.likes ?? null },
    fav: (prof?.favorites || []).slice(0, 3).map((f) => ({ name: (f.item?.name || '').slice(0, 60), count: f.count })).filter((f) => f.name),
    sleep,
    buy: (podium || []).slice(0, 3).map((p) => ({ title: (p.title || '').slice(0, 80), note: p.note ?? null, good: p.good ?? null, why: (p.why || '').split('. ')[0].replace(/\.$/, '').slice(0, 160) })).filter((p) => p.title),
  };
}


/** Script Scriptable prêt à coller. Il contient ton lien personnel : à garder pour toi. */
export function widgetScript(nextUrl) {
  return `// Dressing — widgets pour Scriptable (gratuit).
// Sans paramètre : la prochaine tenue. Dans « Parameter », écris semaine, chiffres, ressortir ou
// achat pour un autre widget. Petit, moyen ou grand sur l'écran d'accueil ; rond, rectangulaire
// ou en ligne sur l'écran verrouillé.
// Garde ce script pour toi : il contient ta clé personnelle.
const NEXT = ${JSON.stringify(nextUrl)};

await (${scriptMain.toString()})(NEXT, typeof args !== "undefined" ? args.widgetParameter : null, typeof args !== "undefined" ? args.queryParameters : null);
`;
}

// Le script lui-même : il tourne sur l'iPhone, dans Scriptable (jamais dans l'app).
// Dans un widget, il le dessine ; touché (ou lancé dans Scriptable), il montre la tenue en grand.
/* global ListWidget, Color, Font, Size, SFSymbol, Request, config, Script, URLScheme, WebView, Device */
async function scriptMain(NEXT, PARAM, QUERY) {
  const BASE = NEXT.split('/next.json')[0];
  const KEY = (NEXT.split('k=')[1] || '').split('&')[0];

  // Quel widget ? (le mot écrit dans « Parameter »)
  const word = String(PARAM || (QUERY && QUERY.vue) || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const KIND = /^(semaine|week)/.test(word) ? 'semaine' : /^(chiffre|stat|dressing)/.test(word) ? 'chiffres' : /^(ressort|oubli|placard)/.test(word) ? 'ressortir' : /^(achat|achet|shop|podium)/.test(word) ? 'achat' : 'tenue';

  const fam = config.widgetFamily || 'medium';
  const lock = fam.indexOf('accessory') === 0;

  // Couleurs : sobres, claires ou sombres selon l'iPhone. Les widgets en photos gardent toujours
  // le gris clair des photos studio : une pièce noire s'y voit aussi bien la nuit.
  const STUDIO = !lock && (KIND === 'tenue' || (KIND === 'semaine' && fam === 'medium'));
  const pick = (l, d) => (STUDIO ? l : Color.dynamic(l, d));
  const dyn = (l, d, a) => pick(new Color(l, a == null ? 1 : a), new Color(d, a == null ? 1 : a));
  const INK = dyn('#1d1d1f', '#f5f5f7');
  const INK2 = dyn('#86868b', '#98989d');
  const BG = STUDIO ? new Color('#efefed') : dyn('#ffffff', '#1c1c1e');
  const FILL = pick(new Color('#000000', 0.07), new Color('#ffffff', 0.12));
  const FILL_SOFT = pick(new Color('#000000', 0.035), new Color('#ffffff', 0.06));
  const LINE = pick(new Color('#000000', 0.12), new Color('#ffffff', 0.16));
  const WHITE = Color.white();
  const TINTS = { tenue: ['#0071e3', '#2997ff'], semaine: ['#248a3d', '#30d158'], chiffres: ['#5856d6', '#7d7aff'], ressortir: ['#c93400', '#ff9f0a'], achat: ['#d30f45', '#ff375f'] };
  const ACCENT = dyn(TINTS[KIND][0], TINTS[KIND][1]);
  const ACCENT_SOFT = pick(new Color(TINTS[KIND][0], 0.12), new Color(TINTS[KIND][1], 0.2));
  const SYMBOLS = { clear: 'sun.max.fill', partly: 'cloud.sun.fill', cloudy: 'cloud.fill', fog: 'cloud.fog.fill', drizzle: 'cloud.drizzle.fill', rain: 'cloud.rain.fill', storm: 'cloud.bolt.rain.fill', snow: 'snowflake' };
  const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const noteColor = (n) => (n >= 8 ? dyn('#248a3d', '#30d158') : n >= 6 ? dyn('#0071e3', '#2997ff') : n >= 4 ? dyn('#b25000', '#ff9f0a') : dyn('#d70015', '#ff453a'));
  const noteBg = (n) => (n >= 8 ? '#34c759' : n >= 6 ? '#0a84ff' : n >= 4 ? '#ff9500' : '#ff3b30');
  const round = (s, w) => {
    const f = w === 'semibold' ? Font.semiboldRoundedSystemFont : Font.boldRoundedSystemFont;
    return typeof f === 'function' ? f.call(Font, s) : w === 'semibold' ? Font.semiboldSystemFont(s) : Font.boldSystemFont(s);
  };
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

  // Dates locales AAAA-MM-JJ
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseKey = (k) => {
    const [y, m, j] = k.split('-').map(Number);
    return new Date(y, m - 1, j, 12);
  };
  const addDays = (k, n) => {
    const d = parseKey(k);
    d.setDate(d.getDate() + n);
    return keyOf(d);
  };
  const between = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);
  const TODAY = keyOf(new Date());

  async function getJSON() {
    try {
      const r = new Request(NEXT);
      r.timeoutInterval = 15;
      return await r.loadJSON();
    } catch (e) {
      return null;
    }
  }
  async function getImage(path) {
    if (!path) return null;
    try {
      const r = new Request(BASE + path + '&k=' + encodeURIComponent(KEY));
      r.timeoutInterval = 15;
      return await r.loadImage();
    } catch (e) {
      return null;
    }
  }

  // Images rangées à une date qui n'existe pas (voir widgetSlot dans l'app)
  const slot = (first, k) => first + k.slice(1);
  const lineup = (k, silhouette) => getImage((silhouette ? '/lock.png' : '/widget.jpg') + '?date=' + slot('1', k));
  const weekStrip = (k, silhouette) => getImage((silhouette ? '/lock.png' : '/widget.jpg') + '?date=' + slot('3', k));
  const monday = () => addDays(TODAY, -((parseKey(TODAY).getDay() + 6) % 7));

  // Taille des widgets de cet iPhone : [côté du petit, largeur du moyen, hauteur du grand]
  const SIZE = (() => {
    let sw = 390, sh = 844;
    try {
      const z = Device.screenSize();
      sw = Math.min(z.width, z.height);
      sh = Math.max(z.width, z.height);
    } catch (e) {
      /* taille courante */
    }
    if (sw >= 428) return [170, 364, 382];
    if (sw >= 414) return [169, 360, 379];
    if (sw >= 390) return [158, 338, 354];
    if (sw >= 375 && sh >= 812) return [155, 329, 345];
    if (sw >= 360) return [148, 321, 324];
    return [141, 292, 311];
  })();
  // La plus grande taille de proportion `ratio` (largeur / hauteur) qui tient dans maxW × maxH
  const fitIn = (maxW, maxH, ratio) => (maxW / maxH > ratio ? new Size(Math.floor(maxH * ratio), Math.floor(maxH)) : new Size(Math.floor(maxW), Math.floor(maxW / ratio)));
  function photo(parent, img, size) {
    const r = row(parent);
    r.addSpacer();
    r.addImage(img).imageSize = size;
    r.addSpacer();
    return r;
  }

  // Petites briques de mise en page
  function text(stack, s, font, color, lines, align) {
    const t = stack.addText(String(s));
    t.font = font;
    t.textColor = color;
    if (lines) t.lineLimit = lines;
    t.minimumScaleFactor = 0.75;
    if (align === 'right') t.rightAlignText();
    else if (align === 'center') t.centerAlignText();
    return t;
  }
  function row(parent) {
    const r = parent.addStack();
    r.layoutHorizontally();
    r.centerAlignContent();
    return r;
  }
  function col(parent) {
    const c = parent.addStack();
    c.layoutVertically();
    return c;
  }
  function box(parent, w, h, color, radius) {
    const b = parent.addStack();
    b.size = new Size(w, h);
    if (color) b.backgroundColor = color;
    if (radius != null) b.cornerRadius = radius;
    return b;
  }
  // Une valeur à droite d'une ligne, dans une case fixe : elle n'est jamais coupée par un long nom
  function rightBox(r, width) {
    const b = box(r, width, 0);
    b.layoutHorizontally();
    b.centerAlignContent();
    b.addSpacer();
    return b;
  }
  function centered(b, s, font, color) {
    b.layoutHorizontally();
    b.centerAlignContent();
    b.addSpacer();
    const t = text(b, s, font, color, 1);
    b.addSpacer();
    return t;
  }
  function symbol(stack, name, size, color) {
    const sym = SFSymbol.named(name) || SFSymbol.named('circle.fill');
    sym.applyFont(Font.systemFont(size));
    const i = stack.addImage(sym.image);
    i.imageSize = new Size(size + 3, size + 3);
    i.tintColor = color;
    return i;
  }
  function header(parent, label, right) {
    const r = row(parent);
    text(r, label, Font.semiboldSystemFont(11), ACCENT, 1);
    r.addSpacer();
    if (right) text(r, right, Font.semiboldSystemFont(11), INK2, 1);
    return r;
  }
  function message(w, label, title, line) {
    header(w, label);
    w.addSpacer();
    text(w, title, Font.semiboldSystemFont(15), INK, 3);
    if (line) {
      w.addSpacer(3);
      text(w, line, Font.systemFont(12), INK2, 2);
    }
    w.addSpacer();
  }
  function lockLines(w, top, main, bottom) {
    text(w, top, Font.semiboldSystemFont(11), WHITE, 1);
    text(w, main, Font.boldSystemFont(14), WHITE, 2);
    if (bottom) text(w, bottom, Font.systemFont(11), WHITE, 1);
  }
  function lockCircle(w, big, small) {
    w.addAccessoryWidgetBackground = true;
    const c = w.addStack();
    c.layoutVertically();
    c.centerAlignContent();
    text(c, big, round(18), WHITE, 1, 'center');
    text(c, small, Font.mediumSystemFont(9), WHITE, 1, 'center');
  }
  function weatherRow(stack, d, size) {
    if (d.temp == null && d.max == null) return;
    const r = row(stack);
    r.spacing = 4;
    symbol(r, SYMBOLS[d.sky] || 'cloud.sun.fill', size, INK2);
    text(r, (d.max != null ? d.max : d.temp) + '°', Font.semiboldSystemFont(size), INK);
    if (d.min != null) text(r, d.min + '°', Font.mediumSystemFont(size), INK2);
  }
  function notePill(stack, note, size, label, fill) {
    if (note == null) return;
    const r = row(stack);
    r.spacing = 6;
    const p = r.addStack();
    p.backgroundColor = new Color(noteBg(note), 0.16);
    p.cornerRadius = size;
    p.setPadding(2, 7, 2, 7);
    text(p, fmt(note), Font.boldSystemFont(size), noteColor(note));
    if (label && size >= 12) text(r, label, Font.semiboldSystemFont(size - 1), INK2, 1);
    if (fill) r.addSpacer();
  }

  const d = await getJSON();
  const B = d && d.board && d.board.v ? d.board : null;
  const w = new ListWidget();
  // Toucher le widget rouvre ce script dans Scriptable, qui montre la tenue en grand. (iOS ne
  // laisse pas un widget ouvrir une app web de l'écran d'accueil : un lien ouvrirait Safari, sans
  // tes données.)
  let run = '';
  try {
    run = typeof URLScheme !== 'undefined' ? URLScheme.forRunningScript() : '';
  } catch (e) {
    run = '';
  }
  const app = d && d.appUrl ? String(d.appUrl).split('#')[0] : '';
  const HASH = { tenue: '', semaine: '#profile', chiffres: '#profile', ressortir: '#wardrobe', achat: '#shop' };
  if (run) w.url = run + (run.indexOf('?') >= 0 ? '&' : '?') + 'vue=' + KIND;
  else if (app) w.url = app + HASH[KIND];
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  if (!lock) {
    w.backgroundColor = BG;
    w.setPadding(fam === 'small' ? 14 : 16, 16, fam === 'small' ? 14 : 16, 16);
  }

  /* ---------- Prochaine tenue ---------- */
  async function drawTenue() {
    const when = !d ? 'DRESSING' : d.when === 'today' ? "AUJOURD'HUI" : 'DEMAIN';
    const ready = d && d.ready && d.title;
    if (fam === 'accessoryInline') {
      text(w, ready ? (d.when === 'today' ? 'Aujourd’hui' : 'Demain') + ' · ' + d.title + (d.note != null ? ' · ' + fmt(d.note) : '') : 'Ouvre Dressing', Font.systemFont(12), WHITE);
      return;
    }
    const temp = d ? (d.max != null ? d.max : d.temp) : null;
    const line = (d && d.when === 'today' ? 'Aujourd’hui' : 'Demain') + (temp != null ? ' · ' + temp + '°' : '');
    // sur l'écran verrouillé, l'iPhone affiche les widgets sans couleur : la tenue y est une
    // silhouette blanche (préparée par l'app)
    if (fam === 'accessoryRectangular' && ready && d.lock) {
      const flat = await lineup(d.date, true);
      if (flat) {
        w.setPadding(0, 0, 0, 0);
        photo(w, flat, fitIn(156, 54, 480 / 168));
        w.addSpacer(2);
        const r = row(w);
        r.setPadding(0, 5, 0, 5);
        text(r, line, Font.semiboldSystemFont(11), WHITE, 1);
        r.addSpacer();
        if (d.note != null) text(r, fmt(d.note), Font.boldSystemFont(11), WHITE, 1);
        return;
      }
    }
    const sil = lock && ready ? await getImage(d.lock) : null;
    if (fam === 'accessoryCircular') {
      if (!sil) return lockCircle(w, ready && d.note != null ? fmt(d.note) : '–', d && d.when === 'today' ? 'auj.' : 'dem.');
      w.addAccessoryWidgetBackground = true;
      const c = w.addStack();
      c.layoutVertically();
      c.centerAlignContent();
      const i = c.addImage(sil);
      i.imageSize = new Size(40, 40);
      if (d.note != null) text(c, fmt(d.note), round(11), WHITE, 1, 'center');
      return;
    }
    if (fam === 'accessoryRectangular') {
      if (!sil) return lockLines(w, when + (ready && d.note != null ? '  ' + fmt(d.note) + '/10' : ''), ready ? d.title : 'Ouvre Dressing pour préparer ta tenue', ready ? (d.pieces || []).slice(0, 3).join(' · ') : '');
      const r = row(w);
      const i = r.addImage(sil);
      i.imageSize = new Size(58, 58);
      r.addSpacer(6);
      const c = col(r);
      text(c, when + (d.note != null ? '  ' + fmt(d.note) + '/10' : ''), Font.semiboldSystemFont(11), WHITE, 1);
      text(c, d.title, Font.boldSystemFont(14), WHITE, 2);
      if ((d.pieces || []).length) text(c, d.pieces.slice(0, 2).join(' · '), Font.systemFont(11), WHITE, 1);
      r.addSpacer();
      return;
    }
    if (!ready) return message(w, when, 'Ouvre Dressing pour préparer ta prochaine tenue');
    // la photo d'abord : pièces côte à côte sur le widget moyen, tenue composée sur les autres ;
    // une seule petite ligne en dessous
    const wide = fam === 'medium' && d.image ? await lineup(d.date) : null;
    const img = wide || (await getImage(d.image));
    const big = fam === 'large';
    const side = fam === 'small' ? 12 : 14;
    const top = big ? 14 : 10;
    const bottom = big ? 16 : 11;
    const cap = big ? 15 : fam === 'small' ? 12 : 13;
    w.setPadding(top, side, bottom, side);
    if (img) {
      const h = (big ? SIZE[2] : SIZE[0]) - top - bottom - Math.ceil(cap * 1.25) - 5;
      photo(w, img, fitIn((fam === 'small' ? SIZE[0] : SIZE[1]) - side * 2, h, wide ? 1320 / 480 : 1));
      w.addSpacer();
    } else {
      w.addSpacer();
      text(w, d.title, Font.boldSystemFont(big ? 24 : 17), INK, 2);
      w.addSpacer(4);
      text(w, (d.pieces || []).join(' · '), Font.systemFont(12), INK2, big ? 5 : 2);
      w.addSpacer();
    }
    const r = row(w);
    text(r, line, Font.semiboldSystemFont(cap), INK, 1);
    r.addSpacer();
    if (d.note != null) text(r, fmt(d.note), Font.boldSystemFont(cap), noteColor(d.note), 1);
  }

  /* ---------- Ta semaine ---------- */
  function week() {
    const days = B.days || {};
    const mon = monday();
    const L = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    const N = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    const list = [];
    for (let i = 0; i < 7; i++) {
      const k = addDays(mon, i);
      const x = days[k];
      list.push({ k, letter: L[i], short: N[i] + ' ' + Number(k.slice(8)), worn: !!x, note: x && typeof x.n === 'number' ? x.n : null, title: x ? x.t : '', today: k === TODAY, future: k > TODAY });
    }
    let streak = 0;
    let k = days[TODAY] ? TODAY : addDays(TODAY, -1);
    while (days[k]) {
      streak++;
      k = addDays(k, -1);
    }
    if (streak >= 20 && B.stats && B.stats.streak > streak) streak = B.stats.streak;
    const worn = list.filter((x) => x.worn);
    const notes = worn.filter((x) => x.note != null).map((x) => x.note);
    const avg = notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null;
    const sum = !worn.length ? 'Aucune tenue portée cette semaine' : plural(worn.length, 'tenue', 'tenues') + ' cette semaine' + (avg != null ? ' · moyenne ' + fmt(avg) + '/10' : '');
    return { list, streak, count: worn.length, avg, sum };
  }
  function dayDot(parent, x, size) {
    const b = box(parent, size, size, null, size / 2);
    if (lock) {
      b.backgroundColor = new Color('#ffffff', x.worn ? 1 : x.future ? 0.15 : 0.35);
      if (x.today && !x.worn) {
        b.backgroundColor = new Color('#ffffff', 0);
        b.borderColor = WHITE;
        b.borderWidth = 1.5;
      }
      return b;
    }
    b.backgroundColor = x.worn ? (x.note != null ? new Color(noteBg(x.note)) : INK2) : x.future ? FILL_SOFT : FILL;
    if (x.today && !x.worn) {
      b.borderColor = ACCENT;
      b.borderWidth = 1.5;
    }
    return b;
  }
  // Une lettre par jour, sous les photos ; aujourd'hui est mis en avant
  function weekLetters(parent, wk, width, size) {
    const r = row(parent);
    r.addSpacer();
    wk.list.forEach((x) => {
      const cell = box(r, width, size + 6);
      cell.layoutHorizontally();
      cell.centerAlignContent();
      cell.addSpacer();
      const b = box(cell, size + 6, size + 6, x.today && !lock ? INK : null, (size + 6) / 2);
      const t = centered(b, x.letter, x.today ? Font.boldSystemFont(size) : Font.semiboldSystemFont(size), lock ? WHITE : x.today ? BG : INK2);
      if (lock && !x.today) t.textOpacity = 0.6;
      cell.addSpacer();
    });
    r.addSpacer();
  }
  async function drawSemaine() {
    if (!B) return lock ? lockLines(w, 'SEMAINE', 'Ouvre Dressing') : message(w, 'TA SEMAINE', 'Ouvre Dressing pour remplir ce widget', 'Il montre tes tenues de la semaine et leur note.');
    const wk = week();
    if (fam === 'accessoryInline') return text(w, (wk.streak ? 'Série ' + wk.streak + ' j · ' : '') + plural(wk.count, 'tenue', 'tenues') + ' cette semaine', Font.systemFont(12), WHITE);
    if (fam === 'accessoryCircular') return wk.streak ? lockCircle(w, String(wk.streak), wk.streak > 1 ? 'jours' : 'jour') : lockCircle(w, String(wk.count), 'tenues');
    const strip = fam === 'medium' ? await weekStrip(monday()) : fam === 'accessoryRectangular' ? await weekStrip(monday(), true) : null;
    if (strip && lock) {
      w.setPadding(0, 0, 0, 0);
      const r = row(w);
      r.setPadding(0, 5, 0, 5);
      text(r, 'Ta semaine', Font.semiboldSystemFont(11), WHITE, 1);
      r.addSpacer();
      if (wk.streak > 1) text(r, 'Série ' + wk.streak + ' j', Font.semiboldSystemFont(11), WHITE, 1);
      w.addSpacer(1);
      photo(w, strip, new Size(154, 43));
      weekLetters(w, wk, 22, 8);
      return;
    }
    if (strip) {
      const c = Math.floor((SIZE[1] - 22) / 7);
      w.setPadding(12, 11, 9, 11);
      const r = row(w);
      r.setPadding(0, 5, 0, 5);
      text(r, 'Ta semaine', Font.semiboldSystemFont(13), INK, 1);
      r.addSpacer();
      const right = wk.streak > 1 ? 'Série ' + wk.streak + ' j' : wk.avg != null ? fmt(wk.avg) + '/10' : '';
      if (right) text(r, right, Font.semiboldSystemFont(13), INK2, 1);
      w.addSpacer();
      photo(w, strip, new Size(c * 7, Math.round((c * 7 * 356) / 1260)));
      w.addSpacer(2);
      weekLetters(w, wk, c, 11);
      return;
    }
    if (fam === 'accessoryRectangular') {
      text(w, 'SEMAINE · ' + plural(wk.count, 'tenue', 'tenues'), Font.semiboldSystemFont(11), WHITE, 1);
      w.addSpacer(4);
      const r = row(w);
      wk.list.forEach((x, i) => {
        dayDot(r, x, 11);
        if (i < 6) r.addSpacer(6);
      });
      r.addSpacer();
      w.addSpacer(4);
      text(w, wk.streak ? 'Série de ' + plural(wk.streak, 'jour', 'jours') : wk.avg != null ? 'Moyenne ' + fmt(wk.avg) + '/10' : 'Porte une tenue pour lancer ta série', Font.systemFont(11), WHITE, 1);
      return;
    }
    if (fam === 'small') {
      header(w, 'SEMAINE');
      w.addSpacer();
      const hero = row(w);
      hero.bottomAlignContent();
      const big = wk.streak || wk.count;
      text(hero, String(big), round(40), INK, 1);
      hero.addSpacer(5);
      const unit = col(hero);
      text(unit, wk.streak ? (wk.streak > 1 ? 'jours' : 'jour') : big > 1 ? 'tenues' : 'tenue', Font.semiboldSystemFont(14), INK2, 1);
      unit.addSpacer(7);
      hero.addSpacer();
      text(w, wk.streak ? 'de série' : 'cette semaine', Font.mediumSystemFont(13), INK2, 1);
      w.addSpacer();
      const r = row(w);
      wk.list.forEach((x, i) => {
        const c = col(r);
        c.centerAlignContent();
        dayDot(c, x, 12);
        c.addSpacer(3);
        text(c, x.letter, Font.semiboldSystemFont(9), x.today ? ACCENT : INK2, 1);
        if (i < 6) r.addSpacer();
      });
      return;
    }
    header(w, fam === 'large' ? 'TA SEMAINE' : 'TA SEMAINE', wk.streak ? 'Série ' + wk.streak + ' j' : '');
    if (fam === 'large') {
      w.addSpacer(10);
      wk.list.forEach((x) => {
        const r = row(w);
        r.size = new Size(0, 33);
        const lbl = box(r, 58, 0);
        lbl.layoutHorizontally();
        text(lbl, x.short, Font.semiboldSystemFont(13), x.today ? ACCENT : INK2, 1);
        lbl.addSpacer();
        dayDot(r, x, 8);
        r.addSpacer(10);
        const t = text(r, x.worn ? x.title || 'Tenue portée' : x.today ? 'Pas encore portée' : x.future ? 'À venir' : 'Rien de noté', Font.mediumSystemFont(14), x.worn ? INK : INK2, 1);
        if (x.future) t.textOpacity = 0.6;
        r.addSpacer();
        const nb = rightBox(r, 46);
        if (x.note != null) notePill(nb, x.note, 12);
      });
      w.addSpacer();
      text(w, wk.sum, Font.mediumSystemFont(12), INK2, 1);
      return;
    }
    w.addSpacer();
    const r = row(w);
    wk.list.forEach((x, i) => {
      const c = col(r);
      c.centerAlignContent();
      text(c, x.letter, Font.semiboldSystemFont(11), x.today ? ACCENT : INK2, 1);
      c.addSpacer(5);
      const b = box(c, 36, 36, null, 18);
      if (x.worn && x.note != null) {
        b.backgroundColor = new Color(noteBg(x.note), 0.16);
        centered(b, fmt(x.note), round(13, 'semibold'), noteColor(x.note));
      } else if (x.worn) {
        b.backgroundColor = FILL;
        b.layoutHorizontally();
        b.centerAlignContent();
        b.addSpacer();
        symbol(b, 'checkmark', 11, INK2);
        b.addSpacer();
      } else b.backgroundColor = x.future ? FILL_SOFT : FILL;
      if (x.today && !x.worn) {
        b.borderColor = ACCENT;
        b.borderWidth = 1.5;
      }
      if (i < 6) r.addSpacer();
    });
    w.addSpacer();
    text(w, wk.sum, Font.mediumSystemFont(12), INK2, 1);
  }

  /* ---------- Ton dressing en chiffres ---------- */
  function bar(parent, width, ratio, h) {
    const holder = row(parent);
    const t = box(holder, width, h, FILL, h / 2);
    holder.addSpacer();
    t.layoutHorizontally();
    const v = Math.max(0, Math.min(1, ratio || 0));
    if (v > 0) box(t, Math.max(h, Math.round(width * v)), h, ACCENT, h / 2);
    t.addSpacer();
  }
  function drawChiffres() {
    const s = (B && B.stats) || {};
    if (!B || s.pieces == null) return lock ? lockLines(w, 'DRESSING', 'Ouvre Dressing') : message(w, 'TON DRESSING', 'Ouvre Dressing pour remplir ce widget', 'Il montre la part de ton dressing que tu portes vraiment.');
    const pct = Math.round((s.use || 0) * 100) + ' %';
    const streak = s.streak || 0;
    if (fam === 'accessoryInline') return text(w, pct + ' du dressing porté · ' + plural(s.pieces, 'pièce', 'pièces'), Font.systemFont(12), WHITE);
    if (fam === 'accessoryCircular') return lockCircle(w, Math.round((s.use || 0) * 100) + '%', 'porté');
    if (fam === 'accessoryRectangular') return lockLines(w, 'DRESSING', pct + ' porté sur 30 jours', plural(s.pieces, 'pièce', 'pièces') + (streak ? ' · série ' + streak + ' j' : ''));
    if (fam === 'small') {
      header(w, 'DRESSING');
      w.addSpacer();
      text(w, pct, round(38), INK, 1);
      text(w, 'porté sur 30 jours', Font.mediumSystemFont(12), INK2, 1);
      w.addSpacer(10);
      bar(w, 112, s.use, 6);
      w.addSpacer();
      text(w, plural(s.pieces, 'pièce', 'pièces') + (streak ? ' · série ' + streak + ' j' : ''), Font.mediumSystemFont(12), INK2, 1);
      return;
    }
    const stats = [
      [String(s.pieces), s.pieces > 1 ? 'pièces' : 'pièce'],
      [String(s.worn || 0), (s.worn || 0) > 1 ? 'tenues portées' : 'tenue portée'],
      [streak + ' j', 'de série'],
    ];
    header(w, 'TON DRESSING');
    if (fam === 'large') {
      w.addSpacer(6);
      text(w, pct, round(44), INK, 1);
      text(w, 'du dressing porté sur 30 jours', Font.mediumSystemFont(13), INK2, 1);
      w.addSpacer(10);
      bar(w, 288, s.use, 8);
      w.addSpacer(14);
      const g = row(w);
      stats.forEach(([v, l], i) => {
        const t = box(g, 90, 56, FILL, 14);
        t.layoutHorizontally();
        t.centerAlignContent();
        t.setPadding(8, 10, 8, 10);
        const c = col(t);
        text(c, v, round(19, 'semibold'), INK, 1);
        text(c, l, Font.mediumSystemFont(11), INK2, 1);
        t.addSpacer();
        if (i < 2) g.addSpacer(9);
      });
      g.addSpacer();
      w.addSpacer(14);
      const fav = B.fav || [];
      if (fav.length) {
        text(w, 'TES FAVORITES', Font.semiboldSystemFont(11), INK2, 1);
        w.addSpacer(4);
        fav.forEach((f) => {
          const r = row(w);
          r.size = new Size(0, 22);
          text(r, f.name, Font.mediumSystemFont(14), INK, 1);
          r.addSpacer();
          text(rightBox(r, 52), f.count + ' fois', Font.mediumSystemFont(13), INK2, 1);
        });
      } else if (s.cpw != null) text(w, 'Coût moyen par port : ' + fmt(s.cpw) + ' €', Font.mediumSystemFont(13), INK2, 1);
      w.addSpacer();
      return;
    }
    w.addSpacer();
    const r = row(w);
    const left = col(r);
    text(left, pct, round(40), INK, 1);
    text(left, 'porté sur 30 jours', Font.mediumSystemFont(12), INK2, 1);
    left.addSpacer(10);
    bar(left, 128, s.use, 6);
    r.addSpacer();
    const rcol = col(r);
    rcol.spacing = 7;
    stats.forEach(([v, l]) => {
      const x = row(rcol);
      const vb = box(x, 46, 0);
      vb.layoutHorizontally();
      vb.addSpacer();
      text(vb, v, round(16, 'semibold'), INK, 1);
      x.addSpacer(8);
      text(x, l, Font.mediumSystemFont(12), INK2, 1);
    });
    w.addSpacer();
  }

  /* ---------- À ressortir ---------- */
  function swatch(parent, hex, size) {
    const b = box(parent, size, size, hex ? new Color(hex) : FILL, size / 2);
    b.borderColor = LINE;
    b.borderWidth = 1;
    return b;
  }
  const placard = (x) => (x.never ? 'Jamais en tenue' : 'Au placard depuis ' + plural(between(x.since, TODAY), 'jour', 'jours'));
  const daysShort = (x) => (x.never ? 'jamais' : between(x.since, TODAY) + ' j');
  function drawRessortir() {
    if (!B) return lock ? lockLines(w, 'À RESSORTIR', 'Ouvre Dressing') : message(w, 'À RESSORTIR', 'Ouvre Dressing pour remplir ce widget', 'Il montre les pièces que tu as oubliées.');
    const list = (B.sleep || []).filter((x) => x.since && between(x.since, TODAY) >= 14);
    if (!list.length) {
      if (lock) return fam === 'accessoryCircular' ? lockCircle(w, '0', 'oubli') : text(w, 'Tout ton dressing tourne', Font.systemFont(12), WHITE, 1);
      header(w, 'À RESSORTIR');
      w.addSpacer();
      const ok = row(w);
      symbol(ok, 'checkmark.circle.fill', 22, ACCENT);
      ok.addSpacer();
      w.addSpacer(6);
      text(w, 'Tout ton dressing tourne', Font.semiboldSystemFont(15), INK, 2);
      text(w, 'Aucune pièce au placard depuis 2 semaines', Font.systemFont(12), INK2, 2);
      w.addSpacer();
      return;
    }
    const x = list[0];
    if (fam === 'accessoryInline') return text(w, 'À ressortir : ' + x.name + ' · ' + daysShort(x), Font.systemFont(12), WHITE);
    if (fam === 'accessoryCircular') return lockCircle(w, x.never ? '–' : String(between(x.since, TODAY)), x.never ? 'jamais' : 'jours');
    if (fam === 'accessoryRectangular') return lockLines(w, 'À RESSORTIR', x.name, placard(x));
    if (fam === 'small') {
      header(w, 'À RESSORTIR');
      w.addSpacer();
      const sw = row(w);
      swatch(sw, x.hex, 28);
      sw.addSpacer();
      w.addSpacer(8);
      text(w, x.name, Font.boldSystemFont(15), INK, 2);
      w.addSpacer(2);
      text(w, placard(x), Font.systemFont(12), INK2, 2);
      return;
    }
    header(w, 'À RESSORTIR', list.length > (fam === 'large' ? 5 : 3) ? plural(list.length, 'pièce', 'pièces') : '');
    if (fam === 'large') {
      w.addSpacer(12);
      list.slice(0, 5).forEach((it, i) => {
        const r = row(w);
        swatch(r, it.hex, 26);
        r.addSpacer(12);
        const c = col(r);
        text(c, it.name, Font.semiboldSystemFont(15), INK, 1);
        text(c, placard(it), Font.systemFont(12), INK2, 1);
        r.addSpacer();
        if (i < 4) w.addSpacer(12);
      });
      w.addSpacer();
      return;
    }
    w.addSpacer();
    list.slice(0, 3).forEach((it, i) => {
      const r = row(w);
      swatch(r, it.hex, 18);
      r.addSpacer(10);
      text(r, it.name, Font.semiboldSystemFont(14), INK, 1);
      r.addSpacer();
      text(rightBox(r, 52), daysShort(it), Font.mediumSystemFont(13), INK2, 1);
      if (i < 2) w.addSpacer(9);
    });
    w.addSpacer();
  }

  /* ---------- Prochain achat ---------- */
  function prio(parent, note, size) {
    if (note == null) return;
    const p = parent.addStack();
    p.backgroundColor = ACCENT_SOFT;
    p.cornerRadius = size;
    p.setPadding(2, 7, 2, 7);
    text(p, fmt(note) + '/10', Font.boldSystemFont(size), ACCENT, 1);
  }
  const goes = (x) => (x.good ? 'Va avec ' + plural(x.good, 'pièce', 'pièces') : x.why || '');
  function drawAchat() {
    if (!B) return lock ? lockLines(w, 'À ACHETER', 'Ouvre Dressing') : message(w, 'À ACHETER', 'Ouvre Dressing pour remplir ce widget', 'Il montre les pièces qui manquent le plus.');
    const list = B.buy || [];
    if (!list.length) {
      if (lock) return text(w, 'Rien ne manque à ton dressing', Font.systemFont(12), WHITE, 1);
      return message(w, 'À ACHETER', 'Rien ne manque à ton dressing', 'Le podium se remplit quand une pièce peut vraiment t’aider.');
    }
    const x = list[0];
    if (fam === 'accessoryInline') return text(w, 'À acheter : ' + x.title, Font.systemFont(12), WHITE);
    if (fam === 'accessoryCircular') return lockCircle(w, x.note != null ? fmt(x.note) : '1', 'priorité');
    if (fam === 'accessoryRectangular') return lockLines(w, 'À ACHETER' + (x.note != null ? '  ' + fmt(x.note) + '/10' : ''), x.title, goes(x));
    if (fam === 'small') {
      header(w, 'À ACHETER');
      w.addSpacer();
      text(w, x.title, Font.boldSystemFont(16), INK, 3);
      w.addSpacer(6);
      const pr = row(w);
      prio(pr, x.note, 11);
      pr.addSpacer();
      w.addSpacer();
      if (x.good) text(w, goes(x), Font.mediumSystemFont(11), INK2, 1);
      return;
    }
    header(w, fam === 'large' ? 'LE PODIUM DE TES ACHATS' : 'À ACHETER');
    w.addSpacer(fam === 'large' ? 14 : 0);
    if (fam !== 'large') w.addSpacer();
    list.slice(0, 3).forEach((it, i) => {
      const r = row(w);
      if (fam === 'large') r.topAlignContent();
      const n = box(r, 24, 24, ACCENT_SOFT, 12);
      centered(n, String(i + 1), round(13), ACCENT);
      r.addSpacer(12);
      const c = col(r);
      text(c, it.title, Font.semiboldSystemFont(fam === 'large' ? 16 : 14), INK, 1);
      const line = fam === 'large' ? it.why || goes(it) : goes(it);
      if (line) {
        c.addSpacer(1);
        text(c, line, Font.systemFont(fam === 'large' ? 12 : 11), INK2, fam === 'large' ? 2 : 1);
      }
      if (fam === 'large' && it.why && it.good) text(c, goes(it), Font.mediumSystemFont(12), ACCENT, 1);
      r.addSpacer();
      if (it.note != null) text(rightBox(r, 34), fmt(it.note), round(15, 'semibold'), ACCENT, 1);
      if (i < Math.min(3, list.length) - 1) w.addSpacer(fam === 'large' ? 16 : 8);
    });
    w.addSpacer();
    if (fam === 'large') text(w, 'Note sur 10 : à quel point la pièce manque à ton dressing', Font.systemFont(11), INK2, 2);
  }

  /* ---------- La tenue en grand (quand on touche un widget) ---------- */
  async function dataUri(path, type) {
    if (!path) return '';
    try {
      const r = new Request(BASE + path + '&k=' + encodeURIComponent(KEY));
      r.timeoutInterval = 15;
      const data = await r.load();
      return 'data:' + type + ';base64,' + data.toBase64String();
    } catch (e) {
      return '';
    }
  }
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const tone = (n) => (n >= 8 ? 'g' : n >= 6 ? 'b' : n >= 4 ? 'o' : 'r');
  async function showPage() {
    const ready = d && d.ready && d.title;
    let when = !d ? 'Dressing' : d.when === 'today' ? 'Aujourd’hui' : 'Demain';
    try {
      if (d && d.date) when += ' · ' + parseKey(d.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    } catch (e) {
      /* date simple */
    }
    const img = ready ? await dataUri(d.image, 'image/jpeg') : '';
    const parts = [];
    parts.push('<section id="tenue"><div class="eyebrow">' + esc(when) + '</div>');
    if (!d) parts.push('<h1>Pas de connexion</h1><p class="sub">Réessaie dans un instant.</p>');
    else if (!ready) parts.push('<h1>Ouvre Dressing pour préparer ta prochaine tenue</h1>');
    else {
      parts.push('<h1>' + esc(d.title) + '</h1><div class="meta">');
      if (d.note != null) parts.push('<span class="pill ' + tone(d.note) + '">' + fmt(d.note) + '/10</span>');
      if (d.verdict) parts.push('<span>' + esc(d.verdict) + '</span>');
      if (d.max != null || d.temp != null) parts.push('<span>· ' + esc(d.wx ? d.wx + ', ' : '') + (d.max != null ? d.max : d.temp) + '°' + (d.min != null ? ' / ' + d.min + '°' : '') + '</span>');
      parts.push('</div>');
      if (img) parts.push('<div class="card hero"><img src="' + img + '" alt=""></div>');
      if ((d.pieces || []).length) parts.push('<h2>Les pièces</h2><ul class="card">' + d.pieces.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul>');
      if ((d.tips || []).length) parts.push('<h2>Pour bien la porter</h2><ul class="card">' + d.tips.map((t) => '<li class="row"><span class="tick">✓</span><span class="grow">' + esc(t) + '</span></li>').join('') + '</ul>');
    }
    parts.push('</section>');
    if (B) {
      const wk = week();
      parts.push('<section id="semaine"><h2>Ta semaine' + (wk.streak ? ' <span class="right">Série ' + wk.streak + ' j</span>' : '') + '</h2>');
      const strip = await dataUri('/widget.jpg?date=' + slot('3', monday()), 'image/jpeg');
      if (strip) parts.push('<div class="card hero strip"><img src="' + strip + '" alt=""></div>');
      parts.push('<div class="card"><div class="week">');
      for (const x of wk.list) parts.push('<div class="day' + (x.today ? ' today' : '') + '">' + x.letter + '<span class="dot ' + (x.note != null ? tone(x.note) : x.worn ? 'w' : x.future ? 'f' : '') + '">' + (x.note != null ? fmt(x.note) : x.worn ? '✓' : '') + '</span></div>');
      parts.push('</div><p class="sub">' + esc(wk.sum) + '</p></div></section>');
      const s = B.stats || {};
      if (s.pieces != null) {
        const pct = Math.round((s.use || 0) * 100);
        parts.push('<section id="chiffres"><h2>Ton dressing</h2><div class="card"><div class="big">' + pct + ' %</div><div class="sub">du dressing porté sur 30 jours</div><div class="bar"><i style="width:' + pct + '%"></i></div><div class="stats"><div><b>' + s.pieces + '</b><span>' + (s.pieces > 1 ? 'pièces' : 'pièce') + '</span></div><div><b>' + (s.worn || 0) + '</b><span>' + ((s.worn || 0) > 1 ? 'tenues portées' : 'tenue portée') + '</span></div><div><b>' + (s.streak || 0) + ' j</b><span>de série</span></div></div>');
        if ((B.fav || []).length) parts.push('<ul class="fav">' + B.fav.map((f) => '<li class="row"><span class="grow">' + esc(f.name) + '</span><span class="num">' + f.count + ' fois</span></li>').join('') + '</ul>');
        parts.push('</div></section>');
      }
      const sl = (B.sleep || []).filter((x) => x.since && between(x.since, TODAY) >= 14);
      parts.push('<section id="ressortir"><h2>À ressortir</h2><ul class="card">' + (sl.length ? sl.map((x) => '<li class="row"><span class="sw" style="background:' + esc(x.hex || 'transparent') + '"></span><span class="grow">' + esc(x.name) + '<span class="sub block">' + esc(placard(x)) + '</span></span></li>').join('') : '<li>Tout ton dressing tourne : aucune pièce au placard depuis 2 semaines.</li>') + '</ul></section>');
      const by = B.buy || [];
      if (by.length) parts.push('<section id="achat"><h2>À acheter</h2><ul class="card">' + by.map((x, i) => '<li class="row"><span class="rank">' + (i + 1) + '</span><span class="grow">' + esc(x.title) + '<span class="sub block">' + esc(goes(x)) + '</span></span><span class="num">' + (x.note != null ? fmt(x.note) + '/10' : '') + '</span></li>').join('') + '</ul></section>');
    }
    parts.push('<p class="foot">Pour changer de tenue ou la marquer portée, ouvre Dressing depuis ton écran d’accueil.</p>');
    const css = ':root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--ink:#1d1d1f;--ink2:#86868b;--sep:rgba(60,60,67,.18);--fill:rgba(120,120,128,.12);--accent:#0071e3}' +
      '@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--ink:#f5f5f7;--ink2:#98989d;--sep:rgba(84,84,88,.6);--fill:rgba(120,120,128,.24);--accent:#2997ff}}' +
      '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.35 -apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased;padding:22px 16px 40px}' +
      '.eyebrow{font-size:13px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;color:var(--accent)}h1{font-size:30px;line-height:1.12;margin:6px 0 10px;letter-spacing:-.02em}' +
      '.meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:var(--ink2);font-size:15px}.pill{font-weight:700;border-radius:999px;padding:2px 10px}' +
      '.card{background:var(--card);border-radius:22px;padding:14px 16px;margin:12px 0 0;list-style:none}.hero{padding:0;overflow:hidden}.hero img{width:100%;display:block}.strip{background:#efefed;padding:12px 6px 6px}' +
      'h2{display:flex;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.02em;color:var(--ink2);margin:26px 4px 0}h2 .right{margin-left:auto;text-transform:none;font-weight:500}' +
      'li{padding:11px 0;border-top:.5px solid var(--sep)}li:first-child{border-top:0;padding-top:2px}li:last-child{padding-bottom:2px}' +
      '.row{display:flex;align-items:center;gap:12px}.grow{flex:1;min-width:0}.sub{font-size:13px;color:var(--ink2);margin:8px 0 0}.block{display:block;margin:2px 0 0}.num{color:var(--ink2);font-size:15px;font-variant-numeric:tabular-nums}.tick{color:var(--accent);font-weight:700}' +
      '.week{display:flex;justify-content:space-between}.day{display:grid;justify-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--ink2)}.day.today{color:var(--accent)}' +
      '.dot{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;background:var(--fill)}.dot.f{opacity:.5}.today .dot{box-shadow:inset 0 0 0 2px var(--accent)}' +
      '.g{color:#248a3d;background:rgba(52,199,89,.16)}.b{color:#0071e3;background:rgba(10,132,255,.16)}.o{color:#b25000;background:rgba(255,149,0,.16)}.r{color:#d70015;background:rgba(255,59,48,.16)}' +
      '@media (prefers-color-scheme:dark){.g{color:#30d158}.b{color:#2997ff}.o{color:#ff9f0a}.r{color:#ff453a}}' +
      '.big{font-size:44px;font-weight:700;letter-spacing:-.02em;line-height:1.05}.bar{height:8px;border-radius:4px;background:var(--fill);margin:12px 0 14px;overflow:hidden}.bar i{display:block;height:100%;background:#5856d6;border-radius:4px}' +
      '.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.stats div{background:var(--fill);border-radius:14px;padding:10px 12px}.stats b{display:block;font-size:20px}.stats span{font-size:12px;color:var(--ink2)}.fav{margin:12px 0 0;padding:0}' +
      '.sw{width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(128,128,128,.4);flex:none}.rank{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;color:#d30f45;background:rgba(211,15,69,.12);flex:none}' +
      '.foot{font-size:13px;color:var(--ink2);text-align:center;margin:30px 12px 0}';
    const go = KIND === 'tenue' ? '' : '<script>var t=document.getElementById(' + JSON.stringify(KIND) + ');if(t)t.scrollIntoView();</script>';
    const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>' + css + '</style></head><body>' + parts.join('') + go + '</body></html>';
    const wv = new WebView();
    await wv.loadHTML(html);
    await wv.present(false);
  }

  if (!config.runsInWidget && typeof WebView !== 'undefined') {
    await showPage();
    Script.complete();
    return;
  }

  if (KIND === 'semaine') await drawSemaine();
  else if (KIND === 'chiffres') drawChiffres();
  else if (KIND === 'ressortir') drawRessortir();
  else if (KIND === 'achat') drawAchat();
  else await drawTenue();

  Script.setWidget(w);
  if (!config.runsInWidget) {
    if (fam === 'small') await w.presentSmall();
    else if (fam === 'large') await w.presentLarge();
    else await w.presentMedium();
  }
  Script.complete();
}
