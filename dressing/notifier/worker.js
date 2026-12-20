// Dressing — service de notifications (Cloudflare Worker, offre gratuite).
// • Envoie chaque matin, à ton heure de réveil, une notification avec la météo.
// • Relaie ton agenda iCal (lu par l'app pour deviner l'occasion du jour).
// • Garde l'image de ta tenue du jour (envoyée par l'app) pour une notification Raccourcis
//   avec l'image : /outfit.jpg?k=<clé> (et le texte : /outfit.txt?k=<clé>).
// • Sert la prochaine tenue à porter au widget de l'écran d'accueil (app gratuite Scriptable) :
//   /next.json?k=<clé>, /widget.jpg?k=<clé>&date=AAAA-MM-JJ et /lock.png (la silhouette pour
//   l'écran verrouillé). /next.json porte aussi le
//   tableau de bord des autres widgets (semaine, chiffres, pièces à ressortir, achats).
// Un seul appareil peut s'y abonner : il est protégé par une clé générée par l'app.
// Aucune dépendance : chiffrement Web Push (RFC 8291) et signature VAPID (RFC 8292) avec WebCrypto.

const enc = new TextEncoder();

/* ---------------- Utilitaires ---------------- */

export function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob((str + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts) {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

async function sha256Hex(s) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------------- Chiffrement Web Push (RFC 8291, aes128gcm) ---------------- */

export async function encryptPayload(plaintext, p256dh, auth, { salt, serverKeys } = {}) {
  const uaPublic = typeof p256dh === 'string' ? b64urlDecode(p256dh) : p256dh;
  const authSecret = typeof auth === 'string' ? b64urlDecode(auth) : auth;
  salt ||= crypto.getRandomValues(new Uint8Array(16));
  serverKeys ||= await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeys.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, serverKeys.privateKey, 256));
  const prkKey = await hmac(authSecret, ecdhSecret);
  const keyInfo = concat(enc.encode('WebPush: info'), [0], uaPublic, asPublic);
  const ikm = await hmac(prkKey, concat(keyInfo, [1]));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm'), [0, 1]))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce'), [0, 1]))).slice(0, 12);
  const record = concat(typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext, [2]);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, record));
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/* ---------------- VAPID (RFC 8292) ---------------- */

async function getVapid(env) {
  let v = await env.DRESSING.get('vapid', 'json');
  if (!v) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = {
      privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
      publicKey: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    };
    await env.DRESSING.put('vapid', JSON.stringify(v));
  }
  return v;
}

export async function vapidJWT(claims, privateJwk) {
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(enc.encode(JSON.stringify(claims)));
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

async function sendPush(env, state, message) {
  const sub = state.subscription;
  const vapid = await getVapid(env);
  const contact = /^https:\/\//.test(state.appUrl || '') ? state.appUrl : 'mailto:dressing-notifier@users.noreply.github.com';
  const jwt = await vapidJWT({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact }, vapid.privateJwk);
  const body = await encryptPayload(JSON.stringify(message), sub.keys.p256dh, sub.keys.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '14400',
      Urgency: 'high',
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
    },
    body,
  });
  return res.status;
}

/* ---------------- Message du matin ---------------- */

const SKY = (code) =>
  code <= 1 ? ['☀️', 'ensoleillé'] : code <= 2 ? ['⛅️', 'quelques nuages'] : code <= 3 ? ['☁️', 'couvert'] : code <= 48 ? ['🌫️', 'brumeux'] : code <= 67 || (code >= 80 && code <= 82) ? ['🌧️', 'pluvieux'] : code <= 86 ? ['❄️', 'neigeux'] : ['⛈️', 'orageux'];

