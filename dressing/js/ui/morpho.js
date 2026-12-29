// Morphologie et colorimétrie : le grand questionnaire (mensurations puis couleurs), tes résultats,
// et les mesures de chaque vêtement comparées aux tiennes.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet } from './kit.js';
import { Icon } from './icons.js';
import { Mannequin } from './tryon3d.js';
import * as store from '../core/store.js';
import { BODY_FIELDS, BODY, cleanMeasure, sizesFor, sizesLabel, silhouette, garmentFields, garmentFit } from '../core/morpho.js';
import { SEASONS, SEASON, COLOR_QUESTIONS, seasonFromAnswers, seasonOf, wardrobeMatch, paletteFit, nearFace, avoidTip } from '../core/colorimetry.js';
import { colorByName } from '../core/colors.js';

const hexOf = (name) => colorByName(name)?.hex || '#999';
const fmt = (n) => String(n).replace('.', ',');
const shapeName = (sh) => 'Silhouette ' + (sh.name.startsWith('En ') ? 'en ' + sh.name.slice(3) : sh.name.toLowerCase());
const duName = (n) => (/^[aeiouyéèêàâ]/i.test(n) ? 'de l’' : 'du ') + n.toLowerCase();

/* ---------------- Schémas ---------------- */

const BODY_MARKS = {
  height: html`<path d="M176 12v278M170 12h12M170 290h12" />`,
  shoulders: html`<path d="M60 64h80M60 58v12M140 58v12" />`,
  chest: html`<ellipse cx="100" cy="90" rx="37" ry="5" />`,
  waist: html`<ellipse cx="100" cy="146" rx="29" ry="4.5" />`,
  hips: html`<ellipse cx="100" cy="170" rx="33" ry="5" />`,
  neck: html`<ellipse cx="100" cy="53" rx="10" ry="3" />`,
  arm: html`<path d="M60 66 51 118 44 168" />`,
  torso: html`<path d="M90 56v124M84 56h12M94 180h12" />`,
  inseam: html`<path d="M95 186v102M89 186h12M89 288h12" />`,
  thigh: html`<ellipse cx="83" cy="198" rx="16" ry="4" />`,
  foot: html`<path d="M106 294h26M106 290v8M132 290v8" />`,
};

/** Silhouette de face, avec la mesure en cours surlignée. */
export function BodyFigure({ focus }) {
  return html`<svg class="fig body-fig" viewBox="0 0 200 300" aria-hidden="true">
    <g class="fig-body">
      <circle cx="100" cy="28" r="17" />
      <path d="M92 42h16v14H92z" />
      <path d="M62 62c10-6 24-8 38-8s28 2 38 8c4 3 6 8 6 14l-4 52c-1 10-4 22-4 34l-4 14H70l-4-14c0-12-3-24-4-34l-4-52c0-6 2-11 4-14z" />
      <path d="M60 66c-6 4-8 10-9 18l-6 46-4 38c-1 5 6 6 8 1l8-38 9-44z" />
      <path d="M140 66c6 4 8 10 9 18l6 46 4 38c1 5-6 6-8 1l-8-38-9-44z" />
      <path d="M68 172h64l-4 40-4 76H108l-6-96h-4l-6 96H76l-4-76z" />
      <ellipse cx="84" cy="292" rx="12" ry="5" />
      <ellipse cx="116" cy="292" rx="12" ry="5" />
    </g>
    ${focus && BODY_MARKS[focus] ? html`<g class="fig-mark">${BODY_MARKS[focus]}</g>` : null}
  </svg>`;
}

const TOP_MARKS = {
  length: html`<path d="M84 22v158M78 22h12M78 180h12" />`,
  chestW: html`<path d="M54 70h92M54 64v12M146 64v12" />`,
  shoulders: html`<path d="M34 36h132M34 30v12M166 30v12" />`,
  sleeve: html`<path d="M37 37 30 62l6 88" />`,
};
const BOTTOM_MARKS = {
  waistW: html`<path d="M52 18h96M52 12v12M148 12v12" />`,
  inseam: html`<path d="M94 86 90.5 206" />`,
  rise: html`<path d="M108 82V12M102 82h12M102 12h12" />`,
  thighW: html`<path d="M50 86h48M50 80v12M98 80v12" />`,
  opening: html`<path d="M50 202h40M50 196v12M90 196v12" />`,
};

