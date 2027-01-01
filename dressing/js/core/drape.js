// Le test de la cabine d'essayage, en calcul : chaque pièce d'une tenue est posée sur ton corps à ses vraies mesures,
// puis on regarde ce que ferait un tailleur : ce qui dépasse, ce qui serre, où ça s'arrête, comment ça tombe selon la matière.
// Une mesure absente de la fiche est estimée d'après le type, la taille et la coupe : on le dit, mais elle ne pèse pas dans le choix des tenues.
// Module pur (sans DOM), testé par tests/run.mjs.
import { typeInfo } from './taxonomy.js';
import { garmentFit } from './morpho.js';
import { hemLong, lowShoe } from './hem.js';
import { clamp } from './util.js';
import { bodyOf } from './mannequin.js';
export { bodyOf };

/* ---------------- Les mesures d'une pièce ---------------- */

// taille M, coupe droite : [longueur, poitrine, carrure, manche]
const TOPS = {
  'T-shirt': [71, 53, 46, 22], 'T-shirt manches longues': [71, 53, 46, 63], 'Débardeur': [70, 51, 38, 0], 'Haut de sport': [70, 53, 46, 22], Polo: [71, 53, 45, 23], Chemise: [76, 55, 46, 64], 'Chemise en lin': [76, 57, 47, 64], 'Col roulé fin': [69, 51, 44, 64],
  Pull: [68, 55, 47, 64], 'Pull col roulé': [68, 54, 46, 64], 'Pull col V': [68, 54, 46, 64], Sweat: [69, 57, 49, 63], Hoodie: [69, 58, 50, 63], Cardigan: [69, 55, 46, 63], 'Gilet sans manches': [66, 54, 40, 0], Polaire: [70, 58, 48, 64],
  'Veste en jean': [64, 56, 47, 63], Blouson: [66, 57, 48, 64], Bomber: [66, 58, 48, 65], 'Veste en cuir': [65, 54, 46, 65], Surchemise: [74, 58, 48, 64], Blazer: [74, 53, 45, 63], 'Veste de costume': [74, 52, 45, 63], Trench: [106, 58, 47, 65], Manteau: [98, 58, 47, 65], Caban: [80, 57, 47, 65], Doudoune: [72, 62, 49, 66], 'Doudoune légère': [68, 57, 47, 65], Parka: [84, 61, 49, 66], 'Imperméable': [84, 60, 48, 66], 'Coupe-vent': [71, 60, 50, 66],
};
const LETTERS = { XXS: -3, XS: -2, S: -1, M: 0, L: 1, XL: 2, XXL: 3, '2XL': 3, '3XL': 4 };
const EASE = { ajuste: -1, droite: 0, ample: 1, oversize: 1.8 };
const cutOf = (it) => { const t = `${it.fit || ''} ${it.type || ''}`; return /oversize/i.test(t) ? 'oversize' : /ample|large|relax|baggy/i.test(t) ? 'ample' : /ajust|slim|skinny|près/i.test(t) ? 'ajuste' : 'droite'; };
/** « 30x30 », « W31 L32 », « 30 inch », « 40 » → [tour de taille US, longueur US]. */
export function waistSize(size) {
  const n = String(size || '').match(/\d+(?:[.,]\d+)?/g)?.map((x) => Number(x.replace(',', '.'))) || [];
  const w = n[0] >= 24 && n[0] <= 37 ? n[0] : n[0] >= 38 && n[0] <= 56 ? n[0] - 10 : null; // taille française → américaine
  return [w, n[1] >= 26 && n[1] <= 38 ? n[1] : null];
}

const BOOK = new WeakMap();
/** La fiche de coupe d'une pièce : ses mesures en cm, et `real` : celles qui viennent de sa fiche. */
export function sheetOf(it) {
  let s = BOOK.get(it);
  if (s) return s;
  const m = it.measures || {}, cut = cutOf(it), e = EASE[cut];
  let g = null;
  if (it.category === 'bottom') {
    const [w0, l0] = waistSize(it.size), w = w0 || 31 + (LETTERS[String(it.size || '').toUpperCase()] || 0) * 2, d = w - 31;
    g = { waistW: w * 1.27 + 1, inseam: (l0 || 31.5) * 2.54, rise: 28 + e * 0.8, thighW: 31 + e * 2.6 + d * 0.6, opening: cut === 'ajuste' ? 16 : 19.5 + e * 3.2 };
    if (/short|bermuda/i.test(it.type || '')) g = { ...g, inseam: 20, opening: 28 };
  } else if (['top', 'knit', 'outer'].includes(it.category)) {
    const [l, c, sh, sl] = TOPS[it.type] || TOPS[{ knit: 'Pull', outer: 'Blouson', top: 'T-shirt' }[it.category]], n = LETTERS[String(it.size || '').toUpperCase().trim()] || 0;
    const short = typeInfo(it.type, it.category).shape === 'shirt' && /courtes|chemisette/i.test(`${it.name} ${it.type}`);
    g = { length: l + n * 2 + Math.max(0, e), chestW: c + n * 3 + e * 3.2, shoulders: sh + n * 1.5 + e * 2, sleeve: short ? 24 : sl ? sl + n - Math.max(0, e) : 0 };
  }
  s = { cut, real: {}, n: 0 };
  if (g) for (const k in g) { const v = Number(m[k]); s[k] = v > 0 ? v : g[k]; if (v > 0) { s.real[k] = true; s.n++; } }
  BOOK.set(it, s);
  return s;
}

