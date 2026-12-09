// Voix : l'application pose ses questions à voix haute et écoute tes réponses.
// Sur iPhone, la reconnaissance vocale n'est pas toujours disponible dans une app web installée :
// on bascule alors sur la dictée du clavier (touche micro), qui fonctionne partout.

import { MATERIALS, FITS, detectOccasions, TYPES, typeInfo } from './taxonomy.js';
import { normalize, capitalize } from './util.js';

const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export function voiceSupport() {
  return { speak: 'speechSynthesis' in globalThis, listen: !!SR };
}

let voicesPromise = null;
function loadVoices() {
  if (!('speechSynthesis' in globalThis)) return Promise.resolve([]);
  voicesPromise ||= new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const t = setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
    speechSynthesis.addEventListener?.('voiceschanged', () => {
      clearTimeout(t);
      resolve(speechSynthesis.getVoices());
    });
  });
  return voicesPromise;
}

export async function frenchVoices() {
  const all = await loadVoices();
  return all.filter((v) => /^fr/i.test(v.lang));
}

function voiceScore(v) {
  const id = `${v.name} ${v.voiceURI}`;
  let s = 0;
  if (/fr[-_]FR/i.test(v.lang)) s += 4;
  if (/premium|enhanced|amélior|natural|neural/i.test(id)) s += 10;
  if (/Amélie|Audrey|Aurélie|Marie|Thomas|Daniel|Denise|Henri|Hortense|Julie|Google/i.test(id)) s += 3;
  if (v.localService) s += 1;
  return s;
}

async function pickVoice(voiceURI) {
  const voices = await frenchVoices();
  if (voiceURI) {
    const v = voices.find((x) => x.voiceURI === voiceURI);
    if (v) return v;
  }
  return voices.sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
}

/** Lit un texte à voix haute ; la promesse se résout à la fin (avec un délai de sécurité). */
export async function speak(text, { voiceURI = '', rate = 1 } = {}) {
  if (!('speechSynthesis' in globalThis) || !text) return;
  try {
    speechSynthesis.cancel();
  } catch (_) {
    /* ignoré */
  }
  const voice = await pickVoice(voiceURI);
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    if (voice) u.voice = voice;
    u.rate = rate;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    const timer = setTimeout(finish, 1800 + (text.length * 85) / rate);
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  try {
    speechSynthesis.cancel();
  } catch (_) {
    /* ignoré */
  }
}

/**
 * Écoute une réponse. Renvoie un contrôleur { stop() } ou null si indisponible.
 * onPartial(texte) pendant la dictée, onFinal(texte) à la fin, onError(code) en cas d'échec.
 */
export function listen({ onPartial, onFinal, onError } = {}) {
  if (!SR) {
    onError?.('unsupported');
    return null;
  }
  let rec;
  try {
    rec = new SR();
  } catch (e) {
    onError?.('unsupported');
    return null;
  }
  rec.lang = 'fr-FR';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  let lastInterim = '';
  let failed = false;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += ' ' + r[0].transcript;
      else interim += r[0].transcript;
    }
    lastInterim = (finalText + ' ' + interim).trim();
    onPartial?.(lastInterim);
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    failed = true;
    onError?.(e.error || 'error');
  };
  rec.onend = () => {
    if (!failed) onFinal?.((finalText.trim() || lastInterim).trim());
  };
  try {
    rec.start();
  } catch (e) {
    onError?.('start');
    return null;
  }
  return {
    stop: () => {
      try {
        rec.stop();
      } catch (_) {
        /* ignoré */
      }
    },
    abort: () => {
      failed = true;
      try {
        rec.abort();
      } catch (_) {
        /* ignoré */
      }
    },
  };
}

/* ---------------- Questionnaire ---------------- */

export const BASE_QUESTIONS = [
  { key: 'intro', q: "Dis-moi en quelques mots ce que c'est, et de quelle marque." },
  { key: 'material', q: 'En quelle matière ? Elle tient chaud, ou plutôt léger ?' },
  { key: 'fit', q: 'Comment elle te va : ajustée, droite, ample ou oversize ?' },
  { key: 'occasions', q: 'Tu la portes dans quelles occasions ?' },
  { key: 'pairings', q: "Avec quoi tu aimes l'associer ?" },
  { key: 'rating', q: "De un à cinq, à quel point tu l'aimes ?" },
  { key: 'extra', q: 'Autre chose à savoir ? Elle gratte, se froisse, taille petit ?' },
];

/** Questions de l'IA complétées par les indispensables (note d'amour et remarques). */
export function buildQuestions(aiQuestions) {
  if (!aiQuestions?.length) return BASE_QUESTIONS;
  const qs = aiQuestions.slice(0, 4).map((q, i) => ({ key: 'ai' + i, q }));
  qs.push(BASE_QUESTIONS.find((q) => q.key === 'rating'));
  qs.push(BASE_QUESTIONS.find((q) => q.key === 'extra'));
  return qs;
}

