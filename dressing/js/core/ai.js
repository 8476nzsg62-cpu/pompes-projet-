// Intelligence artificielle (Claude) — facultative. Sans clé, l'application fonctionne avec son moteur local.
// La clé API reste sur ton appareil ; les requêtes partent directement de ton téléphone vers l'API Claude.

import { getState } from './store.js';
import { CATEGORIES, CAT, TYPE_NAMES, TYPES, OCCASIONS, OCC, STYLES, FITS, PATTERNS, SEASONS } from './taxonomy.js';
import { PALETTE, normalizeColor } from './colors.js';
import { wearCountMap, lastWornMap } from './engine.js';
import { formatLongDate, dayKey } from './util.js';

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Le plus fin, conseillé', cost: '≈ 2 à 4 centimes par demande', fallback: true },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Plus rapide, deux fois moins cher', cost: '≈ 1 à 2 centimes par demande', fallback: true },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Le plus économique', cost: '≈ 0,1 centime par demande', fallback: false },
];

export class AIError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let sdkPromise = null;
const loadSDK = () => (sdkPromise ||= import('../vendor/anthropic-sdk.js').then((m) => m.default));

async function makeClient() {
  if (globalThis.__DRESSING_PREVIEW__) throw new AIError('preview', "Claude fonctionne dans l'app installée sur ton téléphone, pas dans cet aperçu.");
  const { apiKey } = getState().settings.ai;
  if (!apiKey) throw new AIError('no_key', 'Ajoute ta clé API dans Profil › Intelligence artificielle.');
  const Anthropic = await loadSDK();
  return { Anthropic, client: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120_000 }) };
}