async function weatherLine(state) {
  if (state.lat == null || state.lon == null) return '';
  try {
    const q = new URLSearchParams({
      latitude: String(state.lat), longitude: String(state.lon), timezone: 'auto', forecast_days: '1',
      current: 'temperature_2m,apparent_temperature,weather_code',
      daily: 'temperature_2m_max,precipitation_probability_max,weather_code',
    });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    const w = await r.json();
    const [emoji, label] = SKY(w.daily.weather_code[0]);
    const t = Math.round(w.current.temperature_2m);
    const max = Math.round(w.daily.temperature_2m_max[0]);
    const rain = w.daily.precipitation_probability_max[0];
    return `${emoji} ${t}° ce matin, ${max}° au plus chaud, ${label}${rain >= 40 ? `, pluie ${rain} %` : ''}.`;
  } catch (_) {
    return '';
  }
}

async function morningMessage(state) {
  const hello = state.name ? `Bonjour ${state.name} !` : 'Bonjour !';
  const meteo = await weatherLine(state);
  const url = (state.appUrl || '').split('#')[0] + '#today';
  return {
    web_push: 8030,
    notification: {
      title: 'Ta tenue du jour est prête',
      body: [hello, meteo].filter(Boolean).join(' '),
      navigate: url,
      lang: 'fr-FR',
      dir: 'ltr',
      silent: false,
    },
  };
}

/* ---------------- Heure locale ---------------- */

function localNow(tz) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')) };
}

/* ---------------- HTTP ---------------- */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-owner-key, x-outfit-text, x-outfit-meta',
  'Access-Control-Max-Age': '86400',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const SETTINGS_FIELDS = ['wakeTime', 'tz', 'lat', 'lon', 'place', 'name', 'appUrl', 'ical', 'useAlarm'];