/** Vêtement posé à plat, avec la mesure en cours surlignée. */
export function GarmentFigure({ kind, focus }) {
  if (kind === 'bottom') {
    return html`<svg class="fig garment-fig" viewBox="0 0 200 220" aria-hidden="true">
      <g class="fig-body"><path d="M50 10h100l6 66 -4 134h-50l-4-128h-2l-4 128H48l-4-134z" /><path class="fig-line" d="M50 24h100M100 24v48" /></g>
      ${BOTTOM_MARKS[focus] ? html`<g class="fig-mark">${BOTTOM_MARKS[focus]}</g>` : null}
    </svg>`;
  }
  return html`<svg class="fig garment-fig" viewBox="0 0 200 200" aria-hidden="true">
    <g class="fig-body"><path d="M82 20c4 8 12 12 18 12s14-4 18-12l40 14 6 26 -6 92c-1 6-12 8-20 6l-4-82v104H54V76l-4 82c-8 2-19 0-20-6l-6-92 6-26z" /><path class="fig-line" d="M82 20c4 8 12 12 18 12s14-4 18-12" /></g>
    ${TOP_MARKS[focus] ? html`<g class="fig-mark">${TOP_MARKS[focus]}</g>` : null}
  </svg>`;
}

/* ---------------- Saisie d'une mesure ---------------- */

function MeasureInput({ field, value, onSave, onFocus, autoFocus }) {
  const [txt, setTxt] = useState(value != null ? fmt(value) : '');
  useEffect(() => setTxt(value != null ? fmt(value) : ''), [value]);
  const bad = typedBad(field, txt, txt.trim() ? cleanMeasure(field, txt) : null);
  return html`<span class=${'measure-input' + (bad ? ' bad' : '')}>
    <input type="text" inputmode="decimal" enterkeyhint="next" placeholder="—" value=${txt} autofocus=${autoFocus}
      aria-label=${field.label}
      onFocus=${onFocus}
      onInput=${(e) => setTxt(e.currentTarget.value)}
      onBlur=${() => {
        if (!txt.trim()) return value != null && onSave(null);
        const v = cleanMeasure(field, txt);
        // valeur impossible : on garde l'ancienne
        if (v == null) setTxt(value != null ? fmt(value) : '');
        else if (v !== value) onSave(v);
      }} />
    <small>${field.unit}</small>
  </span>`;
}

/** Erreur seulement quand la saisie ne peut plus devenir valable (« 9 » peut encore devenir « 98 »). */
function typedBad(f, txt, v) {
  const t = txt.trim().replace(',', '.');
  if (!t || v != null) return false;
  const n = Number(t);
  if (!Number.isFinite(n)) return true;
  return n > f.max || String(Math.floor(n)).length >= String(Math.floor(f.min)).length || t.includes('.');
}

async function saveBody(id, v) {
  const body = { ...(store.getState().profile.body || {}) };
  if (v == null) delete body[id];
  else body[id] = v;
  await store.updateProfile({ body });
}

/* ---------------- Le grand questionnaire ---------------- */

const STEPS = [
  { kind: 'intro' },
  ...BODY_FIELDS.map((f) => ({ kind: 'body', f })),
  { kind: 'colorIntro' },
  ...COLOR_QUESTIONS.map((q) => ({ kind: 'color', q })),
  { kind: 'done' },
];
const COLOR_START = STEPS.findIndex((s) => s.kind === 'colorIntro');

