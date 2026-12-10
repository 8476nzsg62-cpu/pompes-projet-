// Ajout d'une pièce : photo → détourage & retouche → analyse → fiche. Et lecture d'étiquette.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Spinner, Field } from './kit.js';
import { Icon } from './icons.js';
import { ItemForm, makeIso } from './wardrobe.js';
import { processPhoto, processLabel, toAIImage, rotateBlob } from '../core/image.js';
import { analyzeGarment, readLabel } from '../core/ai.js';
import { CAT, TYPES } from '../core/taxonomy.js';
import { isIOS } from '../core/util.js';
import * as store from '../core/store.js';

const METHOD_LABEL = {
  native: 'Détourage iPhone conservé',
  local: 'Fond retiré automatiquement',
  ai: 'Fond retiré par IA',
  none: 'Photo recadrée et retouchée',
};

export function autoName(d) {
  const type = d.type || CAT[d.category]?.one || 'Pièce';
  const color = d.colors?.[0]?.name;
  return color ? `${type} ${color.toLowerCase()}` : type;
}

function mergeAnalysis(d, a) {
  return {
    ...d,
    name: a.name || d.name,
    category: a.category || d.category,
    type: a.type || d.type,
    colors: a.colors?.length ? a.colors : d.colors,
    pattern: a.pattern || d.pattern,
    material: a.material || d.material,
    warmth: a.warmth || d.warmth,
    formality: a.formality || d.formality,
    seasons: a.seasons?.length ? a.seasons : d.seasons,
    occasions: a.occasions?.length ? a.occasions : d.occasions,
    occasionsAuto: a.occasions?.length ? false : d.occasionsAuto,
    styles: a.styles?.length ? a.styles : d.styles,
    fit: a.fit || d.fit,
    brand: a.brand || d.brand,
    size: a.size || d.size,
    rainOk: a.rainOk || d.rainOk,
    care: a.care || d.care,
    notes: d.notes || a.description || '',
  };
}

function PhotoPick({ icon, title, sub, capture, onFile }) {
  return html`<label class="pick">
    <span class="big"><${Icon} name=${icon} /></span>${title}<small>${sub}</small>
    <input type="file" accept="image/*" capture=${capture ? 'environment' : undefined} onChange=${(e) => { onFile(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
  </label>`;
}