function pickSettings(body) {
  const out = {};
  for (const k of SETTINGS_FIELDS) if (k in body) out[k] = body[k];
  if (out.wakeTime && !/^\d{2}:\d{2}$/.test(out.wakeTime)) delete out.wakeTime;
  if (out.ical && !/^(https|webcal):\/\//i.test(out.ical)) out.ical = '';
  if (out.appUrl && !/^https?:\/\//i.test(out.appUrl)) out.appUrl = '';
  if ('useAlarm' in out) out.useAlarm = !!out.useAlarm;
  return out;
}

/* ---------------- Image de la tenue ---------------- */

const IMG_MAX = 1500000; // 1,5 Mo : une image JPEG de tenue fait ~150 Ko
const IMG_TTL = 3 * 24 * 3600; // gardée 3 jours
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (date, n) => {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

async function keyOk(state, k) {
  return !!k && !!state.ownerHash && (await sha256Hex(k)) === state.ownerHash;
}

async function outfitResponse(env, state, url) {
  const q = url.searchParams;
  const today = localNow(state.tz).date;
  const date = q.get('date') === 'tomorrow' ? addDays(today, 1) : DATE_RE.test(q.get('date') || '') ? q.get('date') : today;
  const noStore = { ...CORS, 'cache-control': 'no-store' };
  if (url.pathname === '/outfit.txt') {
    const outfit = await env.DRESSING.get(`txt:${date}`);
    const hello = state.name ? `Bonjour ${state.name} !` : 'Bonjour !';
    const parts = [hello, await weatherLine(state), outfit || 'Ouvre Dressing pour découvrir ta tenue du jour.'];
    return new Response(parts.filter(Boolean).join(' '), { headers: { ...noStore, 'content-type': 'text/plain; charset=utf-8' } });
  }
  const img = (await env.DRESSING.get(`img:${date}`, 'arrayBuffer')) || (await env.DRESSING.get('img:fallback', 'arrayBuffer'));
  if (!img) return new Response("Pas encore d'image : ouvre Dressing une fois.", { status: 404, headers: { ...noStore, 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(img, { headers: { ...noStore, 'content-type': 'image/jpeg', 'content-disposition': 'inline; filename="tenue-du-jour.jpg"' } });
}

async function saveOutfitImage(env, request, url) {
  const date = url.searchParams.get('date') || '';
  if (date !== 'fallback' && !DATE_RE.test(date)) return json({ error: 'Date invalide' }, 400);
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > IMG_MAX) return json({ error: 'Image trop lourde ou vide' }, 413);
  const head = new Uint8Array(body.slice(0, 4));
  const opts = date === 'fallback' ? {} : { expirationTtl: IMG_TTL };
  // kind=l : la silhouette blanche de la tenue (PNG transparent) pour l'écran verrouillé
  if (url.searchParams.get('kind') === 'l') {
    if (date === 'fallback') return json({ error: 'Date invalide' }, 400);
    if (head[0] !== 0x89 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47) return json({ error: 'PNG attendu' }, 415);
    await env.DRESSING.put(`imgl:${date}`, body, opts);
    return json({ ok: true, date, bytes: body.byteLength, kind: 'l' });
  }
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return json({ error: 'JPEG attendu' }, 415);
  // kind=w : la version carrée, sans en-tête, pour le widget
  const widget = url.searchParams.get('kind') === 'w';
  await env.DRESSING.put(`${widget ? 'imgw' : 'img'}:${date}`, body, opts);
  if (widget) return json({ ok: true, date, bytes: body.byteLength, kind: 'w' });
  let text = '';
  try {
    text = decodeURIComponent(request.headers.get('x-outfit-text') || '').slice(0, 300);
  } catch (_) {
    text = '';
  }
  if (date !== 'fallback') {
    if (text) await env.DRESSING.put(`txt:${date}`, text, opts);
    else await env.DRESSING.delete(`txt:${date}`);
    const meta = cleanMeta(request.headers.get('x-outfit-meta'));
    if (meta) await env.DRESSING.put(`meta:${date}`, JSON.stringify(meta), opts);
  }
  return json({ ok: true, date, bytes: body.byteLength });
}

/** Résumé de la tenue envoyé par l'app (titre, note, météo, conseils) : seulement les champs attendus. */
export function cleanMeta(raw) {
  if (!raw) return null;
  let m;
  try {
    m = JSON.parse(decodeURIComponent(raw));
  } catch (_) {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    title: str(m.title, 80),
    note: num(m.note),
    verdict: str(m.verdict, 40),
    occasion: str(m.occasion, 40),
    temp: num(m.temp),
    min: num(m.min),
    max: num(m.max),
    sky: str(m.sky, 16),
    wx: str(m.wx, 40),
    worn: !!m.worn,
    pieces: Array.isArray(m.pieces) ? m.pieces.slice(0, 8).map((x) => str(x, 60)).filter(Boolean) : [],
    tips: Array.isArray(m.tips) ? m.tips.slice(0, 3).map((x) => str(x, 160)).filter(Boolean) : [],
  };
}

/** Taille maximale du tableau de bord des widgets envoyé par l'app. */
const BOARD_MAX = 16000;

/**
 * Tableau de bord des widgets envoyé par l'app (semaine, chiffres, pièces à ressortir, achats) :
 * seulement les champs attendus, tailles bornées.
 */
export function cleanBoard(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const day = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
  const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter((x) => x && typeof x === 'object') : []);
  const days = {};
  if (b.days && typeof b.days === 'object') {
    for (const [k, v] of Object.entries(b.days).slice(0, 40)) if (day(k) && v && typeof v === 'object') days[k] = { n: num(v.n), t: str(v.t, 60) };
  }
  const s = b.stats && typeof b.stats === 'object' ? b.stats : {};
  return {
    v: 1,
    date: day(b.date),
    days,
    stats: { pieces: num(s.pieces), worn: num(s.worn), use: num(s.use), streak: num(s.streak), cpw: num(s.cpw), likes: num(s.likes) },
    fav: list(b.fav, 3).map((f) => ({ name: str(f.name, 60), count: num(f.count) })).filter((f) => f.name),
    sleep: list(b.sleep, 6).map((x) => ({ name: str(x.name, 60), since: day(x.since), hex: hex(x.hex), never: !!x.never })).filter((x) => x.name && x.since),
    buy: list(b.buy, 3).map((x) => ({ title: str(x.title, 80), note: num(x.note), good: num(x.good), why: str(x.why, 160) })).filter((x) => x.title),
  };
}

async function readBoard(env) {
  try {
    return (await env.DRESSING.get('board', 'json')) || null;
  } catch (_) {
    return null;
  }
}

/**
 * La prochaine tenue à porter : celle du jour, sauf si elle est déjà portée ou s'il est
 * plus de 19 h (on montre alors celle de demain, si l'app l'a préparée).
 */
export async function nextOutfit(env, state) {
  const now = localNow(state.tz);
  const today = now.date;
  const tomorrow = addDays(today, 1);
  const read = async (d) => {
    const raw = await env.DRESSING.get(`meta:${d}`);
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  };
  const mt = await read(today);
  const mm = await read(tomorrow);
  const late = now.minutes >= 19 * 60;
  const useTomorrow = mm && (late || mt?.worn || !mt);
  const date = useTomorrow ? tomorrow : today;
  const meta = useTomorrow ? mm : mt;
  const hasW = !!(await env.DRESSING.get(`imgw:${date}`, 'arrayBuffer'));
  const hasL = !!(await env.DRESSING.get(`imgl:${date}`, 'arrayBuffer'));
  return {
    ok: true,
    date,
    when: date === today ? 'today' : 'tomorrow',
    ...(meta || { title: '', pieces: [], tips: [] }),
    ready: !!meta,
    image: hasW ? `/widget.jpg?date=${date}` : null,
    lock: hasL ? `/lock.png?date=${date}` : null,
    appUrl: state.appUrl || '',
    name: state.name || '',
    board: await readBoard(env),
  };
}

async function loadState(env) {
  return (await env.DRESSING.get('state', 'json')) || {};
}

async function authorized(env, request, state) {
  const key = request.headers.get('x-owner-key') || '';
  if (!key || !state.ownerHash) return false;
  return (await sha256Hex(key)) === state.ownerHash;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!env.DRESSING) return json({ error: 'Liaison KV « DRESSING » manquante (voir le guide).' }, 500);
    const { pathname } = new URL(request.url);
    const state = await loadState(env);

    if (pathname === '/' || pathname === '') return new Response('Dressing notifier : en ligne.', { headers: CORS });

    if (pathname === '/vapid') return json({ publicKey: (await getVapid(env)).publicKey });

    // Déclenché par Raccourcis quand tu arrêtes ton réveil : /wake?k=<clé personnelle>
    if (pathname === '/wake') {
      const k = new URL(request.url).searchParams.get('k') || '';
      if (!k || !state.ownerHash || (await sha256Hex(k)) !== state.ownerHash) return json({ error: 'Non autorisé' }, 403);
      if (!state.subscription) return json({ error: 'Aucun abonnement' }, 409);
      const today = localNow(state.tz).date;
      if (state.lastSent === today && !new URL(request.url).searchParams.has('force')) return json({ ok: true, already: true });
      const status = await sendPush(env, state, await morningMessage(state));
      if (status === 404 || status === 410) delete state.subscription;
      else if (status < 300) state.lastSent = today;
      await env.DRESSING.put('state', JSON.stringify(state));
      return json({ ok: status < 300, status }, status < 300 ? 200 : 502);
    }

    // Pour Raccourcis : image (ou texte) de la tenue du jour, protégée par ta clé personnelle
    if (pathname === '/outfit.jpg' || pathname === '/outfit.txt') {
      const url = new URL(request.url);
      if (!(await keyOk(state, url.searchParams.get('k') || ''))) return json({ error: 'Non autorisé' }, 403);
      return outfitResponse(env, state, url);
    }

    // Pour le widget (Scriptable) : la prochaine tenue à porter et son image carrée
    if (pathname === '/next.json' || pathname === '/widget.jpg' || pathname === '/lock.png') {
      const url = new URL(request.url);
      if (!(await keyOk(state, url.searchParams.get('k') || ''))) return json({ error: 'Non autorisé' }, 403);
      const noStore = { ...CORS, 'cache-control': 'no-store' };
      if (pathname === '/next.json') return new Response(JSON.stringify(await nextOutfit(env, state)), { headers: { ...noStore, 'content-type': 'application/json' } });
      const date = DATE_RE.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : localNow(state.tz).date;
      const lock = pathname === '/lock.png';
      const img = await env.DRESSING.get(`${lock ? 'imgl' : 'imgw'}:${date}`, 'arrayBuffer');
      if (!img) return new Response('Pas encore d’image', { status: 404, headers: noStore });
      return new Response(img, { headers: { ...noStore, 'content-type': lock ? 'image/png' : 'image/jpeg' } });
    }

    if (pathname === '/subscribe' && request.method === 'POST') {
      const key = request.headers.get('x-owner-key') || '';
      if (key.length < 16) return json({ error: 'Clé manquante' }, 400);
      const hash = await sha256Hex(key);
      if (state.ownerHash && state.ownerHash !== hash) return json({ error: 'Déjà relié à un autre appareil' }, 403);
      const body = await request.json();
      if (!body.subscription?.endpoint || !body.subscription?.keys?.p256dh) return json({ error: 'Abonnement invalide' }, 400);
      const next = { ...state, ...pickSettings(body), subscription: body.subscription, ownerHash: hash };
      await env.DRESSING.put('state', JSON.stringify(next));
      return json({ ok: true });
    }

    if (!(await authorized(env, request, state))) return json({ error: 'Non autorisé' }, 403);

    if (pathname === '/settings' && request.method === 'POST') {
      const next = { ...state, ...pickSettings(await request.json()) };
      await env.DRESSING.put('state', JSON.stringify(next));
      return json({ ok: true });
    }
    if (pathname === '/status') {
      return json({ ok: true, wakeTime: state.wakeTime, tz: state.tz, hasSubscription: !!state.subscription, lastSent: state.lastSent || null, features: ['image', 'widget', 'board', 'lock'] });
    }
    if (pathname === '/outfit-image' && request.method === 'POST') return saveOutfitImage(env, request, new URL(request.url));
    if (pathname === '/board' && request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > BOARD_MAX) return json({ error: 'Tableau de bord trop lourd' }, 413);
      let board = null;
      try {
        board = cleanBoard(JSON.parse(raw));
      } catch (_) {
        board = null;
      }
      if (!board) return json({ error: 'Tableau de bord invalide' }, 400);
      await env.DRESSING.put('board', JSON.stringify(board));
      return json({ ok: true });
    }
    if (pathname === '/test' && request.method === 'POST') {
      if (!state.subscription) return json({ error: 'Aucun abonnement' }, 409);
      const status = await sendPush(env, state, await morningMessage(state));
      return json({ ok: status < 300, status }, status < 300 ? 200 : 502);
    }
    if (pathname === '/calendar') {
      if (!state.ical) return new Response('', { headers: { ...CORS, 'content-type': 'text/calendar; charset=utf-8' } });
      const r = await fetch(state.ical.replace(/^webcal:/i, 'https:'), { headers: { 'user-agent': 'dressing-notifier' } });
      if (!r.ok) return json({ error: `Agenda injoignable (${r.status})` }, 502);
      return new Response(await r.text(), { headers: { ...CORS, 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'max-age=300' } });
    }
    return json({ error: 'Introuvable' }, 404);
  },

  // Déclenché toutes les 5 minutes (déclencheur Cron) : envoie la notification à l'heure de réveil.
  async scheduled(_event, env) {
    const state = await loadState(env);
    if (!state.subscription || !state.wakeTime || state.useAlarm) return;
    const now = localNow(state.tz);
    const [h, m] = state.wakeTime.split(':').map(Number);
    const wake = h * 60 + m;
    if (now.minutes < wake || now.minutes >= wake + 15 || state.lastSent === now.date) return;
    const status = await sendPush(env, state, await morningMessage(state));
    if (status === 404 || status === 410) delete state.subscription;
    else if (status < 300) state.lastSent = now.date;
    await env.DRESSING.put('state', JSON.stringify(state));
  },
};