export function BigQuizSheet({ id, closing, start }) {
  const st = useStore();
  const [i, setI] = useState(start === 'color' ? COLOR_START : 0);
  const [pick, setPick] = useState(false);
  const step = STEPS[i];
  const body = st.profile.body || {};
  const answers = st.profile.colorimetry?.answers || {};
  const [txt, setTxt] = useState('');
  useEffect(() => {
    if (step.kind === 'body') setTxt(body[step.f.id] != null ? fmt(body[step.f.id]) : '');
  }, [i]);
  const next = () => setI(Math.min(STEPS.length - 1, i + 1));
  const back = () => (pick ? setPick(false) : setI(Math.max(0, i - 1)));
  const progress = i / (STEPS.length - 1);

  const saveAndNext = async () => {
    if (step.kind === 'body') {
      const v = cleanMeasure(step.f, txt);
      if (v != null) await saveBody(step.f.id, v);
    }
    next();
  };
  const answer = async (v) => {
    const c = st.profile.colorimetry || {};
    // une saison choisie à la main est remplacée par le résultat du test
    await store.updateProfile({ colorimetry: { answers: { ...(c.answers || {}), [step.q.id]: v }, season: null } });
    setTimeout(next, 220);
  };
  const chooseSeason = async (sid) => {
    await store.updateProfile({ colorimetry: { ...(st.profile.colorimetry || {}), season: sid } });
    setPick(false);
    setI(STEPS.length - 1);
  };

  let content;
  let footer = null;
  if (step.kind === 'intro') {
    content = html`<div class="q-done">
      <div class="q-done-icon"><${Icon} name="ruler" /></div>
      <h2>Le grand questionnaire</h2>
      <p>D'abord tes mensurations (un mètre de couturière suffit), puis ta colorimétrie. Je compare ensuite tes vêtements à ton corps, je te donne tes tailles, les coupes et les couleurs qui te vont, et mes conseils d'achat en tiennent compte.</p>
      <p class="footnote" style="margin:0">Tout reste sur ton téléphone. Tu peux passer une mesure et y revenir plus tard.</p>
    </div>`;
    footer = html`<div class="btn-row"><button class="btn" style="flex:1 1 auto" onClick=${() => setI(COLOR_START)}>Couleurs seulement</button><button class="btn primary" style="flex:1 1 auto" onClick=${next}>Commencer</button></div>`;
  } else if (step.kind === 'body') {
    const f = step.f;
    const v = txt.trim() ? cleanMeasure(f, txt) : null;
    const bad = typedBad(f, txt, v);
    content = html`<div class="measure-step">
      ${f.fig ? html`<${BodyFigure} focus=${f.fig} />` : html`<div class="q-done-icon" style="margin:6px auto 14px"><${Icon} name="person" /></div>`}
      <h2 class="q-title">${f.label}${f.optional ? html` <small class="muted">(facultatif)</small>` : null}</h2>
      <p class="q-sub">${f.how}</p>
      <label class=${'measure-big' + (bad ? ' bad' : '')}>
        <input type="text" inputmode="decimal" enterkeyhint="next" placeholder="—" value=${txt} key=${f.id}
          onInput=${(e) => setTxt(e.currentTarget.value)} onKeyDown=${(e) => e.key === 'Enter' && saveAndNext()} />
        <span>${f.unit}</span>
      </label>
      ${bad ? html`<p class="footnote center" style="color:var(--bad)">Entre une valeur entre ${f.min} et ${f.max} ${f.unit}.</p>` : null}
    </div>`;
    footer = html`<div class="btn-row"><button class="btn" onClick=${back}>Retour</button><button class="btn" onClick=${next}>Passer</button><button class="btn primary" onClick=${saveAndNext} disabled=${!v}>Suivant</button></div>`;
  } else if (step.kind === 'colorIntro') {
    content = pick
      ? html`<${SeasonPicker} current=${st.profile.colorimetry?.season} onPick=${chooseSeason} />`
      : html`<div class="q-done">
          <div class="q-done-icon"><${Icon} name="palette" /></div>
          <h2>Ta colorimétrie</h2>
          <p>Les couleurs portées près du visage changent tout : certaines t'illuminent, d'autres te fatiguent. 11 questions pour trouver ta saison, à faire de préférence devant un miroir, à la lumière du jour.</p>
        </div>`;
    footer = pick
      ? html`<button class="btn block" onClick=${() => setPick(false)}>Retour</button>`
      : html`<div class="btn-row"><button class="btn" onClick=${() => setPick(true)}>Je connais ma saison</button><button class="btn primary" onClick=${next}>Faire le test</button></div>`;
  } else if (step.kind === 'color') {
    const q = step.q;
    const val = answers[q.id];
    content = html`<h2 class="q-title">${q.q}</h2>
      ${q.sub ? html`<p class="q-sub">${q.sub}</p>` : null}
      <div class="answers">${q.options.map((o) => html`<button type="button" class=${'answer' + (val === o.value ? ' on' : '')} onClick=${() => answer(o.value)}>
        <span><b>${o.label}</b>${o.sub ? html`<small>${o.sub}</small>` : null}</span>${val === o.value ? html`<${Icon} name="check" />` : null}
      </button>`)}</div>`;
    footer = html`<div class="btn-row"><button class="btn" onClick=${back}>Retour</button><button class="btn" onClick=${next}>Passer</button></div>`;
  } else {
    content = html`<${Results} />`;
    footer = html`<button class="btn primary block" onClick=${() => closeSheet(id)}>Terminer</button>`;
  }

  return html`<${Sheet} id=${id} closing=${closing} title=${i < COLOR_START ? 'Tes mensurations' : 'Ta colorimétrie'} full footer=${footer}>
    <div class="bar quiz-bar"><i style=${`width:${Math.max(3, progress * 100)}%`}></i></div>
    ${content}
  <//>`;
}