const NUMBERS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };

function findNumber(t) {
  const m = t.match(/\b([1-5])\b/);
  if (m) return Number(m[1]);
  for (const [w, n] of Object.entries(NUMBERS)) if (new RegExp(`\\b${w}\\b`).test(t)) return n;
  return null;
}

/** Interprétation locale (sans IA) d'une réponse orale. */
export function applyAnswerLocal(item, key, answer) {
  const out = { ...item };
  const raw = (answer || '').trim();
  if (!raw) return out;
  const t = normalize(raw);
  const addNote = (s) => {
    out.notes = [out.notes, s].filter(Boolean).join(' ').slice(0, 600);
  };
  // matières
  const mat = MATERIALS.find((m) => t.includes(normalize(m)));
  if (mat && (key === 'material' || key === 'intro' || key.startsWith('ai'))) out.material = mat;
  // marque : « de chez X », « marque X », « c'est du X »
  if (key === 'intro' || key.startsWith('ai')) {
    const m = raw.match(/(?:de chez|chez|de la marque|marque)\s+([^,.;!?]{2,40})/i);
    if (m) {
      const stop = new Set(['en', 'et', 'que', 'qui', 'pour', 'avec', 'de', 'du', 'la', 'le', 'les', 'mais', 'je', 'il', 'elle', 'un', 'une']);
      const words = [];
      for (const w of m[1].trim().split(/\s+/)) {
        if (stop.has(w.toLowerCase()) || words.length >= 3) break;
        words.push(w);
      }
      if (words.length) out.brand = capitalize(words.join(' '));
    }
    const type = Object.keys(TYPES).sort((a, b) => b.length - a.length).find((ty) => t.includes(normalize(ty)));
    if (type && !item.type) {
      out.type = type;
      out.category = typeInfo(type).cat;
    }
  }
  if (key === 'material' || key.startsWith('ai')) {
    if (/tres chaud|bien chaud|super chaud|hyper chaud/.test(t)) out.warmth = Math.max(out.warmth || 0, 4);
    else if (/\bchaud/.test(t)) out.warmth = Math.max(out.warmth || 0, 3);
    else if (/leger|legere|fin |fine|frais|respirant/.test(t)) out.warmth = Math.min(out.warmth || 2, 2);
  }
  if (key === 'fit' || key.startsWith('ai')) {
    // on ignore les négations (« pas trop ample ») puis on garde le premier mot trouvé
    const tf = t.replace(/pas (trop |tres |si |du tout )?(ample|large|ajuste\w*|serre\w*|moulant\w*|oversize|droit\w*)/g, ' ');
    const found = [
      ['Oversize', /oversize|over size/],
      ['Ample', /\bample|\blarge|loose/],
      ['Ajustée', /ajust|slim|pres du corps|moulant|serre/],
      ['Droite', /\bdroit|regular|normal/],
    ]
      .map(([fit, re]) => ({ fit, i: tf.search(re) }))
      .filter((x) => x.i >= 0)
      .sort((a, b) => a.i - b.i)[0];
    if (found && FITS.includes(found.fit)) out.fit = found.fit;
  }
  if (key === 'occasions' || key.startsWith('ai')) {
    const occ = detectOccasions(raw);
    if (occ.length) out.occasions = [...new Set([...(key === 'occasions' ? [] : out.occasions || []), ...occ])];
    if (/tout le temps|partout|tous les jours/.test(t)) out.occasions = ['casual', 'work'];
    if (out.occasions) out.occasionsAuto = false;
  }
  if (key === 'rating') {
    let n = findNumber(t);
    if (n == null) n = /adore|kiffe|coup de coeur|ma preferee|mon prefere/.test(t) ? 5 : /bof|moyen|pas trop/.test(t) ? 2 : /aime/.test(t) ? 4 : null;
    if (n) out.rating = n;
  }
  if (/hiver|ete|printemps|automne|toute l.annee/.test(t)) {
    const s = [];
    if (/toute l.annee|toutes saisons/.test(t)) s.push('printemps', 'été', 'automne', 'hiver');
    if (/hiver/.test(t)) s.push('hiver');
    if (/\bete\b/.test(t)) s.push('été');
    if (/printemps/.test(t)) s.push('printemps');
    if (/automne/.test(t)) s.push('automne');
    out.seasons = [...new Set(s)];
  }
  if (/impermeable|resiste a la pluie|waterproof/.test(t)) out.rainOk = true;
  const price = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:€|euros?)/i);
  if (price) out.price = Number(price[1].replace(',', '.'));
  if (key === 'pairings') addNote(`Associations aimées : ${raw}.`);
  else if (key === 'extra') addNote(raw.endsWith('.') ? raw : raw + '.');
  else if (key.startsWith('ai') || key === 'occasions' || key === 'intro') {
    if (raw.length > 12) addNote(raw.endsWith('.') ? raw : raw + '.');
  }
  return out;
}