/** Une requête à Claude dont la réponse est un JSON conforme au schéma. */
async function askJSON({ system, content, schema, effort = 'medium', maxTokens = 8000, signal }) {
  const model = MODELS.find((m) => m.id === getState().settings.ai.model) || MODELS[0];
  const { Anthropic, client } = await makeClient();
  const params = {
    model: model.id,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  };
  if (model.fallback) {
    // Si le modèle décline pour une raison de sécurité, l'API relance la demande sur un autre modèle.
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  let res;
  try {
    res = await client.beta.messages.create(params, { signal });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AIError('auth', 'Clé API refusée : vérifie-la dans les réglages.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new AIError('permission', "Cette clé n'a pas accès à ce modèle.");
    if (e instanceof Anthropic.RateLimitError) throw new AIError('rate', 'Trop de demandes ou crédit épuisé : réessaie plus tard.');
    if (e instanceof Anthropic.BadRequestError) throw new AIError('bad_request', 'Demande refusée par l’API : ' + (e.message || '').slice(0, 160));
    if (e instanceof Anthropic.APIUserAbortError) throw new AIError('aborted', 'Annulé.');
    if (e instanceof Anthropic.APIConnectionError) throw new AIError('network', 'Impossible de joindre Claude (connexion ?).');
    if (e instanceof Anthropic.APIError) throw new AIError('api', `Claude est indisponible pour le moment (${e.status || 'erreur'}).`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new AIError('refusal', "Claude n'a pas pu traiter cette demande.");
  if (res.stop_reason === 'max_tokens') throw new AIError('truncated', 'Réponse incomplète, réessaie.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new AIError('parse', 'Réponse illisible, réessaie.');
  }
}

/** Vérifie la clé avec une requête minuscule. */
export async function testKey() {
  const r = await askJSON({
    system: 'Réponds uniquement par le JSON demandé.',
    content: [{ type: 'text', text: 'Dis bonjour en un mot.' }],
    schema: obj({ word: str('Un mot') }),
    effort: 'low',
    maxTokens: 2000,
  });
  return r.word;
}

/* ---------------- Schémas ---------------- */

function obj(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const arr = (items, description) => ({ type: 'array', items, description });
const en = (values, description) => ({ type: 'string', enum: values, description });

const CAT_IDS = CATEGORIES.map((c) => c.id);
const OCC_IDS = OCCASIONS.map((o) => o.id);
const PALETTE_NAMES = PALETTE.map((p) => p.name);
const COLOR = obj({ name: en(PALETTE_NAMES, 'Nom du nuancier le plus proche'), hex: str('Couleur mesurée, format #rrggbb') });

const GARMENT_SCHEMA = obj({
  name: str('Nom court et précis, ex. « Chemise oxford bleu ciel »'),
  category: en(CAT_IDS, 'Catégorie'),
  type: str('Type de pièce, de préférence dans la liste fournie'),
  colors: arr(COLOR, '1 à 3 couleurs, la dominante en premier'),
  pattern: en(PATTERNS, 'Motif'),
  material: str('Matière principale probable, ou chaîne vide si on ne peut pas savoir'),
  warmth: int('Chaleur de 1 (très léger) à 5 (très chaud)'),
  formality: int('Élégance de 1 (sport, détente) à 5 (cérémonie)'),
  seasons: arr(en(SEASONS), 'Saisons adaptées'),
  occasions: arr(en(OCC_IDS), 'Occasions adaptées'),
  styles: arr(en(STYLES), '1 à 3 styles'),
  fit: en([...FITS, ''], 'Coupe si visible, sinon chaîne vide'),
  brand: str('Marque si lisible, sinon chaîne vide'),
  size: str('Taille si lisible sur une étiquette, sinon chaîne vide'),
  rainOk: { type: 'boolean', description: 'Protège de la pluie' },
  care: str('Conseil d’entretien court, ou chaîne vide'),
  description: str('Une phrase qui décrit la pièce et son allure'),
  questions: arr(str('Question'), '3 à 5 questions courtes à poser à voix haute'),
});

const VOICE_SCHEMA = obj({
  name: str('Nouveau nom si la personne le précise, sinon chaîne vide'),
  type: str('Type corrigé, sinon chaîne vide'),
  brand: str('Marque citée, sinon chaîne vide'),
  material: str('Matière citée, sinon chaîne vide'),
  size: str('Taille citée, sinon chaîne vide'),
  fit: en([...FITS, ''], 'Coupe, sinon chaîne vide'),
  warmth: int('1 à 5, ou 0 si inchangé'),
  formality: int('1 à 5, ou 0 si inchangé'),
  rating: int('Note d’amour de 1 à 5, ou 0 si non dite'),
  comfort: int('Confort de 1 à 5, ou 0 si non dit'),
  price: { type: 'number', description: 'Prix payé en euros, ou 0 si non dit' },
  seasons: arr(en(SEASONS), 'Saisons, vide si non dites'),
  occasions: arr(en(OCC_IDS), 'Occasions, vide si non dites'),
  styles: arr(en(STYLES), 'Styles, vide si non dits'),
  rainOk: en(['oui', 'non', 'inconnu'], 'Résiste à la pluie'),
  notes: str('1 à 3 phrases utiles pour composer des tenues avec cette pièce'),
  profileNotes: str('Goûts généraux exprimés (ce que la personne aime ou évite en général), ou chaîne vide'),
});

const LABEL_SCHEMA = obj({
  brand: str('Marque, ou chaîne vide'),
  size: str('Taille, ou chaîne vide'),
  composition: str('Composition complète, ex. « 80 % laine, 20 % polyamide », ou chaîne vide'),
  material: str('Matière principale en un ou deux mots, ou chaîne vide'),
  care: str('Entretien résumé en clair (lavage, séchage, repassage), ou chaîne vide'),
  madeIn: str('Pays de fabrication, ou chaîne vide'),
  reference: str('Référence produit lisible, ou chaîne vide'),
  warmthHint: int('Chaleur déduite de la composition, 1 à 5, ou 0'),
});

const OUTFIT_SCHEMA = obj({
  outfits: arr(
    obj({
      ids: arr(str('Identifiant de pièce, ex. p12'), 'Pièces de la tenue'),
      title: str('2 à 5 mots qui résument l’allure'),
      why: str('1 ou 2 phrases : pourquoi cette tenue est la bonne aujourd’hui'),
      tip: str('Un conseil de style ou pratique, ou chaîne vide'),
    }),
    '2 tenues différentes, la meilleure en premier',
  ),
  note: str('Remarque utile (pièce qui manque…), ou chaîne vide'),
});

const PURCHASE_SCHEMA = obj({
  name: str('Nom court de la pièce envisagée'),
  category: en(CAT_IDS, 'Catégorie'),
  type: str('Type de pièce'),
  colors: arr(COLOR, 'Couleurs'),
  score: int('Note de 0 à 10'),
  verdict: en(['Fonce', 'À réfléchir', 'Passe ton tour'], 'Verdict'),
  summary: str('2 phrases maximum'),
  pairsWith: arr(str('Identifiant de pièce'), 'Pièces du dressing avec lesquelles elle irait le mieux'),
  outfitIdeas: arr(str('Idée de tenue en une ligne'), '2 ou 3 idées'),
  redundantWith: arr(str('Identifiant de pièce'), 'Pièces trop proches déjà possédées'),
  pros: arr(str('Point fort'), 'Points forts'),
  cons: arr(str('Point faible'), 'Points faibles'),
  advice: str('Conseil concret : quoi vérifier, alternative, seconde main…'),
});

const SUGGEST_SCHEMA = obj({
  suggestions: arr(
    obj({
      title: str('Pièce à acheter, ex. « Surchemise en velours côtelé »'),
      category: en(CAT_IDS, 'Catégorie'),
      type: str('Type de pièce'),
      colors: arr(en(PALETTE_NAMES), 'Couleurs conseillées'),
      why: str('Pourquoi, en lien avec des pièces réelles du dressing'),
      priority: int('1 = indispensable, 2 = utile, 3 = bonus'),
      priceRange: str('Fourchette de prix réaliste, ex. « 40 à 80 € »'),
      searchQuery: str('Requête de recherche courte en français'),
    }),
    '4 à 6 suggestions, de la plus utile à la moins utile',
  ),
});

const PORTRAIT_SCHEMA = obj({
  archetype: str('2 à 4 mots'),
  headline: str('Une phrase qui résume le style'),
  portrait: str('3 ou 4 phrases, au tutoiement'),
  keywords: arr(str('Mot-clé'), '4 à 6 mots-clés'),
  signature: arr(str('Identifiant de pièce'), '3 pièces signature'),
  palette: arr(en(PALETTE_NAMES), '4 à 6 couleurs'),
  dos: arr(str('Conseil'), '3 conseils pour aller plus loin'),
  donts: arr(str('Piège'), '2 pièges à éviter'),
  nextStep: str('La prochaine étape pour affiner le style'),
});

/* ---------------- Contexte partagé ---------------- */

function aliasMap(items) {
  const toAlias = new Map();
  const toId = new Map();
  items.forEach((it, i) => {
    const a = 'p' + (i + 1);
    toAlias.set(it.id, a);
    toId.set(a, it.id);
  });
  return { toAlias, toId };
}

function wardrobeText(items, history, alias) {
  const wear = wearCountMap(history);
  const last = lastWornMap(history);
  return items
    .map((it) => {
      const parts = [
        alias.toAlias.get(it.id),
        it.name || it.type,
        `${CAT[it.category]?.one || it.category}${it.type ? ' / ' + it.type : ''}`,
        (it.colors || []).map((c) => c.name).join(' + ') || 'couleur ?',
        it.pattern && it.pattern !== 'Uni' ? it.pattern.toLowerCase() : '',
        it.material ? it.material.toLowerCase() : '',
        it.fit ? 'coupe ' + it.fit.toLowerCase() : '',
        `chaleur ${it.warmth ?? '?'}/5`,
        `élégance ${it.formality ?? '?'}/5`,
        (it.styles || []).length ? (it.styles || []).join(', ') : '',
        `aimée ${it.rating ?? 3}/5`,
        wear[it.id] ? `portée ${wear[it.id]} fois, dernière le ${last[it.id]}` : 'jamais portée',
        it.rainOk ? 'imperméable' : '',
        it.status === 'laundry' ? 'AU LAVAGE' : '',
        it.notes ? `note : ${it.notes.slice(0, 140)}` : '',
      ].filter(Boolean);
      return parts.join(' | ');
    })
    .join('\n');
}

function profileText() {
  const { profile, memory, items } = getState();
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const names = (ids) => (ids || []).map((id) => byId[id]?.name).filter(Boolean).join(' + ');
  const ev = (memory.events || []).slice(-40);
  const liked = ev.filter((e) => e.type === 'like').slice(-5).map((e) => names(e.ids)).filter(Boolean);
  const disliked = ev.filter((e) => e.type === 'dislike').slice(-5).map((e) => names(e.ids)).filter(Boolean);
  const swaps = ev
    .filter((e) => e.type === 'swap' && e.out && e.in)
    .slice(-6)
    .map((e) => `${byId[e.out]?.name || '?'} remplacé par ${byId[e.in]?.name || '?'}`);
  const lines = [
    profile.name ? `Prénom : ${profile.name}` : '',
    profile.department ? `Rayon pour les achats : ${profile.department}` : '',
    profile.likedStyles?.length ? `Styles aimés : ${profile.likedStyles.join(', ')}` : '',
    profile.dislikedStyles?.length ? `Styles à éviter : ${profile.dislikedStyles.join(', ')}` : '',
    profile.likedColors?.length ? `Couleurs préférées : ${profile.likedColors.join(', ')}` : '',
    profile.dislikedColors?.length ? `Couleurs à éviter : ${profile.dislikedColors.join(', ')}` : '',
    profile.occasions?.length ? `Occasions fréquentes : ${profile.occasions.map((o) => OCC[o]?.label).filter(Boolean).join(', ')}` : '',
    profile.avoid ? `Ne porte jamais : ${profile.avoid}` : '',
    profile.notes ? `Notes de style : ${profile.notes.slice(0, 600)}` : '',
    profile.budget ? `Budget habituel : ${profile.budget}` : '',
    profile.sizes?.top || profile.sizes?.bottom || profile.sizes?.shoes ? `Tailles : haut ${profile.sizes.top || '?'}, bas ${profile.sizes.bottom || '?'}, pointure ${profile.sizes.shoes || '?'}` : '',
    liked.length ? `Tenues aimées : ${liked.join(' ; ')}` : '',
    disliked.length ? `Tenues rejetées : ${disliked.join(' ; ')}` : '',
    swaps.length ? `Changements faits à la main : ${swaps.join(' ; ')}` : '',
  ].filter(Boolean);
  return lines.join('\n') || 'Profil encore vide.';
}

function recentText(history, items) {
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const worn = (history || []).filter((o) => o.status === 'worn').slice(0, 7);
  if (!worn.length) return 'Rien encore.';
  return worn.map((o) => `${o.date} : ${(o.ids || []).map((id) => byId[id]?.name).filter(Boolean).join(' + ')}`).join('\n');
}

function weatherText(w, place) {
  if (!w) return 'Météo inconnue.';
  const r = (v) => (v == null ? '?' : Math.round(v));
  return `${w.forTomorrow ? 'Demain' : "Aujourd'hui"} à ${place || 'ma position'} : ${w.label}, ${r(w.temp)}° (ressenti ${r(w.feels)}°), minimum ${r(w.min)}°, maximum ${r(w.max)}°, risque de pluie ${r(w.rainProb)} %, vent ${r(w.wind)} km/h, UV ${r(w.uv)}.`;
}

const SYSTEM_STYLIST =
  "Tu es le styliste personnel et bienveillant d'une seule personne, que tu tutoies. Tu connais son dressing pièce par pièce. " +
  "Tu écris en français, avec un ton chaleureux, précis et naturel, sans flatterie ni emoji. Tu ne proposes que des pièces qui existent dans son dressing.";

/* ---------------- Fonctions IA ---------------- */

export async function analyzeGarment({ photo, label }, { signal } = {}) {
  const content = [];
  if (photo) content.push({ type: 'image', source: { type: 'base64', media_type: photo.mediaType, data: photo.data } });
  if (label) content.push({ type: 'image', source: { type: 'base64', media_type: label.mediaType, data: label.data } });
  content.push({
    type: 'text',
    text:
      `Analyse ${label ? 'cette pièce (1re photo) et son étiquette (2e photo)' : 'cette pièce'} pour l'ajouter à ma garde-robe virtuelle.\n` +
      `Types possibles (choisis le plus proche) : ${TYPE_NAMES.join(', ')}.\n` +
      'Chaleur : 1 = très léger (débardeur, lin), 3 = pull, 5 = doudoune. Élégance : 1 = sport/détente, 3 = smart casual, 5 = cérémonie.\n' +
      "Si un détail n'est pas visible, laisse le champ vide plutôt que d'inventer.\n" +
      "questions : 3 à 5 questions courtes et naturelles, à me poser à voix haute, sur ce que la photo ne dit pas (confort, comment elle tombe, occasions, avec quoi je l'associe, ce que je n'aime pas chez elle…).",
  });
  const r = await askJSON({
    system: 'Tu es expert textile et styliste. Tu analyses des photos de vêtements avec précision et honnêteté. Réponds en français.',
    content,
    schema: GARMENT_SCHEMA,
    effort: 'low',
    signal,
  });
  return cleanGarment(r);
}

function cleanGarment(r) {
  const cat = CAT_IDS.includes(r.category) ? r.category : TYPES[r.type]?.cat || 'top';
  const clampInt = (v, lo, hi, def) => (Number.isFinite(v) && v >= lo ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
  return {
    name: (r.name || '').trim(),
    category: cat,
    type: (r.type || '').trim(),
    colors: (r.colors || []).map(normalizeColor).filter(Boolean).slice(0, 3),
    pattern: PATTERNS.includes(r.pattern) ? r.pattern : 'Uni',
    material: (r.material || '').trim(),
    warmth: clampInt(r.warmth, 0, 5, TYPES[r.type]?.warmth ?? 2),
    formality: clampInt(r.formality, 1, 5, TYPES[r.type]?.formality ?? 2),
    seasons: (r.seasons || []).filter((s) => SEASONS.includes(s)),
    occasions: (r.occasions || []).filter((o) => OCC_IDS.includes(o)),
    styles: (r.styles || []).filter((s) => STYLES.includes(s)).slice(0, 3),
    fit: FITS.includes(r.fit) ? r.fit : '',
    brand: (r.brand || '').trim(),
    size: (r.size || '').trim(),
    rainOk: !!r.rainOk,
    care: (r.care || '').trim(),
    description: (r.description || '').trim(),
    questions: (r.questions || []).map((q) => q.trim()).filter(Boolean).slice(0, 5),
  };
}

export async function readLabel(labels, { signal } = {}) {
  const list = Array.isArray(labels) ? labels : [labels];
  const r = await askJSON({
    system: "Tu lis les étiquettes de vêtements (marque, taille, composition, symboles d'entretien). Réponds en français, sans rien inventer.",
    content: [
      ...list.map((l) => ({ type: 'image', source: { type: 'base64', media_type: l.mediaType, data: l.data } })),
      { type: 'text', text: (list.length > 1 ? `Ces ${list.length} photos sont les différentes pages d'une même étiquette (ou plusieurs étiquettes du même vêtement). Combine leurs informations. ` : 'Lis cette étiquette de vêtement. ') + "Traduis les symboles d'entretien en phrases simples." },
    ],
    schema: LABEL_SCHEMA,
    effort: 'low',
    signal,
  });
  return r;
}

export async function parseVoiceAnswers(item, qa, { signal } = {}) {
  const sheet = {
    nom: item.name, catégorie: CAT[item.category]?.one, type: item.type, couleurs: (item.colors || []).map((c) => c.name),
    matière: item.material, marque: item.brand, coupe: item.fit, chaleur: item.warmth, élégance: item.formality,
    saisons: item.seasons, occasions: item.occasions, styles: item.styles, notes: item.notes,
  };
  const r = await askJSON({
    system:
      "Tu complètes la fiche d'un vêtement à partir des réponses orales de la personne qui le porte. Les réponses sont des transcriptions vocales, parfois imparfaites : interprète-les avec bon sens. Réponds en français.",
    content: [
      {
        type: 'text',
        text:
          `Fiche actuelle : ${JSON.stringify(sheet)}\n\nQuestions et réponses :\n` +
          qa.map((x) => `Q : ${x.q}\nR : ${x.a || '(pas de réponse)'}`).join('\n') +
          '\n\nMets à jour uniquement ce que les réponses apprennent. Utilise 0 ou une chaîne vide pour « inchangé ».',
      },
    ],
    schema: VOICE_SCHEMA,
    effort: 'low',
    signal,
  });
  return r;
}

/** Applique le résultat vocal (IA) à une pièce. */
export function applyVoiceResult(item, r) {
  const out = { ...item };
  const setStr = (k, v) => { if (v && v.trim()) out[k] = v.trim(); };
  setStr('name', r.name);
  setStr('type', r.type);
  setStr('brand', r.brand);
  setStr('material', r.material);
  setStr('size', r.size);
  if (r.fit) out.fit = r.fit;
  for (const k of ['warmth', 'formality', 'rating', 'comfort']) if (r[k] >= 1 && r[k] <= 5) out[k] = Math.round(r[k]);
  if (r.price > 0) out.price = Math.round(r.price * 100) / 100;
  if (r.seasons?.length) out.seasons = r.seasons;
  if (r.occasions?.length) out.occasions = r.occasions;
  if (r.styles?.length) out.styles = r.styles;
  if (r.rainOk === 'oui') out.rainOk = true;
  if (r.rainOk === 'non') out.rainOk = false;
  if (r.notes) out.notes = [item.notes, r.notes].filter(Boolean).join(' ').slice(0, 600);
  if (TYPES[out.type]) out.category = TYPES[out.type].cat;
  return out;
}

export async function suggestOutfitsAI({ weather, place, occasion, note, events, engineIdeas }, { signal } = {}) {
  const { items, outfits } = getState();
  const pool = items.filter((i) => (i.status || 'active') !== 'archived');
  const alias = aliasMap(pool);
  const ideas = (engineIdeas || [])
    .slice(0, 3)
    .map((o, i) => `${i + 1}. ${o.ids.map((id) => alias.toAlias.get(id)).filter(Boolean).join(', ')}`)
    .join('\n');
  const text =
    `${formatLongDate(new Date())}.\n${weatherText(weather, place)}\n` +
    `Occasion : ${OCC[occasion]?.label || 'Décontracté'}.\n` +
    (note ? `Ce que je fais aujourd'hui : « ${note} »\n` : '') +
    (events?.length ? `Mon agenda : ${events.map((e) => `${e.time ? e.time + ' ' : ''}${e.title}`).join(' ; ')}\n` : '') +
    `\nMon profil :\n${profileText()}\n\nCe que j'ai porté récemment :\n${recentText(outfits, items)}\n` +
    (ideas ? `\nPistes de mon moteur local (fais mieux si tu peux) :\n${ideas}\n` : '') +
    `\nMon dressing :\n${wardrobeText(pool, outfits, alias)}\n\n` +
    "Propose 2 tenues différentes pour aujourd'hui, la meilleure en premier. Une tenue complète : un haut (ou une robe), un bas (sauf robe), des chaussures, " +
    "et si besoin une couche intermédiaire, une pièce de dessus adaptée à la météo et 0 à 2 accessoires utiles. Jamais de pièce AU LAVAGE. " +
    'Évite de reprendre une tenue portée ces trois derniers jours.';
  const r = await askJSON({ system: SYSTEM_STYLIST, content: [{ type: 'text', text }], schema: OUTFIT_SCHEMA, effort: 'medium', signal });
  const valid = new Set(pool.filter((i) => i.status !== 'laundry').map((i) => i.id));
  const outfitsOut = (r.outfits || [])
    .map((o) => ({
      ids: [...new Set((o.ids || []).map((a) => alias.toId.get(a.trim().toLowerCase()) || alias.toId.get(a.trim())).filter((id) => id && valid.has(id)))],
      title: (o.title || '').trim(),
      why: (o.why || '').trim(),
      tip: (o.tip || '').trim(),
    }))
    .filter((o) => o.ids.length >= 2);
  return { outfits: outfitsOut, note: (r.note || '').trim(), at: Date.now(), date: dayKey() };
}

export async function evaluatePurchaseAI({ photo, description, price, url, local }, { signal } = {}) {
  const { items, outfits } = getState();
  const pool = items.filter((i) => (i.status || 'active') !== 'archived');
  const alias = aliasMap(pool);
  const content = [];
  if (photo) content.push({ type: 'image', source: { type: 'base64', media_type: photo.mediaType, data: photo.data } });
  const localTxt = local
    ? `Mon moteur local donne ${local.score}/10 (${local.verdict}), ${local.outfits} tenues possibles${local.redundant?.length ? ', doublon possible avec ' + local.redundant.map((i) => alias.toAlias.get(i.id)).join(', ') : ''}.`
    : '';
  content.push({
    type: 'text',
    text:
      `J'hésite à acheter cette pièce${photo ? ' (photo jointe)' : ''}.\n` +
      (description ? `Description : ${description}\n` : '') +
      (price ? `Prix : ${price} €\n` : '') +
      (url ? `Lien (je ne peux pas l'ouvrir pour toi, c'est juste pour info) : ${url}\n` : '') +
      `${localTxt}\n\nMon profil :\n${profileText()}\n\nMon dressing :\n${wardrobeText(pool, outfits, alias)}\n\n` +
      "Dis-moi honnêtement si elle améliorerait mon dressing : avec quoi je la porterais (identifiants), les doublons éventuels, " +
      "les points forts et faibles, une note sur 10 et ton verdict. N'encourage pas un achat inutile.",
  });
  const r = await askJSON({
    system: SYSTEM_STYLIST + " Pour les achats, tu es honnête et exigeant : tu privilégies l'utile et le durable, et tu n'encourages pas la surconsommation.",
    content,
    schema: PURCHASE_SCHEMA,
    effort: 'medium',
    signal,
  });
  const map = (list) => (list || []).map((a) => alias.toId.get(a.trim())).filter(Boolean);
  return {
    ...r,
    category: CAT_IDS.includes(r.category) ? r.category : 'top',
    colors: (r.colors || []).map(normalizeColor).filter(Boolean),
    score: Math.max(0, Math.min(10, Math.round(r.score))),
    pairsWith: map(r.pairsWith),
    redundantWith: map(r.redundantWith),
  };
}

export async function suggestPurchasesAI({ gaps }, { signal } = {}) {
  const { items, outfits, profile } = getState();
  const pool = items.filter((i) => (i.status || 'active') !== 'archived');
  const alias = aliasMap(pool);
  const text =
    `Mon profil :\n${profileText()}\n\nMon dressing :\n${wardrobeText(pool, outfits, alias)}\n\n` +
    (gaps?.length ? `Manques repérés par mon moteur local : ${gaps.map((g) => g.title).join(' ; ')}\n\n` : '') +
    `Propose les achats qui amélioreraient le plus mon dressing, en tenant compte de mon style et de ce que je porte vraiment.` +
    (profile.budget ? ` Mon budget habituel : ${profile.budget}.` : '') +
    ' Préfère des pièces polyvalentes et durables ; la seconde main est une bonne option.';
  const r = await askJSON({ system: SYSTEM_STYLIST, content: [{ type: 'text', text }], schema: SUGGEST_SCHEMA, effort: 'medium', signal });
  return (r.suggestions || []).map((s) => ({
    ...s,
    category: CAT_IDS.includes(s.category) ? s.category : 'top',
    priority: Math.max(1, Math.min(3, Math.round(s.priority || 2))),
    colors: (s.colors || []).filter((c) => PALETTE_NAMES.includes(c)),
  }));
}

export async function stylePortraitAI({ local }, { signal } = {}) {
  const { items, outfits } = getState();
  const pool = items.filter((i) => (i.status || 'active') !== 'archived');
  const alias = aliasMap(pool);
  const text =
    `Mon profil :\n${profileText()}\n\nAnalyse automatique : ${local.title} ; ${local.paletteLabel} ; ${local.formalityLabel}.\n` +
    `Ce que j'ai porté récemment :\n${recentText(outfits, items)}\n\nMon dressing :\n${wardrobeText(pool, outfits, alias)}\n\n` +
    "Rédige mon portrait de style à partir de mon dressing, de ce que je porte vraiment et de mes retours. Sois précis et concret, cite des pièces réelles.";
  const r = await askJSON({ system: SYSTEM_STYLIST, content: [{ type: 'text', text }], schema: PORTRAIT_SCHEMA, effort: 'medium', signal });
  return {
    ...r,
    signature: (r.signature || []).map((a) => alias.toId.get(a.trim())).filter(Boolean),
    palette: (r.palette || []).filter((c) => PALETTE_NAMES.includes(c)),
    at: Date.now(),
    count: pool.length,
  };
}