function SeasonPicker({ current, onPick }) {
  const fams = ['Printemps', 'Été', 'Automne', 'Hiver'];
  return html`<div>
    <h2 class="q-title">Quelle est ta saison ?</h2>
    <p class="q-sub">Si un test ou une analyse te l'a déjà donnée.</p>
    ${fams.map((fam) => html`<div class="season-fam">
      <div class="group-title">${fam}</div>
      <div class="answers">${SEASONS.filter((s) => s.family === fam).map((s) => html`<button type="button" class=${'answer season-answer' + (current === s.id ? ' on' : '')} onClick=${() => onPick(s.id)}>
        <span><b>${s.name}</b><span class="mini-palette">${s.best.slice(0, 6).map((c) => html`<i style=${`background:${hexOf(c)}`}></i>`)}</span></span>
        ${current === s.id ? html`<${Icon} name="check" />` : null}
      </button>`)}</div>
    </div>`)}
  </div>`;
}

/** Résumé : silhouette, tailles, saison. */
function Results() {
  const st = useStore();
  const body = st.profile.body || {};
  const sil = silhouette(body);
  const sizes = sizesFor(body);
  const season = seasonOf(st.profile);
  return html`<div class="results">
    <div class="q-done" style="padding-bottom:0"><div class="q-done-icon"><${Icon} name="checkCircle" /></div><h2>C'est noté</h2>
      <p>Tes tenues, tes vêtements et mes conseils d'achat en tiennent compte dès maintenant.</p></div>
    ${sil?.shape || sizesLabel(sizes)
      ? html`<button class="card result-card" onClick=${() => openSheet('morpho')}>
          <span class="result-ic"><${Icon} name="person" /></span>
          <span class="grow"><b>${sil?.shape ? shapeName(sil.shape) : 'Ta morphologie'}</b><span>${sizesLabel(sizes) || 'Ajoute ton tour de poitrine pour ta taille'}</span></span>
          <${Icon} name="chevronRight" class="chev" />
        </button>`
      : null}
    ${season
      ? html`<button class="card result-card" onClick=${() => openSheet('colorimetry')}>
          <span class="result-ic" style=${`background:${hexOf(season.best[0])};color:#fff`}><${Icon} name="palette" /></span>
          <span class="grow"><b>${season.name}</b><span class="mini-palette">${[...season.best.slice(0, 5), ...season.neutrals.slice(0, 3)].map((c) => html`<i style=${`background:${hexOf(c)}`}></i>`)}</span></span>
          <${Icon} name="chevronRight" class="chev" />
        </button>`
      : null}
  </div>`;
}

/* ---------------- Ma morphologie ---------------- */

