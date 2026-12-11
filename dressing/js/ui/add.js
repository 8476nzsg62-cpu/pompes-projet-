// Ajout d'une pièce : photo → détourage & retouche → fiche. Et lecture d'étiquette.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Spinner, Field } from './kit.js';
import { Icon } from './icons.js';
import { ItemForm, makeIso } from './wardrobe.js';
import { processPhoto, processLabel, rotateBlob } from '../core/image.js';
import { CAT, TYPES } from '../core/taxonomy.js';
import { parseRef, splitRefs } from '../core/refs.js';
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
  const [labels, setLabels] = useState([]);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [refText, setRefText] = useState('');
  const refs = useMemo(() => splitRefs(refText).map(parseRef).filter(Boolean), [refText]);
  const refOk = refs.filter((r) => r.ok);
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
      const d = { ...draft, colors: res.colors.map(({ name, hex }) => ({ name, hex })), isCutout: res.cutout };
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
    store.toast(all.length > 1 ? `${all.length} photos d'étiquette jointes` : 'Étiquette jointe à la fiche', { icon: 'tag' });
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

  async function saveRefs() {
    if (!refOk.length) return;
    setSaving(true);
    try {
      for (const r of refOk) {
        const saved = await store.saveItem(store.newItem({ ...r.item, createdAt: Date.now() }));
        await makeIso(saved).catch((e) => console.warn('Modèle 3D', e));
      }
      closeSheet(id);
      store.toast(refOk.length > 1 ? `${refOk.length} pièces ajoutées, avec leur modèle 3D` : 'Ajoutée à ton dressing, avec son modèle 3D', { icon: 'hanger' });
    } finally {
      setSaving(false);
    }
  }

  if (step === 'ref') {
    return html`<${Sheet} id=${id} closing=${closing} title="Depuis une référence"
      left=${html`<button class="btn ghost small" onClick=${() => setStep('pick')}>Retour</button>`}
      footer=${html`<button class="btn primary block" disabled=${saving || !refOk.length} onClick=${saveRefs}>${saving ? html`<${Spinner} />Création des modèles 3D` : html`<${Icon} name="check" />${refOk.length > 1 ? `Ajouter les ${refOk.length} pièces` : 'Ajouter au dressing'}`}</button>`}>
      <p class="muted" style="margin:0 2px 10px">Marque, modèle, couleur… une pièce par ligne ou séparées par des virgules. Pas besoin de photo : je crée la fiche et son modèle 3D.</p>
      <textarea class="textarea" rows="4" placeholder="Ex. : New Balance 2002R grise, Nike Killshot 2 blanche logo bleu marine, derbies noires en cuir" value=${refText} onInput=${(e) => setRefText(e.currentTarget.value)}></textarea>
      ${refs.length
        ? html`<div class="group" style="margin-top:14px">
            ${refs.map((r, i) => r.ok
              ? html`<div class="cell static" key=${i}>
                  <span class="ic" style=${`background:${r.item.colors?.[0]?.hex || '#8e8e93'};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></span>
                  <span class="label"><b style="font-weight:600">${r.item.name}</b><br /><span class="caption">${[r.item.type, r.item.material, r.ref ? 'modèle reconnu' : null].filter(Boolean).join(' · ')}</span></span>
                </div>`
              : html`<div class="cell static" key=${i}>
                  <span class="ic" style="background:#ff9f0a"><${Icon} name="info" /></span>
                  <span class="label">${r.raw}<br /><span class="caption">Type non reconnu : précise baskets, derbies, jean, pull…</span></span>
                </div>`)}
          </div>`
        : html`<div class="hint" style="margin-top:14px"><${Icon} name="mic" /><span>Touche le micro du clavier pour dicter. Je reconnais les modèles courants (2002R, Killshot, Gazelle, Samba, Air Force 1, Stan Smith…), les couleurs du logo, des lacets et de la semelle.</span></div>`}
    <//>`;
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
        <button class="btn" onClick=${() => setStep('ref')}><${Icon} name="search" />Depuis une référence (sans photo)</button>
        <button class="btn ghost" onClick=${() => setStep('review')}>Remplir la fiche à la main</button>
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
      <p class="footnote center" style="margin-top:14px">Tout se passe sur ton téléphone.</p>
    <//>`;
  }

  const shown = img ? (showOriginal ? img.originalUrl : img.displayUrl) : null;
  return html`<${Sheet} id=${id} closing=${closing} title="Nouvelle pièce" full
    left=${html`<button class="btn ghost small" onClick=${() => { setStep('pick'); setImg(null); }}>Retour</button>`}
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
  const [blobs, setBlobs] = useState([]);
  const urls = useMemo(() => blobs.map((b) => URL.createObjectURL(b)), [blobs]);
  if (!it) return null;
  const onFiles = async (files) => {
    if (!files?.length) return;
    const added = [];
    for (const f of files) added.push(await processLabel(f));
    const all = [...blobs, ...added];
    setBlobs(all);
  };
  const apply = async () => {
    const ids = await Promise.all(blobs.map((b) => store.saveImage(b)));
    const labels = [...(it.labels || (it.label ? [it.label] : [])), ...ids];
    const patch = { labels, label: labels[0] || null };
    await store.saveItem({ ...it, ...patch });
    closeSheet(id);
    store.toast('Fiche mise à jour', { icon: 'tag' });
  };
  const picker = (label, capture) => html`<label class="btn soft block" style="position:relative">
    <${Icon} name=${capture ? 'camera' : 'photo'} />${label}
    <input type="file" accept="image/*" multiple=${!capture} capture=${capture ? 'environment' : undefined} style="position:absolute;inset:0;opacity:0" onChange=${(e) => { onFiles([...(e.currentTarget.files || [])]); e.currentTarget.value = ''; }} />
  </label>`;
  return html`<${Sheet} id=${id} closing=${closing} title="Étiquette"
    footer=${blobs.length ? html`<button class="btn primary block" onClick=${apply}>Appliquer à la fiche</button>` : null}>
    <div class="hint"><${Icon} name="info" /><span>Une étiquette a souvent plusieurs pages : ajoute-les toutes (composition, entretien, marque, taille) : elles sont jointes à la fiche.</span></div>
    ${blobs.length
      ? html`<div class="thumbs" style="margin-top:14px">${urls.map((u) => html`<div class="thumb photo" style="width:96px;height:96px"><div class="art"><img src=${u} alt="Étiquette" /></div></div>`)}</div>`
      : null}
    <div class="stack" style="margin-top:14px">
      ${picker(blobs.length ? 'Photographier une autre page' : "Photographier l'étiquette", true)}
      ${picker('Choisir dans mes photos (plusieurs possibles)', false)}
    </div>
  <//>`;
}

