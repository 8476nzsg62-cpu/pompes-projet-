// Ajout d'une pièce : photo → détourage & retouche → analyse → fiche. Et lecture d'étiquette.
import { html, useState, useEffect, useStore, openSheet, closeSheet, Sheet, Spinner, Field } from './kit.js';
import { Icon } from './icons.js';
import { ItemForm } from './wardrobe.js';
import { processPhoto, processLabel, toAIImage } from '../core/image.js';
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
  const [label, setLabel] = useState(null);
  const [saving, setSaving] = useState(false);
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
          const a = await analyzeGarment({ photo: await toAIImage(res.display), label: label ? await toAIImage(label, 1400) : null });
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

  async function onLabel(file) {
    if (!file) return;
    const blob = await processLabel(file);
    setLabel(blob);
    if (ai) {
      try {
        setMsg("Lecture de l'étiquette");
        const r = await readLabel(await toAIImage(blob, 1400));
        setDraft((d) => ({
          ...d,
          brand: r.brand || d.brand,
          size: r.size || d.size,
          material: r.material || d.material,
          care: r.care || d.care,
          warmth: r.warmthHint || d.warmth,
          notes: [d.notes, r.composition ? `Composition : ${r.composition}.` : ''].filter(Boolean).join(' '),
        }));
        store.toast('Étiquette lue', { icon: 'tag' });
      } catch (e) {
        store.toast(e.message, { tone: 'bad', icon: 'info' });
      } finally {
        setMsg('');
      }
    } else store.toast('Étiquette jointe à la fiche', { icon: 'tag' });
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
        label: label ? await store.saveImage(label) : null,
        isCutout: !!img?.cutout,
        aiQuestions: analysis?.questions || [],
        createdAt: Date.now(),
      };
      if (TYPES[item.type]) item.category = TYPES[item.type].cat;
      const saved = await store.saveItem(item);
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
        <${Icon} name="tag" />${label ? 'Étiquette ajoutée ✓' : "Photographier l'étiquette"}
        <input type="file" accept="image/*" capture="environment" style="position:absolute;inset:0;opacity:0" onChange=${(e) => { onLabel(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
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
  const [blob, setBlob] = useState(null);
  const [url, setUrl] = useState(null);
  const ai = store.aiReady();
  if (!it) return null;
  const onFile = async (file) => {
    if (!file) return;
    const b = await processLabel(file);
    setBlob(b);
    setUrl(URL.createObjectURL(b));
    if (!ai) return;
    setBusy(true);
    try {
      setRes(await readLabel(await toAIImage(b, 1400)));
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info' });
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    const labelId = blob ? await store.saveImage(blob) : it.label;
    const patch = { label: labelId };
    if (res) {
      if (res.brand) patch.brand = res.brand;
      if (res.size) patch.size = res.size;
      if (res.material) patch.material = res.material;
      if (res.care) patch.care = res.care;
      if (res.warmthHint) patch.warmth = res.warmthHint;
      if (res.composition) patch.notes = [it.notes, `Composition : ${res.composition}.`].filter(Boolean).join(' ');
    }
    await store.saveItem({ ...it, ...patch });
    closeSheet(id);
    store.toast('Fiche mise à jour', { icon: 'tag' });
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Étiquette"
    footer=${blob ? html`<button class="btn primary block" onClick=${apply}>Appliquer à la fiche</button>` : null}>
    ${!blob
      ? html`<div class="pick-grid">
          <${PhotoPick} icon="camera" title="Photographier" sub="Étiquette bien à plat et nette" capture onFile=${onFile} />
          <${PhotoPick} icon="photo" title="Mes photos" sub="Photo déjà prise" onFile=${onFile} />
        </div>
        <div class="hint" style="margin-top:14px"><${Icon} name="info" /><span>${ai ? 'Claude lit la marque, la taille, la composition et traduit les symboles d’entretien.' : 'Active Claude dans Profil pour lire l’étiquette automatiquement. Sans lui, la photo est simplement jointe à la fiche.'}</span></div>`
      : html`<div class="preview"><img src=${url} alt="Étiquette" style="object-fit:cover" />${busy ? html`<div class="scan"></div><div class="step glass row" style="gap:8px"><${Spinner} />Lecture…</div>` : null}</div>
        ${res
          ? html`<div class="card" style="margin-top:14px"><dl style="margin:0">
              ${[['Marque', res.brand], ['Taille', res.size], ['Composition', res.composition], ['Entretien', res.care], ['Fabriqué en', res.madeIn], ['Référence', res.reference]].filter(([, v]) => v).map(([k, v]) => html`<div class="attr"><dt>${k}</dt><dd>${v}</dd></div>`)}
            </dl></div>`
          : null}`}
  <//>`;
}