export function AddItemSheet({ id, closing, initial }) {
  const st = useStore();
  const [step, setStep] = useState('pick');
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState(null);
  const [img, setImg] = useState(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [draft, setDraft] = useState(() => store.newItem(initial || {}));
  const [analysis, setAnalysis] = useState(null);
  const [aiErr, setAiErr] = useState('');
  const [labels, setLabels] = useState([]);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const ai = store.aiReady();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function onFile(file) {
    if (!file) return;
    setStep('work');
    setPreview(URL.createObjectURL(file));
    setMsg('Lecture de la photo');
    try {
      const res = await processPhoto(file, { mode: st.settings.cutout, onStep: setMsg });
      setImg({ ...res, displayUrl: URL.createObjectURL(res.display), originalUrl: URL.createObjectURL(res.original) });
      let d = { ...draft, colors: res.colors.map(({ name, hex }) => ({ name, hex })), isCutout: res.cutout };
      if (ai) {
        setMsg('Claude analyse la pièce');
        try {
          const a = await analyzeGarment({ photo: await toAIImage(res.display), label: labels[0] ? await toAIImage(labels[0], 1400) : null });
          setAnalysis(a);
          d = mergeAnalysis(d, a);
        } catch (e) {
          setAiErr(e.message);
        }
      }
      setDraft(d);
      setMsg('');
      setStep('review');
    } catch (e) {
      console.error(e);
      store.toast("Impossible de lire cette photo", { tone: 'bad', icon: 'info' });
      setStep('pick');
    }
  }

  async function onLabel(files) {
    if (!files?.length) return;
    const added = [];
    for (const f of files) added.push(await processLabel(f));
    const all = [...labels, ...added];
    setLabels(all);
    if (ai) {
      try {
        setMsg("Lecture de l'étiquette");
        const r = await readLabel(await Promise.all(all.map((b) => toAIImage(b, 1400))));
        setDraft((d) => ({
          ...d,
          brand: r.brand || d.brand,
          size: r.size || d.size,
          material: r.material || d.material,
          care: r.care || d.care,
          warmth: r.warmthHint || d.warmth,
          notes: [String(d.notes || '').replace(/ ?Composition : [^.]*\./g, ''), r.composition ? `Composition : ${r.composition}.` : ''].filter(Boolean).join(' ').trim(),
        }));
        store.toast('Étiquette lue', { icon: 'tag' });
      } catch (e) {
        store.toast(e.message, { tone: 'bad', icon: 'info' });
      } finally {
        setMsg('');
      }
    } else store.toast(all.length > 1 ? `${all.length} photos d'étiquette jointes` : 'Étiquette jointe à la fiche', { icon: 'tag' });
  }

  async function rotate() {
    if (!img || rotating) return;
    setRotating(true);
    try {
      const [original, display, thumb] = await Promise.all([img.original, img.display, img.thumb].map((b) => rotateBlob(b, 1)));
      URL.revokeObjectURL(img.displayUrl);
      URL.revokeObjectURL(img.originalUrl);
      setImg({ ...img, original, display, thumb, displayUrl: URL.createObjectURL(display), originalUrl: URL.createObjectURL(original) });
    } catch (e) {
      store.toast('Rotation impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setRotating(false);
    }
  }

  async function save(thenQuiz = false) {
    setSaving(true);
    try {
      const item = {
        ...draft,
        name: draft.name.trim() || autoName(draft),
        photo: img ? await store.saveImage(img.original) : null,
        cutout: img ? await store.saveImage(img.display) : null,
        thumb: img ? await store.saveImage(img.thumb) : null,
        labels: await Promise.all(labels.map((b) => store.saveImage(b))),
        isCutout: !!img?.cutout,
        studio: !!img,
        aiQuestions: analysis?.questions || [],
        createdAt: Date.now(),
      };
      item.label = item.labels[0] || null;
      if (TYPES[item.type]) item.category = TYPES[item.type].cat;
      const saved = await store.saveItem(item);
      makeIso(saved).catch((e) => console.warn('Modèle 3D', e));
      closeSheet(id);
      store.toast('Ajoutée à ton dressing', { icon: 'hanger' });
      if (thenQuiz) setTimeout(() => openSheet('quiz', { itemId: saved.id }), 380);
    } finally {
      setSaving(false);
    }
  }

  if (step === 'pick') {
    return html`<${Sheet} id=${id} closing=${closing} title="Nouvelle pièce">
      <div class="pick-grid">
        <${PhotoPick} icon="camera" title="Prendre une photo" sub="Pose la pièce à plat sur un fond uni" capture onFile=${onFile} />
        <${PhotoPick} icon="photo" title="Mes photos" sub="Ou une image détourée" onFile=${onFile} />
      </div>
      <div class="stack" style="margin-top:14px">
        ${isIOS()
          ? html`<div class="hint"><${Icon} name="wand" /><span><b>Astuce iPhone :</b> dans Photos, appuie longuement sur le vêtement puis choisis « Partager » et enregistre l'image : le détourage d'Apple est parfait, et je le garde tel quel.</span></div>`
          : html`<div class="hint"><${Icon} name="wand" /><span>Photographie la pièce à plat sur un drap ou un mur uni : je retire le fond et je la retouche automatiquement.</span></div>`}
        ${ai
          ? html`<div class="hint"><${Icon} name="sparkles" /><span>Claude reconnaîtra le type, les couleurs, la matière et le style, puis préparera ton questionnaire vocal.</span></div>`
          : html`<div class="hint"><${Icon} name="sparkles" /><span>Active Claude dans Profil pour que chaque pièce soit reconnue automatiquement. Sans lui, tu complètes la fiche en quelques bulles.</span></div>`}
        <button class="btn ghost" onClick=${() => setStep('review')}>Ajouter sans photo</button>
      </div>
    <//>`;
  }

  if (step === 'work') {
    return html`<${Sheet} id=${id} closing=${closing} title="Préparation">
      <div class="preview">
        ${preview ? html`<img src=${preview} alt="" style="object-fit:cover" />` : null}
        <div class="scan"></div>
        <div class="step glass row" style="gap:8px"><${Spinner} />${msg}…</div>
      </div>
      <p class="footnote center" style="margin-top:14px">Tout se passe sur ton téléphone${ai ? ', sauf l’analyse par Claude' : ''}.</p>
    <//>`;
  }

  const shown = img ? (showOriginal ? img.originalUrl : img.displayUrl) : null;
  return html`<${Sheet} id=${id} closing=${closing} title="Nouvelle pièce" full
    left=${html`<button class="btn ghost small" onClick=${() => { setStep('pick'); setImg(null); setAnalysis(null); }}>Retour</button>`}
    footer=${html`<button class="btn primary block" disabled=${saving} onClick=${() => save(false)}>${saving ? html`<${Spinner} />` : html`<${Icon} name="check" />`}Ajouter au dressing</button>`}>
    ${img
      ? html`<div class=${'preview' + (img.cutout && !showOriginal ? ' cut' : '')}>
          <img src=${shown} alt="Aperçu" />
          <button class="toggle chip glass small" onClick=${() => setShowOriginal(!showOriginal)}>${showOriginal ? 'Retouchée' : 'Originale'}</button>
          <button class="rotate-btn chip glass small" onClick=${rotate} disabled=${rotating} aria-label="Pivoter la photo">${rotating ? html`<${Spinner} />` : html`<${Icon} name="rotate" />`}Pivoter</button>
        </div>
        <div class="row between" style="margin:10px 4px 0">
          <span class="tag good"><${Icon} name="wand" />${METHOD_LABEL[img.method]}</span>
          ${msg ? html`<span class="footnote row" style="gap:6px"><${Spinner} />${msg}</span>` : null}
        </div>`
      : null}
    ${analysis
      ? html`<div class="tip info" style="margin-top:14px"><${Icon} name="sparkles" /><span><b>Claude :</b> ${analysis.description || 'pièce analysée.'}</span></div>`
      : aiErr
        ? html`<div class="tip" style="margin-top:14px"><${Icon} name="info" /><span>Analyse indisponible : ${aiErr} Complète la fiche à la main ou à la voix.</span></div>`
        : null}
    <div class="stack" style="margin-top:14px">
      <button class="voice-cta" onClick=${() => save(true)} disabled=${saving}>
        <span class="ic"><${Icon} name="mic" /></span>
        <span class="grow"><b>Raconte-moi cette pièce</b><span>Enregistre et lance le questionnaire vocal</span></span>
        <${Icon} name="chevronRight" />
      </button>
      <label class="btn soft block" style="position:relative">
        <${Icon} name="tag" />${labels.length ? `Étiquette : ${labels.length} photo${labels.length > 1 ? 's' : ''} · en ajouter une` : "Photographier l'étiquette"}
        <input type="file" accept="image/*" multiple style="position:absolute;inset:0;opacity:0" onChange=${(e) => { onLabel([...(e.currentTarget.files || [])]); e.currentTarget.value = ''; }} />
      </label>
    </div>
    <${ItemForm} value=${draft} onChange=${setDraft} />
  <//>`;
}

export function LabelSheet({ id, closing, itemId }) {
  const st = useStore();
  const it = st.items.find((i) => i.id === itemId);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [blobs, setBlobs] = useState([]);
  const ai = store.aiReady();
  const urls = useMemo(() => blobs.map((b) => URL.createObjectURL(b)), [blobs]);
  if (!it) return null;
  const onFiles = async (files) => {
    if (!files?.length) return;
    const added = [];
    for (const f of files) added.push(await processLabel(f));
    const all = [...blobs, ...added];
    setBlobs(all);
    if (!ai) return;
    setBusy(true);
    try {
      setRes(await readLabel(await Promise.all(all.map((b) => toAIImage(b, 1400)))));
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info' });
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    const ids = await Promise.all(blobs.map((b) => store.saveImage(b)));
    const labels = [...(it.labels || (it.label ? [it.label] : [])), ...ids];
    const patch = { labels, label: labels[0] || null };
    if (res) {
      if (res.brand) patch.brand = res.brand;
      if (res.size) patch.size = res.size;
      if (res.material) patch.material = res.material;
      if (res.care) patch.care = res.care;
      if (res.warmthHint) patch.warmth = res.warmthHint;
      if (res.composition) patch.notes = [String(it.notes || '').replace(/ ?Composition : [^.]*\./g, ''), `Composition : ${res.composition}.`].filter(Boolean).join(' ').trim();
    }
    await store.saveItem({ ...it, ...patch });
    closeSheet(id);
    store.toast('Fiche mise à jour', { icon: 'tag' });
  };
  const picker = (label, capture) => html`<label class="btn soft block" style="position:relative">
    <${Icon} name=${capture ? 'camera' : 'photo'} />${label}
    <input type="file" accept="image/*" multiple=${!capture} capture=${capture ? 'environment' : undefined} style="position:absolute;inset:0;opacity:0" onChange=${(e) => { onFiles([...(e.currentTarget.files || [])]); e.currentTarget.value = ''; }} />
  </label>`;
  return html`<${Sheet} id=${id} closing=${closing} title="Étiquette"
    footer=${blobs.length ? html`<button class="btn primary block" onClick=${apply} disabled=${busy}>Appliquer à la fiche</button>` : null}>
    <div class="hint"><${Icon} name="info" /><span>Une étiquette a souvent plusieurs pages : ajoute-les toutes (composition, entretien, marque, taille).${ai ? ' Claude les lit ensemble.' : ' Active Claude dans Profil pour les lire automatiquement ; sinon les photos sont jointes à la fiche.'}</span></div>
    ${blobs.length
      ? html`<div class="thumbs" style="margin-top:14px">${urls.map((u) => html`<div class="thumb photo" style="width:96px;height:96px"><div class="art"><img src=${u} alt="Étiquette" /></div></div>`)}</div>`
      : null}
    ${busy ? html`<div class="thinking" style="margin:14px 0 0"><span class="orb-mini"></span>Lecture de ${blobs.length > 1 ? blobs.length + ' photos' : "l'étiquette"}…</div>` : null}
    <div class="stack" style="margin-top:14px">
      ${picker(blobs.length ? 'Photographier une autre page' : "Photographier l'étiquette", true)}
      ${picker('Choisir dans mes photos (plusieurs possibles)', false)}
    </div>
    ${res
      ? html`<div class="card" style="margin-top:14px"><dl style="margin:0">
          ${[['Marque', res.brand], ['Taille', res.size], ['Composition', res.composition], ['Entretien', res.care], ['Fabriqué en', res.madeIn], ['Référence', res.reference]].filter(([, v]) => v).map(([k, v]) => html`<div class="attr"><dt>${k}</dt><dd>${v}</dd></div>`)}
        </dl></div>`
      : null}
  <//>`;
}