/** Préciser le modèle exact d'une pièce existante (« 2002R Protection Pack Rain Cloud ») : fiche et modèle 3D mis à jour. */
export function ItemRefSheet({ id, closing, itemId }) {
  const st = useStore();
  const it = st.items.find((i) => i.id === itemId);
  const fromNotes = (it?.notes || '').match(/référence « (.+?) »/)?.[1];
  const [text, setText] = useState(() => it?.ref || fromNotes || it?.name || '');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseRef(text), [text]);
  if (!it) return html`<${Sheet} id=${id} closing=${closing} title="Modèle exact"><p class="muted">Pièce introuvable.</p><//>`;
  async function apply() {
    if (!parsed?.ok || busy) return;
    setBusy(true);
    try {
      const cur = store.getState().items.find((i) => i.id === itemId) || it;
      const prevRef = cur.ref || fromNotes;
      const prevAuto = cur.refName || (prevRef ? parseRef(prevRef)?.item?.name : null);
      const p = parsed.item;
      const next = {
        ...cur,
        brand: p.brand || cur.brand,
        type: p.type || cur.type,
        category: p.category || cur.category,
        colors: p.colors?.length ? p.colors : cur.colors,
        material: p.material || cur.material,
        styles: cur.styles?.length ? cur.styles : p.styles,
        name: !cur.name || cur.name === prevAuto ? p.name : cur.name,
        ref: p.ref,
        refName: p.refName,
        notes: /Ajoutée depuis la référence « .+? »\./.test(cur.notes || '') ? cur.notes.replace(/Ajoutée depuis la référence « .+? »\./, p.notes) : cur.notes,
      };
      if (p.mesh) next.mesh = p.mesh;
      else delete next.mesh;
      if (p.meshRev) next.meshRev = p.meshRev;
      else delete next.meshRev;
      const saved = await store.saveItem(next);
      await makeIso(saved).catch((e) => console.warn('Modèle 3D', e));
      closeSheet(id);
      store.toast('Fiche et modèle 3D mis à jour', { icon: 'cube' });
    } finally {
      setBusy(false);
    }
  }
  return html`<${Sheet} id=${id} closing=${closing} title="Modèle exact"
    footer=${html`<button class="btn primary block" disabled=${busy || !parsed?.ok} onClick=${apply}>${busy ? html`<${Spinner} />Mise à jour du modèle 3D` : html`<${Icon} name="check" />Appliquer`}</button>`}>
    <p class="muted" style="margin:0 2px 10px">Écris la référence exacte, avec le nom du coloris si tu l'as (ex. : « New Balance 2002R Protection Pack Rain Cloud »).</p>
    <textarea class="textarea" rows="3" value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
    ${parsed?.ok
      ? html`<div class="group" style="margin-top:14px"><div class="cell static">
          <span class="ic" style=${`background:${parsed.item.colors?.[0]?.hex || '#8e8e93'};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></span>
          <span class="label"><b style="font-weight:600">${parsed.item.name}</b><br /><span class="caption">${[parsed.item.type, parsed.item.material, parsed.ref ? 'modèle reconnu' : null].filter(Boolean).join(' · ')}</span></span>
        </div></div>`
      : text.trim()
        ? html`<p class="footnote" style="margin:12px 4px 0">Type non reconnu : précise baskets, derbies, boots…</p>`
        : null}
  <//>`;
}