/* ---------------- La matière ---------------- */

// tenue : 0 fluide, 1 raide ; poids : 1 léger, 5 lourd ; epais : ce que la couche prend de place (cm de tour)
const STUFF = [
  [/denim|\bjean\b/i, { tenue: 0.75, poids: 4, epais: 1.5 }], [/cuir|simili/i, { tenue: 0.85, poids: 4, epais: 2 }], [/daim|velours/i, { tenue: 0.6, poids: 3.5, epais: 2 }],
  [/cachemire|laine|maille/i, { tenue: 0.25, poids: 3, epais: 3.5 }], [/polaire/i, { tenue: 0.35, poids: 2.5, epais: 4 }], [/\blin\b/i, { tenue: 0.45, poids: 2, epais: 1 }],
  [/viscose|soie|satin|lyocell|tencel/i, { tenue: 0.1, poids: 2, epais: 0.5 }], [/nylon/i, { tenue: 0.45, poids: 1.5, epais: 1 }], [/polyester|synth|gore/i, { tenue: 0.3, poids: 2.5, epais: 1 }],
];
export function clothOf(it) {
  const t = it.type || '', kind = typeInfo(t, it.category).shape;
  if (/^(Jean|Veste en jean|Chemise en jean)$/.test(t)) return STUFF[0][1];
  let m = STUFF.find(([re]) => re.test(it.material || ''))?.[1] || { tenue: 0.4, poids: 2.5, epais: 1 };
  if (it.category === 'knit') m = { ...m, tenue: Math.min(m.tenue, /Sweat|Hoodie/.test(t) ? 0.45 : 0.3), epais: (it.warmth ?? 3) >= 4 ? 5 : /Sweat|Hoodie|Polaire/.test(t) ? 3.5 : 3 };
  if (kind === 'coat' || kind === 'parka' || kind === 'puffer') m = { ...m, poids: 4.5, epais: 6 };
  if (it.category === 'top') m = { ...m, poids: Math.min(m.poids, 2), epais: /épais|heavy|lourd/i.test(it.name || '') ? 1.2 : 0.8 };
  if (/costume|tailoring/i.test(t)) m = { ...m, tenue: Math.min(m.tenue, 0.3), poids: 3 };
  return m;
}

/* ---------------- L'essayage ---------------- */

const FEM = /^(Veste|Chemise|Surchemise|Doudoune|Parka|Polaire|Blouse|Robe|Combinaison|Jupe)/;
/** « la veste en cuir », « le pull »… */
const PLAIN = { top: 'haut', knit: 'pull', outer: 'veste', bottom: 'pantalon' }; // une fiche sans type : le mot de sa famille
export const nameOf = (it) => { const w = it?.type || PLAIN[it?.category] || 'pièce', t = w.toLowerCase(); return /^[aeiouyéèêh]/.test(t) && !/^haut/.test(t) ? `l’${t}` : `${FEM.test(w) || /^(veste|pièce)$/.test(w) ? 'la' : 'le'} ${t}`; };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const cm = (n) => `${Math.max(1, Math.round(Math.abs(n)))} cm`;
const COAT = /^(Manteau|Trench|Parka|Caban|Doudoune|Imperméable)$/;
const SHIRTS = ['shirt', 'blouse'];
const under = (it) => typeInfo(it.type, it.category).shape;
const sole = (it) => (!it ? 3 : lowShoe(it) ? 2 : /Boots|Bottines|Bottes/.test(it.type || '') ? 3.5 : 3);