export function MorphoSheet({ id, closing }) {
  const st = useStore();
  const body = st.profile.body || {};
  const [focus, setFocus] = useState(null);
  const [flat, setFlat] = useState(false); // pas de 3D sur cet appareil
  const sil = silhouette(body);
  const sizes = sizesFor(body);
  const f = focus ? BODY[focus] : null;
  return html`<${Sheet} id=${id} closing=${closing} title="Ma morphologie" full>
    ${flat
      ? null
      : html`<${Mannequin} slots=${{}} body=${body} mini onFail=${() => setFlat(true)}><p class="tryon-cap">${body.height ? 'Ton mannequin, à tes mesures' : 'Un mannequin moyen : ajoute ta taille pour qu’il te ressemble'}</p><//>`}
    ${sil
      ? html`<div class="card morpho-card">
          <div class="row between"><b class="morpho-shape">${sil.shape ? shapeName(sil.shape) : 'Ta silhouette'}</b>${sil.tags.map((t) => html`<span class="tag accent">${t}</span>`)}</div>
          ${sil.shape ? html`<p class="footnote" style="margin:2px 0 0">${sil.shape.sub}</p>` : null}
          ${sizesLabel(sizes) ? html`<p class="morpho-sizes"><${Icon} name="ruler" />${sizesLabel(sizes)}${sizes.topEstimated ? ' (taille estimée)' : ''}</p>` : null}
          ${sizes.topWhy ? html`<p class="footnote" style="margin:0">${sizes.topWhy}</p>` : null}
          <ul class="bullets">${sil.tips.map((t) => html`<li>${t}</li>`)}</ul>
          <p class="footnote" style="margin:0">Les tailles varient d'une marque à l'autre : vérifie toujours leur guide des tailles.</p>
        </div>`
      : html`<div class="hint"><${Icon} name="info" /><span>Commence par ta taille, ton tour de poitrine et ton tour de taille : j'en déduis ta silhouette et tes tailles.</span></div>`}
    <div class="card how-card sticky">
      <${BodyFigure} focus=${f?.fig} />
      <div><b>${f ? f.label : 'Comment mesurer'}</b><p class="footnote" style="margin:4px 0 0;line-height:1.45">${f ? f.how : 'Touche une mesure pour voir où et comment la prendre. Mètre souple, debout, sans serrer.'}</p></div>
    </div>
    <div class="group measure-list">
      ${BODY_FIELDS.map((fl) => html`<div class=${'cell no-icon' + (focus === fl.id ? ' focus' : '')}>
        <span class="label">${fl.label}</span>
        <${MeasureInput} field=${fl} value=${body[fl.id]} onFocus=${() => setFocus(fl.id)} onSave=${(v) => saveBody(fl.id, v)} />
      </div>`)}
    </div>
    <button class="btn soft block" style="margin-top:14px" onClick=${() => openSheet('bigquiz')}><${Icon} name="ruler" />Refaire le questionnaire pas à pas</button>
  <//>`;
}

/* ---------------- Ma colorimétrie ---------------- */

function SwatchRow({ title, names, tone }) {
  return html`<div class="swatch-block">
    <div class="swatch-title">${title}</div>
    <div class="swatch-row">${names.map((n) => html`<span class=${'swatch-chip' + (tone ? ' ' + tone : '')}><i style=${`background:${hexOf(n)}`}></i>${n}</span>`)}</div>
  </div>`;
}

export function ColorSheet({ id, closing }) {
  const st = useStore();
  const [picking, setPicking] = useState(false);
  const c = st.profile.colorimetry;
  const season = seasonOf(st.profile);
  const test = useMemo(() => seasonFromAnswers(c?.answers || {}), [c]);
  const match = useMemo(() => (season ? wardrobeMatch(st.items, season) : null), [season, st.items]);
  const choose = async (sid) => {
    await store.updateProfile({ colorimetry: { ...(c || {}), season: sid } });
    setPicking(false);
  };
  if (!season || picking) {
    return html`<${Sheet} id=${id} closing=${closing} title="Ma colorimétrie" full>
      ${picking
        ? html`<${SeasonPicker} current=${c?.season} onPick=${choose} />
          <button class="btn block" style="margin-top:14px" onClick=${() => setPicking(false)}>Annuler</button>`
        : html`<div class="q-done">
            <div class="q-done-icon"><${Icon} name="palette" /></div>
            <h2>Trouve ta saison</h2>
            <p>11 questions sur ta peau, tes cheveux et tes yeux pour savoir quelles couleurs t'illuminent près du visage.</p>
            <div class="stack" style="width:100%">
              <button class="btn primary block" onClick=${() => openSheet('bigquiz', { start: 'color' })}>Faire le test</button>
              <button class="btn block" onClick=${() => setPicking(true)}>Je connais ma saison</button>
            </div>
          </div>`}
    <//>`;
  }
  return html`<${Sheet} id=${id} closing=${closing} title="Ma colorimétrie" full>
    <div class="season-hero" style=${`--c1:${hexOf(season.best[0])};--c2:${hexOf(season.best[1])};--c3:${hexOf(season.neutrals[0])}`}>
      <span class="footnote">${c?.season ? 'Ta saison' : 'D’après ton test'}</span>
      <h2>${season.name}</h2>
      <p>${season.desc}</p>
      ${!c?.season && test && !test.sure ? html`<p class="footnote" style="margin:6px 0 0">Tu es proche aussi ${duName(test.second.name)} : vos couleurs communes te vont très bien.</p>` : null}
    </div>
    <div class="card">
      <${SwatchRow} title="Tes meilleures couleurs" names=${season.best} />
      <${SwatchRow} title="Tes bases" names=${season.neutrals} />
      <${SwatchRow} title="À éviter près du visage" names=${season.avoid} tone="avoid" />
      <ul class="bullets" style="margin-bottom:0">
        <li>Ton blanc : <b>${season.white.toLowerCase()}</b>. Ton foncé : <b>${season.dark.toLowerCase()}</b>. Ton métal : <b>${season.metal.toLowerCase()}</b>.</li>
        <li>Les couleurs à éviter restent possibles en bas (pantalon, chaussures) : seul le haut, près du visage, compte vraiment.</li>
      </ul>
    </div>
    ${match?.total
      ? html`<div class="card">
          <div class="row between"><b>Ton dressing</b><span class="tag ${match.share >= 0.5 ? 'good' : 'warn'}">${Math.round(match.share * 100)} % dans tes couleurs</span></div>
          ${match.bad.length
            ? html`<p class="footnote" style="margin:8px 0 6px;line-height:1.45">${match.bad.length > 1 ? `${match.bad.length} hauts` : 'Un haut'} dans une couleur à éviter près du visage : ${match.bad.slice(0, 4).map((i) => i.name).join(', ')}${match.bad.length > 4 ? '…' : ''}. ${avoidTip(season)}</p>`
            : html`<p class="footnote" style="margin:8px 0 0">Aucun de tes hauts n'est dans une couleur à éviter. Bravo.</p>`}
        </div>`
      : null}
    <p class="group-foot">Je mets en avant tes meilleures couleurs dans les tenues et dans les idées d'achat, et je n'en propose plus qui te ternissent près du visage (sauf celles que tu as dit aimer).</p>
    <div class="btn-row" style="margin-top:6px">
      <button class="btn" onClick=${() => setPicking(true)}>Changer de saison</button>
      <button class="btn" onClick=${() => openSheet('bigquiz', { start: 'color' })}>Refaire le test</button>
    </div>
  <//>`;
}