/**
 * Essaie une tenue. slots : { outer, knit, top, bottom, shoes } ; body, answers : ton profil.
 * out(test) reçoit chaque constat : { key, on: [pièces], text, tone, v, real } — v de −1 (rédhibitoire) à +0.4 (atout), real : toutes les mesures sont vraies.
 * Sans out, renvoie seulement la somme des v (une mesure estimée se dit, mais ne pèse pas) : c'est ce que le moteur utilise.
 */
function run(slots, B, A, prefs, out) {
  let sum = 0;
  const put = (key, on, v, real, tone, text) => { if (real && key !== 'weight') sum += v; if (out) out({ key, on, text: real ? text() : text().replace(/ \(\d+ cm[^)]*\)/g, '').replace(/\bde (\d+ cm)/, 'd’environ $1'), tone, v, real }); }; // une estimation n'annonce pas de centimètres exacts
  const { outer, knit, top, bottom, shoes } = slots;
  const layers = [top, knit, outer].filter(Boolean), S = layers.map(sheetOf);
  // 1. Les couches entre elles : ce qui dépasse, ce qui serre
  for (let i = 1; i < layers.length; i++) {
    const a = layers[i - 1], b = layers[i], x = S[i - 1], y = S[i], both = (k) => !!(x.real[k] && y.real[k]);
    const coat = COAT.test(b.type || ''), shirt = SHIRTS.includes(under(a)), tucked = i === 1 && a === top && shirt && A.tuck === 'often';
    if (!tucked) {
      const d = x.length - y.length, lim = shirt ? 5 : b === outer ? 4 : 3;
      if (d > lim && !both('length')); // au moins une longueur est estimée : rien ne prouve que ça dépasse
      else if (d > lim + 4) put('length', [a, b], -0.45, both('length'), 'bad', () => `${cap(nameOf(a))} dépasse de ${cm(d)} sous ${nameOf(b)} : trop, ça coupe la silhouette.`);
      else if (d > lim) put('length', [a, b], -0.18, both('length'), 'warn', () => `${cap(nameOf(a))} dépasse de ${cm(d)} sous ${nameOf(b)}.`);
      else if (d > 0.5) put('length', [a, b], shirt || a === top ? 0.08 : 0, both('length'), 'good', () => `${cap(nameOf(a))} dépasse juste ce qu’il faut sous ${nameOf(b)} (${cm(d)}).`);
      else put('length', [a, b], 0.08, both('length'), 'good', () => `${cap(nameOf(b))} couvre bien ${nameOf(a)}.`);
    }
    // la place qui reste, une fois l'épaisseur du dessous comptée
    const room = (y.chestW - x.chestW) * 2 - clothOf(a).epais, c = clothOf(b), soft = b.category === 'knit';
    if (room < (soft ? -12 : -8)) put('room', [a, b], -0.4, both('chestW'), 'bad', () => `${cap(nameOf(a))} est plus large que ${nameOf(b)} : le tissu se tasse et fait des bourrelets.`);
    else if (room < (soft ? -7 : -2)) put('room', [a, b], c.tenue > 0.7 ? -0.22 : -0.12, both('chestW'), 'warn', () => `Peu de place pour ${nameOf(a)} sous ${nameOf(b)} : ça sera ajusté.`);
    else if (!soft) put('room', [a, b], 0.12, both('chestW'), 'good', () => `${cap(nameOf(a))} se glisse sans serrer sous ${nameOf(b)}.`);
    // les épaules du dessous doivent tenir dans celles du dessus
    const sh = x.shoulders - y.shoulders;
    if (!soft && sh > 4) put('shoulders', [a, b], -0.2, both('shoulders'), 'warn', () => `Les épaules ${/^l’/.test(nameOf(a)) ? 'de ' + nameOf(a) : nameOf(a).startsWith('le ') ? 'du ' + nameOf(a).slice(3) : 'de ' + nameOf(a)} tombent plus bas que celles de la veste : ça se froisse dans la manche.`);
    if (x.sleeve > 40 && y.sleeve > 40) {
      const over = x.sleeve + x.shoulders / 2 - y.sleeve - y.shoulders / 2, max = shirt ? 2.5 : 1.5;
      if (over > max + 2.5 && both('sleeve') && both('shoulders')) put('sleeve', [a, b], -0.25, true, 'warn', () => `Les manches du dessous dépassent de ${cm(over)} : remonte-les un peu.`);
      else if (over > 0 && over <= max && shirt) put('sleeve', [a, b], 0.06, both('sleeve') && both('shoulders'), 'good', () => 'Le poignet de chemise dépasse d’un centimètre ou deux : parfait.');
    }
    if (coat && x.length > y.length - 4 && a !== top) put('coat', [a, b], -0.15, both('length'), 'warn', () => `${cap(nameOf(b))} s’arrête presque avec ${nameOf(a)} : un manteau doit nettement le couvrir.`);
  }
  if (!layers.length || !bottom) return sum;
  // 2. Où s'arrête le haut : l'œil partage la tenue à cet endroit
  const vis = [...layers].sort((p, q) => sheetOf(q).length - sheetOf(p).length)[0], v = sheetOf(vis), last = layers[layers.length - 1], L = sheetOf(last), P = sheetOf(bottom);
  const foot = sole(shoes), tuckTop = layers.length === 1 && A.tuck === 'often' && last === top;
  const cut = tuckTop ? B.shoulder - (B.inseam + P.rise * 0.93) : v.length * 0.97, share = cut / B.shoulder;
  if (!COAT.test(vis.type || '')) {
    const real = !B.est && !!v.real.length;
    if (share > 0.505) put('split', [vis], -0.28, real, 'warn', () => `${cap(nameOf(vis))} descend bas : jambes plus courtes, buste plus long.`);
    else if (share <= 0.445) put('split', [vis], 0.18, real, 'good', () => `${cap(nameOf(vis))} s’arrête haut : la jambe paraît plus longue.`);
    else put('split', [vis], 0.05, real, 'good', () => 'Le haut s’arrête au bon endroit : la silhouette reste équilibrée.');
  }
  // 3. Largeur en haut contre largeur en bas, avec les vrais chiffres
  const ease = L.chestW * 2 - B.chest, up = clamp((ease - 8) / 24, 0, 1.4), low = clamp((P.opening - 16) / 9, 0, 1.4), realV = !!(L.real.chestW && P.real.opening && B.has.chest), m = clothOf(bottom);
  if (up > 1.05 && low > 1) put('volume', [last, bottom], -0.25, realV, 'warn', () => 'Très large en haut et en bas : la silhouette se perd.');
  else if (up > 0.9 && low < 0.12) put('volume', [last, bottom], -0.18, realV, 'warn', () => 'Haut large sur jambe étroite : la tenue paraît lourde en haut.');
  else if (low >= 0.55 && up <= 0.75) put('volume', [last, bottom], 0.18, realV, 'good', () => `Haut net (${Math.round(L.chestW)} cm de poitrine) sur jambe large (${Math.round(P.opening)} cm en bas) : très bel équilibre.`);
  else put('volume', [last, bottom], 0.1, realV, 'good', () => 'Largeurs du haut et du bas bien accordées.');
  // 4. Le tombé du pantalon : longueur, ouverture, matière et semelle
  if (!/short|bermuda/i.test(bottom.type || '')) {
    const wide = P.opening >= 21.5, real = !!(P.real.inseam && P.real.opening && B.has.inseam);
    const long = P.inseam - B.inseam - (foot - 3), ideal = wide ? [-1, 3.5] : P.opening < 17 ? [-5, 0] : [-3, 2], said = hemLong(bottom, prefs, { measures: false });
    if (said || long > ideal[1] + 3) put('break', [bottom, shoes].filter(Boolean), lowShoe(shoes) ? -0.5 : -0.2, said || real, lowShoe(shoes) ? 'bad' : 'warn', () => `${cap(nameOf(bottom))} est long${said ? '' : ` de ${cm(long - ideal[1])}`} : il ${lowShoe(shoes) ? 'traîne au sol avec ces chaussures plates' : 'plisse sur la chaussure'}.`);
    else if (long < ideal[0] - 4) put('break', [bottom, shoes].filter(Boolean), -0.25, real, 'warn', () => `${cap(nameOf(bottom))} s’arrête ${cm(ideal[0] - long)} trop haut : chevilles découvertes.`);
    else if (long >= ideal[0]) put('break', [bottom, shoes].filter(Boolean), 0.15, real, 'good', () => (long > ideal[1] - 2 ? 'Le bas casse légèrement sur la chaussure : c’est la bonne longueur.' : 'Le bas effleure la chaussure : net et moderne.'));
    if (wide && m.tenue <= 0.35 && m.poids >= 2) put('fall', [bottom], 0.18, !!P.real.opening, 'good', () => `Matière souple et jambe large : ${nameOf(bottom)} tombe droit et bouge bien.`);
    else if (wide && m.tenue >= 0.7) put('fall', [bottom], 0.02, !!P.real.opening, 'info', () => 'Toile raide et jambe large : le bas garde sa forme, avec un vrai volume.');
    else if (P.opening < 17 && m.tenue <= 0.3) put('fall', [bottom], -0.1, !!P.real.opening, 'warn', () => `Matière fluide et jambe étroite : ${nameOf(bottom)} marque la jambe.`);
  }
  // 5. Le poids des matières : une veste lourde demande un bas qui la porte
  const top_ = outer || knit;
  if (top_) {
    const w = clothOf(top_).poids - m.poids;
    if (w >= 2) put('weight', [top_, bottom], -0.12, true, 'warn', () => `${cap(nameOf(top_))} est bien plus lourd${/^la /.test(nameOf(top_)) ? 'e' : ''} que ${nameOf(bottom)} : le bas paraît léger.`);
    else if (Math.abs(w) <= 1 && clothOf(top_).tenue !== m.tenue) put('weight', [top_, bottom], 0.06, true, 'good', () => 'Matières de poids proche et de toucher différent : ça se répond bien.');
  }
  return sum;
}

/** Ce que l'essayage ajoute au score d'une tenue proposée. */
export function drapeScore(slots, prefs = {}) {
  return clamp(run(slots, bodyFor(prefs), prefs.answers || {}, prefs, null), -1.4, 0.6);
}
const BODIES = new WeakMap();
const NOBODY = bodyOf();
function bodyFor(prefs) {
  const b = prefs?.body;
  if (!b || typeof b !== 'object') return NOBODY;
  let r = BODIES.get(b);
  if (!r) BODIES.set(b, (r = bodyOf(b)));
  return r;
}

const ORDER = { bad: 0, warn: 1, good: 2, info: 3 };
/**
 * L'essayage complet, pour l'écran : { note, sure, tests, known, missing }. sure : la note repose surtout sur de vraies mesures.
 * tests : les constats, défauts d'abord ; known : part des constats faits sur de vraies mesures ; missing : les pièces sans aucune mesure.
 */
export function tryOn(slots, prefs = {}) {
  const tests = [];
  let guess = 0; // une mesure estimée pèse deux fois moins, et la note le dit (sure)
  const sum = run(slots, bodyFor(prefs), prefs.answers || {}, prefs, (t) => { tests.push(t); if (!t.real) guess += t.v; });
  const parts = ['outer', 'knit', 'top', 'bottom'].map((k) => slots[k]).filter(Boolean);
  // chaque pièce sur toi, seule : trop courte, trop large…
  let solo = 0;
  for (const it of parts) for (const f of garmentFit(it, prefs.body || {}, prefs.answers || {})) if (f.tone === 'bad' || f.tone === 'warn') {
    if (tests.some((t) => t.on.includes(it) && ((f.key === 'inseam' && t.key === 'break') || (f.key === 'length' && t.key === 'split' && t.v < 0)))) continue;
    solo += f.tone === 'bad' ? 0.25 : 0.08;
    tests.push({ key: `solo-${f.key}`, on: [it], text: `${cap(nameOf(it))}, ${f.label.toLowerCase()} : ${f.text[0].toLowerCase()}${f.text.slice(1)}`, tone: f.tone, v: f.tone === 'bad' ? -0.25 : -0.08, real: true });
  }
  tests.sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || b.real - a.real || Math.abs(b.v) - Math.abs(a.v));
  const solid = tests.filter((t) => t.real).length;
  return {
    note: Math.round(clamp(7.6 + (sum + guess / 2) * 2.4 - Math.min(2, solo * 2.4), 1, 10) * 2) / 2, tests,
    known: tests.length ? solid / tests.length : 0, sure: solid * 2 >= tests.length && !!tests.length, missing: parts.filter((it) => !sheetOf(it).n),
  };
}

/**
 * La pièce à changer pour que la tenue tombe mieux sur toi : { slot, from, to, note } ou null si rien ne fait vraiment mieux.
 * options : { case: [pièces possibles] } ; rate(slots) → la note de la tenue entière (couleurs, météo, style), qui ne doit pas y perdre.
 */
export function bestFit(slots, options, prefs, rate) {
  const was = tryOn(slots, prefs).note, floor = rate(slots);
  let best = null;
  for (const slot in options) for (const to of options[slot]) {
    if (!to || to.id === slots[slot]?.id) continue;
    const next = { ...slots, [slot]: to }, note = tryOn(next, prefs).note;
    if (note < was + 1 || (best && note < best.note)) continue;
    const all = rate(next);
    if (all < floor || (best && note === best.note && all <= best.all)) continue;
    best = { slot, from: slots[slot] || null, to, note, all };
  }
  return best;
}