/* ---------------- Les mesures d'un vêtement ---------------- */

const TONE_ICON = { good: 'checkCircle', warn: 'info', bad: 'info', info: 'ruler' };

/** « Épaules » + « Épaules à ta carrure. » → « Épaules : à ta carrure. » */
const fitText = (v) => {
  const t = v.text.startsWith(v.label + ' ') ? v.text.slice(v.label.length + 1) : v.text;
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function FitList({ verdicts }) {
  return html`<ul class="fit-list">${verdicts.map((v) => html`<li class=${v.tone}><${Icon} name=${TONE_ICON[v.tone]} /><span><b>${v.label}</b> ${fitText(v)}${v.est ? html` <small>(estimé d'après ta taille)</small>` : null}</span></li>`)}</ul>`;
}

export function MeasureSheet({ id, closing, itemId }) {
  const st = useStore();
  const it = st.items.find((i) => i.id === itemId);
  const [focus, setFocus] = useState(null);
  if (!it) return null;
  const fields = garmentFields(it);
  const kind = it.category === 'bottom' ? 'bottom' : 'top';
  const body = st.profile.body || {};
  const verdicts = garmentFit(it, body, st.profile.answers || {});
  const f = fields.find((x) => x.id === focus);
  const save = async (fid, v) => {
    const cur = store.getState().items.find((i) => i.id === itemId);
    const measures = { ...(cur.measures || {}) };
    if (v == null) delete measures[fid];
    else measures[fid] = v;
    await store.saveItem({ ...cur, measures });
  };
  const hasBody = Object.keys(body).length > 0;
  return html`<${Sheet} id=${id} closing=${closing} title="Mesures" full>
    <p class="muted" style="margin:2px 4px 12px;font-size:15px;line-height:1.45">Pose « ${it.name} » bien à plat, sans tirer dessus, et mesure en ligne droite.</p>
    <div class="card how-card sticky">
      <${GarmentFigure} kind=${kind} focus=${f?.fig} />
      <div><b>${f ? f.label : 'Comment mesurer'}</b><p class="footnote" style="margin:4px 0 0;line-height:1.45">${f ? f.how : 'Touche une mesure pour voir où la prendre.'}</p></div>
    </div>
    <div class="group measure-list">
      ${fields.map((fl) => html`<div class=${'cell no-icon' + (focus === fl.id ? ' focus' : '')}>
        <span class="label">${fl.label}</span>
        <${MeasureInput} field=${fl} value=${it.measures?.[fl.id]} onFocus=${() => setFocus(fl.id)} onSave=${(v) => save(fl.id, v)} />
      </div>`)}
    </div>
    <h3 class="group-title" style="margin-top:20px">Sur toi</h3>
    ${!hasBody
      ? html`<div class="hint"><${Icon} name="info" /><span>Ajoute tes mensurations pour savoir si cette pièce est courte, longue ou serrée sur toi. <button class="link-btn" onClick=${() => openSheet('morpho')}>Mes mensurations</button></span></div>`
      : verdicts.length
        ? html`<div class="card"><${FitList} verdicts=${verdicts} /></div>`
        : html`<p class="footnote" style="margin:0 4px">Entre au moins une longueur ou une largeur : je la compare à tes mesures.</p>`}
  <//>`;
}

/** Bloc « Sur toi » de la fiche d'une pièce : couleur (colorimétrie) et coupe (mesures). */
export function OnYouCard({ item }) {
  const st = useStore();
  const season = seasonOf(st.profile);
  const body = st.profile.body || {};
  const measurable = garmentFields(item).length > 0;
  const verdicts = useMemo(() => garmentFit(item, body, st.profile.answers || {}), [item, body, st.profile.answers]);
  const cname = item.colors?.[0]?.name;
  const pf = season && cname && nearFace(item) ? paletteFit(cname, season) : 0;
  const colorLine = pf > 0
    ? { label: 'Couleur', text: season.best.includes(cname) ? `Une de tes meilleures couleurs (${season.name}).` : `Une de tes bases (${season.name}).`, tone: 'good' }
    : pf < 0
      ? { label: 'Couleur', text: `À éviter près du visage pour un ${season.name.toLowerCase()}. ${avoidTip(season)}`, tone: 'warn' }
      : null;
  if (!colorLine && !measurable) return null;
  const all = [...(colorLine ? [colorLine] : []), ...verdicts];
  return html`<section class="section">
    <h2 class="section-title">Sur toi</h2>
    <div class="card">
      ${all.length ? html`<${FitList} verdicts=${all} />` : html`<p class="footnote" style="margin:0 0 10px;line-height:1.45">Mesure cette pièce : je te dirai si elle est courte, longue ou serrée sur toi.</p>`}
      ${measurable ? html`<button class="btn small soft" style="margin-top:${all.length ? 10 : 0}px" onClick=${() => openSheet('measures', { itemId: item.id })}><${Icon} name="ruler" />${item.measures && Object.keys(item.measures).length ? 'Modifier les mesures' : 'Mesurer cette pièce'}</button>` : null}
    </div>
  </section>`;
}

/** Carte du profil : accès au questionnaire et aux résultats. */
export function MorphoColorCard() {
  const st = useStore();
  const body = st.profile.body || {};
  const season = seasonOf(st.profile);
  const sil = silhouette(body);
  const sizes = sizesLabel(sizesFor(body));
  if (!Object.keys(body).length && !season) {
    return html`<button class="card bigquiz-cta" onClick=${() => openSheet('bigquiz')}>
      <span class="result-ic"><${Icon} name="ruler" /></span>
      <span class="grow"><b>Ta morphologie et tes couleurs</b><span>Le grand questionnaire : tes mensurations et ta colorimétrie, pour des tailles, des coupes et des couleurs faites pour toi.</span></span>
      <${Icon} name="chevronRight" class="chev" />
    </button>`;
  }
  return html`<div class="group" style="margin-top:14px">
    <button class="cell" onClick=${() => openSheet('morpho')}><span class="ic" style="background:#30b0c7"><${Icon} name="ruler" /></span><span class="label">Ma morphologie</span><span class="value">${sil?.shape ? sil.shape.name : sizes || 'À compléter'}</span><${Icon} name="chevronRight" class="chev" /></button>
    <button class="cell" onClick=${() => openSheet('colorimetry')}><span class="ic" style=${`background:${season ? hexOf(season.best[0]) : '#af52de'}`}><${Icon} name="palette" /></span><span class="label">Ma colorimétrie</span><span class="value">${season ? season.name : 'À faire'}</span><${Icon} name="chevronRight" class="chev" /></button>
  </div>`;
}
