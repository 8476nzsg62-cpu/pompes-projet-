// Onglet « Dressing », fiche d'une pièce et formulaire d'édition.
import { html, useState, useEffect, useMemo, useRef, useStore, openSheet, closeSheet, Sheet, Chips, ItemArt, isPhoto, visual, Spinner, Empty, Scale, Stars, Swatches, Field, Switch, Meter, askConfirm } from './kit.js';
import { Icon } from './icons.js';
import { OutfitBoard, toRecord, localTitle } from './outfit.js';
import { useTodayContext } from './today.js';
import { CATEGORIES, CAT, TYPES, typesOf, typeInfo, PATTERNS, MATERIALS, SEASONS, OCCASIONS, OCC, STYLES, FITS, materialWarmthDelta, suggestOccasions } from '../core/taxonomy.js';
import { wearCountMap, lastWornMap, outfitsWithItem, isMidOuter, canLayerUnder } from '../core/engine.js';
import { colorInfo, colorsLabel } from '../core/colors.js';
import { agoLabel, normalize, capitalize, formatPrice, addDays, dayKey } from '../core/util.js';
import * as store from '../core/store.js';
import { rotateBlob, studioBlob, processPhoto } from '../core/image.js';
import { isoBlobs, isoSpecFor, isoOutdated, ISO_VERSION } from '../core/iso.js';
import { refMeshUpdate } from '../core/refs.js';
import { hemLong, lowShoe } from '../core/hem.js';
import { visualsOf } from '../core/shots.js';
import { INFOS, completeness, missingInfos, missingLabel, infoLabel } from '../core/complete.js';
import { OnYouCard } from './morpho.js';
import { sortCloset, closetMode } from '../core/closet.js';
import { Dressing3D, can3D } from './dressing3d.js';

/** Ce que changent les étoiles d'une pièce sur la fréquence à laquelle elle t'est proposée. */
export const STAR_WORD = { 1: 'Bof', 2: 'Moyen', 3: 'Bien', 4: 'J’adore', 5: 'Coup de cœur' };
export const STAR_FREQ = {
  1: 'Je te la proposerai rarement : nettement moins qu’une pièce à 3 étoiles.',
  2: 'Je te la proposerai un peu moins souvent.',
  3: 'Fréquence normale. Plus d’étoiles : je te la proposerai plus souvent ; moins : plus rarement.',
  4: 'Je te la proposerai un peu plus souvent.',
  5: 'Coup de cœur : je te la proposerai bien plus souvent, avec moins de repos entre deux sorties.',
};

const SORTS = [
  { value: 'recent', label: 'Récentes' },
  { value: 'worn', label: 'Plus portées' },
  { value: 'forgotten', label: 'Oubliées' },
  { value: 'stars', label: 'Étoiles', icon: 'starFill' },
  { value: 'color', label: 'Par couleur' },
];

export function Wardrobe() {
  const st = useStore();
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [status, setStatus] = useState('active');
  const [lack, setLack] = useState('all');
  const wear = useMemo(() => wearCountMap(st.outfits), [st.outfits]);
  const last = useMemo(() => lastWornMap(st.outfits), [st.outfits]);
  const inStatus = st.items.filter((i) => (i.status || 'active') === status);
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, inStatus.filter((i) => i.category === c.id).length]));
  const nq = normalize(q);
  // « À compléter » : les fiches où il manque une info, toutes catégories (y compris au lavage)
  const todo = useMemo(() => completeness(st.items), [st.items]);
  const todoOn = cat === 'todo';
  const need = todo.counts[lack] ? lack : 'all';
  const base = todoOn ? todo.items.filter((i) => need === 'all' || missingInfos(i).some((x) => x.id === need)) : inStatus;
  let list = base.filter((i) => (todoOn || cat === 'all' || i.category === cat) && (!nq || normalize([i.name, i.type, i.brand, i.material, colorsLabel(i.colors), (i.styles || []).join(' ')].join(' ')).includes(nq)));
  if (todoOn) list = CATEGORIES.flatMap((c) => list.filter((i) => i.category === c.id)); // par type : plus simple pour mesurer à la suite
  else if (sort === 'worn') list = [...list].sort((a, b) => (wear[b.id] || 0) - (wear[a.id] || 0));
  else if (sort === 'forgotten') list = [...list].sort((a, b) => (last[a.id] || '0').localeCompare(last[b.id] || '0'));
  else if (sort === 'color') list = [...list].sort((a, b) => hueKey(a) - hueKey(b));
  else if (sort === 'stars') list = [...list].sort((a, b) => (b.rating || 3) - (a.rating || 3) || (wear[b.id] || 0) - (wear[a.id] || 0));
  const laundry = st.items.filter((i) => i.status === 'laundry').length;
  const archived = st.items.filter((i) => i.status === 'archived').length;
  const hasDemo = st.items.some((i) => i.demo);
  const total = st.items.filter((i) => (i.status || 'active') !== 'archived').length;

  // en 3D : tout le dressing côte à côte, rayon par rayon ; les bulles du haut servent de raccourcis
  const space = can3D() && st.items.some((i) => i.status !== 'archived') && closetMode(st.settings, st.items) === '3d';
  const groups = useMemo(() => (space ? sortCloset(st.items.filter((i) => i.status !== 'archived')) : []), [space, st.items]);
  const [zone, setZone] = useState(null);
  const chips = useRef(null);
  useEffect(() => {
    const box = chips.current?.querySelector('.chips'), on = box?.querySelector('.on');
    if (space && on) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' });
  }, [space, zone?.id]);

  return html`<main class=${'view' + (space ? ' vd-view' : '')}>
    <div class="head">
      <div>
        <h1 class="large-title">Dressing</h1>
        <p class="subtitle">${total} pièce${total > 1 ? 's' : ''}${laundry ? ` · ${laundry} au lavage` : ''}</p>
      </div>
      <div class="actions">
        ${can3D() && st.items.length ? html`<div class="view-pick" role="group" aria-label="Affichage du dressing">
          ${[['3d', 'cube', 'En 3D'], ['grid', 'grid', 'Vignettes']].map(([id, icon, label]) => html`<button type="button" key=${id} class=${space === (id === '3d') ? 'on' : ''} aria-pressed=${space === (id === '3d')} aria-label=${label} onClick=${() => store.updateSettings({ closetMode: id })}><${Icon} name=${icon} /></button>`)}
        </div>` : null}
        <button class="icon-btn accent" onClick=${() => openSheet('add')} aria-label="Ajouter une pièce"><${Icon} name="plus" /></button>
      </div>
    </div>
    ${space
      ? html`<div class="vd-chips" ref=${chips}><${Chips} scroll options=${groups.map((g) => ({ value: g.id, label: g.label, count: g.items.length }))} value=${zone?.id} onChange=${(id) => zone?.go(groups.find((g) => g.id === id))} /></div>
        <${Dressing3D} groups=${groups} onGroup=${setZone} onOpen=${(id) => openSheet('item', { itemId: id })} describe=${(i) => [i.type || CAT[i.category]?.one, i.colors?.[0]?.name, i.status === 'laundry' ? 'au lavage' : wear[i.id] ? `portée ${wear[i.id]}×` : ''].filter(Boolean).join(' · ')} />`
      : html`<div class="toolbar">
      <div class="input-wrap"><${Icon} name="search" /><input class="input search" type="search" placeholder="Rechercher (couleur, marque…)" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} /></div>
    </div>
    <${Chips} scroll options=${[{ value: 'all', label: 'Tout', count: inStatus.length }, ...(todo.items.length || todoOn ? [{ value: 'todo', label: 'À compléter', count: todo.items.length }] : []), ...CATEGORIES.filter((c) => counts[c.id] || cat === c.id).map((c) => ({ value: c.id, label: c.label, count: counts[c.id] }))]} value=${cat} onChange=${(v) => { setCat(v); if (v === 'todo') { setStatus('active'); setLack('all'); } }} />
    <div style="margin-top:8px">
      ${todoOn ? html`<${Chips} key="todo" scroll small options=${[{ value: 'all', label: 'Tout ce qui manque' }, ...INFOS.filter((x) => todo.counts[x.id]).map((x) => ({ value: x.id, label: x.label, count: todo.counts[x.id] }))]} value=${need} onChange=${setLack} />` : html`<${Chips} key="sort"
        scroll
        small
        options=${[...SORTS, ...(laundry || status === 'laundry' ? [{ value: 'st:laundry', label: `Au lavage (${laundry})`, icon: 'washer' }] : []), ...(archived || status === 'archived' ? [{ value: 'st:archived', label: `Archivées (${archived})` }] : [])]}
        value=${status !== 'active' ? 'st:' + status : sort}
        onChange=${(v) => (v.startsWith('st:') ? setStatus(status === v.slice(3) ? 'active' : v.slice(3)) : (setStatus('active'), setSort(v)))}
      />`}
    </div>
    ${todoOn && todo.items.length ? html`<p class="footnote todo-line">${todo.total - todo.items.length} fiche${todo.total - todo.items.length > 1 ? 's' : ''} complète${todo.total - todo.items.length > 1 ? 's' : ''} sur ${todo.total}. Touche une pièce pour ajouter ce qui manque.</p>` : null}
    ${hasDemo
      ? html`<div class="demo-banner" style="margin-top:14px"><${Icon} name="info" /><span class="grow">Ce sont des pièces d'exemple pour essayer l'app.</span>
          <button class="btn small" onClick=${async () => { if (await askConfirm({ title: "Retirer le dressing d'exemple ?", confirm: 'Retirer', destructive: true })) store.removeDemo(); }}>Retirer</button></div>`
      : null}
    ${list.length
      ? html`<div class="grid" style="margin-top:14px">${list.map((it, i) => html`<${ItemCard} key=${it.id} item=${it} index=${i} count=${wear[it.id] || 0} todo=${todoOn && need} />`)}</div>`
      : todoOn && !todo.items.length
        ? html`<${Empty} title="Tout est complet" text="Il ne manque plus rien sur tes fiches." />`
      : st.items.length
        ? html`<${Empty} title="Rien ici" text=${q ? 'Aucune pièce ne correspond à ta recherche.' : 'Aucune pièce dans cette catégorie.'} />`
        : html`<div class="card" style="margin-top:14px"><${Empty} item=${{ type: 'Chemise', category: 'top', colors: [{ name: 'Bleu clair', hex: '#a9c5e6' }] }} title="Ajoute ta première pièce" text="Prends-la en photo : je la détoure, je la retouche et je l'analyse.">
            <button class="btn primary" onClick=${() => openSheet('add')}><${Icon} name="camera" />Ajouter une pièce</button>
            <button class="btn ghost" onClick=${() => store.addDemo()}>Essayer avec un dressing d'exemple</button>
          <//></div>`}`}
  </main>`;
}

function hueKey(i) {
  const c = i.colors?.[0];
  if (!c) return 999;
  const info = colorInfo(c);
  return info.neutral ? 400 + (1 - info.l) * 100 : info.h;
}

function ItemCard({ item, index, count, todo }) {
  return html`<button class="item-card" style=${`animation-delay:${Math.min(index, 14) * 25}ms`} onClick=${() => openSheet('item', { itemId: item.id, todo: !!todo })}>
    <div class=${'item-tile' + (isPhoto(item) ? ' photo' : '') + (visual(item) === 'shot' ? ' shot' : '')}>
      <${ItemArt} item=${item} fill />
      ${item.status === 'laundry' ? html`<span class="badge tag warn"><${Icon} name="washer" />Lavage</span>` : null}
      <span class=${'rate-pill' + ((item.rating || 3) >= 5 ? ' top' : '')} aria-label=${`${item.rating || 3} étoiles sur 5`}><${Icon} name="starFill" />${item.rating || 3}</span>
    </div>
    <div class="item-meta">
      <div class="name">${item.name || item.type || 'Sans nom'}</div>
      ${todo ? html`<div class="sub lack">${missingLabel(item, todo)}</div>` : html`<div class="sub"><i class="dot" style=${`background:${item.colors?.[0]?.hex || '#ccc'}`}></i>${item.type || CAT[item.category]?.one}${count ? ` · ${count}×` : ''}</div>`}
    </div>
  </button>`;
}

/* ---------------- Effet relief ---------------- */

let orientationGranted = false;

/** Nom des visuels sur le bouton de la fiche. */
const VIEW_LABEL = { shot: 'Studio', '3d': '3D', photo: 'Ma photo' };

function Relief({ item, mode, onMode }) {
  const ref = useRef(null);
  const [live, setLive] = useState(false);
  const [needPerm, setNeedPerm] = useState(typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function' && !orientationGranted);
  const apply = (rx, ry) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', rx.toFixed(2) + 'deg');
    el.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    el.style.setProperty('--gx', 50 + ry * 3 + '%');
    el.style.setProperty('--gy', 40 - rx * 3 + '%');
  };
  useEffect(() => {
    const onOri = (e) => {
      if (e.beta == null) return;
      setLive(true);
      apply(Math.max(-14, Math.min(14, (e.beta - 45) * 0.45)), Math.max(-14, Math.min(14, e.gamma * 0.45)));
    };
    if (orientationGranted || typeof DeviceOrientationEvent?.requestPermission !== 'function') window.addEventListener('deviceorientation', onOri);
    return () => window.removeEventListener('deviceorientation', onOri);
  }, [needPerm]);
  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    setLive(true);
    apply(-y * 22, x * 22);
  };
  const onLeave = () => {
    setLive(false);
    apply(0, 0);
  };
  const ask = async () => {
    try {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res === 'granted') {
        orientationGranted = true;
        setNeedPerm(false);
      }
    } catch (_) {
      setNeedPerm(false);
    }
  };
  const shown = visual(item, mode);
  const views = visualsOf(item);
  const at = views.indexOf({ shot: 'shot', iso: '3d', own: 'photo' }[shown]);
  const next = views.length > 1 ? views[(at + 1) % views.length] : null;
  return html`<div class="relief">
    <div ref=${ref} class=${'relief-card' + (shown === 'shot' ? ' shot' : '') + (isPhoto(item, mode) ? ' photo' : '') + (live ? ' live' : '')} onPointerMove=${onMove} onPointerLeave=${onLeave}>
      <${ItemArt} item=${item} full fill mode=${mode} />
      <div class="sheen"></div>
    </div>
    ${shown === 'own' ? html`<${RotateButton} item=${item} />` : null}
    ${next ? html`<button class="view-btn chip glass small" onClick=${() => onMode(next)} aria-label=${`Voir : ${VIEW_LABEL[next]}`}>${VIEW_LABEL[next]}</button>` : null}
    ${needPerm ? html`<div class="relief-hint"><button class="btn small soft" onClick=${ask}><${Icon} name="cube" />Activer le relief (inclinaison)</button></div>` : null}
  </div>`;
}

/** Fait pivoter toutes les photos d'une pièce d'un quart de tour (nouvelles images, anciennes supprimées). */
async function rotateItemPhotos(item) {
  const patch = {};
  const old = [];
  for (const key of ['photo', 'cutout', 'thumb']) {
    const id = item[key];
    if (!id) continue;
    const blob = await store.imageBlob(id);
    if (!blob) continue;
    patch[key] = await store.saveImage(await rotateBlob(blob, 1));
    old.push(id);
  }
  const cur = store.getState().items.find((i) => i.id === item.id) || item;
  await store.saveItem({ ...cur, ...patch });
  for (const id of old) await store.deleteImage(id);
}

/** Crée (ou recrée) le modèle 3D d'une pièce. Renvoie false si son type n'en a pas. */
export async function makeIso(item) {
  if (!isoSpecFor(item)) return false;
  const res = await isoBlobs(item);
  if (!res) return false;
  const patch = { iso: await store.saveImage(res.display), isoThumb: await store.saveImage(res.thumb), isoV: ISO_VERSION };
  const cur = store.getState().items.find((i) => i.id === item.id) || item;
  if (!(await store.patchItem(item.id, patch))) {
    // pièce supprimée pendant le rendu
    await store.deleteImage(patch.iso);
    await store.deleteImage(patch.isoThumb);
    return false;
  }
  for (const id of [cur.iso, cur.isoThumb]) if (id) await store.deleteImage(id);
  return true;
}

/** Recrée en arrière-plan les modèles 3D dessinés avec une ancienne version du rendu. */
export async function refreshIsoModels() {
  // modèles de chaussures revus (ex. refaits d'après de vraies photos) : la fiche suit, puis le rendu
  const redo = new Set();
  for (const it of store.getState().items) {
    const up = refMeshUpdate(it);
    if (!up) continue;
    await store.patchItem(it.id, up);
    redo.add(it.id);
  }
  const old = store.getState().items.filter((i) => (i.iso || redo.has(i.id)) && (redo.has(i.id) || isoOutdated(i)) && isoSpecFor(i));
  for (const it of old) {
    try {
      await makeIso(it);
    } catch (e) {
      console.warn('Modèle 3D', e);
    }
    await new Promise((r) => setTimeout(r, 30));
  }
}

/** Applique la retouche studio à une pièce déjà enregistrée (une seule fois). */
export async function embellishItem(item) {
  if (!item?.cutout || item.studio) return false;
  const blob = await store.imageBlob(item.cutout);
  if (!blob) return false;
  const { display, thumb } = await studioBlob(blob);
  const patch = { cutout: await store.saveImage(display), thumb: await store.saveImage(thumb), studio: true };
  const cur = store.getState().items.find((i) => i.id === item.id) || item;
  await store.saveItem({ ...cur, ...patch });
  for (const id of new Set([item.cutout, item.thumb])) if (id && id !== item.photo) await store.deleteImage(id);
  return true;
}

function RotateButton({ item }) {
  const [busy, setBusy] = useState(false);
  if (!item.photo && !item.cutout && !item.thumb) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await rotateItemPhotos(item);
    } catch (e) {
      store.toast('Rotation impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy(false);
    }
  };
  return html`<button class="rotate-btn chip glass small" onClick=${go} disabled=${busy} aria-label="Pivoter la photo"><${Icon} name="rotate" />${busy ? '…' : 'Pivoter'}</button>`;
}

/* ---------------- Fiche pièce ---------------- */

/** En haut d'une fiche ouverte depuis « À compléter » : ce qui manque, à remplir ou à passer. */
function TodoCard({ item, onPhoto, photoBusy }) {
  const miss = missingInfos(item);
  const skipped = INFOS.filter((x) => (item.skipInfo || []).includes(x.id) && x.on(item) && !x.ok(item));
  const skip = (ids) => store.patchItem(item.id, { skipInfo: ids });
  if (!miss.length && !skipped.length) return html`<div class="card todo-done"><${Icon} name="checkCircle" />Fiche complète</div>`;
  return html`<div class="group todo-card">
    ${miss.length ? null : html`<div class="cell"><span class="ic"><${Icon} name="check" /></span><span class="label">Plus rien à compléter</span></div>`}
    ${miss.map((x) => html`<div class="cell" key=${x.id}>
      ${x.id === 'photo' ? html`<label class="todo-go"><span class="ic"><${Icon} name="photo" /></span><span class="label">${photoBusy ? 'Préparation…' : 'Photo'}</span>
        <input type="file" accept="image/*" onChange=${(e) => { onPhoto(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>` : html`<button class="todo-go" onClick=${() => (x.id === 'measures' ? openSheet('measures', { itemId: item.id }) : openSheet('edit', { itemId: item.id, focus: x.id }))}>
        <span class="ic"><${Icon} name=${x.icon} /></span><span class="label">${infoLabel(x, item)}</span>
      </button>`}
      <button class="btn ghost small todo-skip" aria-label=${`Passer : ${infoLabel(x, item)}`} onClick=${() => skip([...(item.skipInfo || []), x.id])}>Passer</button>
    </div>`)}
    ${skipped.length ? html`<p class="footnote todo-skipped">Passé : ${skipped.map((x) => infoLabel(x, item).toLowerCase()).join(', ')}. <button class="link-btn" onClick=${() => skip([])}>Remettre</button></p>` : null}
  </div>`;
}

export function ItemSheet({ id, closing, itemId, todo }) {
  const st = useStore();
  const { ctx } = useTodayContext();
  const it = st.items.find((i) => i.id === itemId);
  const wear = useMemo(() => wearCountMap(st.outfits), [st.outfits]);
  const last = useMemo(() => lastWornMap(st.outfits), [st.outfits]);
  const [showIdeas, setShowIdeas] = useState(false);
  const [beautifying, setBeautifying] = useState(false);
  const [mode, setMode] = useState(null);
  const [making, setMaking] = useState(false);
  const make3d = async () => {
    if (making) return;
    setMaking(true);
    try {
      if (await makeIso(it)) {
        setMode('3d');
        store.toast('Modèle 3D créé', { icon: 'cube' });
      }
    } catch (e) {
      store.toast('Modèle 3D impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setMaking(false);
    }
  };
  const beautify = async () => {
    if (beautifying) return;
    setBeautifying(true);
    try {
      if (await embellishItem(it)) store.toast('Photo embellie', { icon: 'wand' });
    } catch (e) {
      store.toast('Retouche impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setBeautifying(false);
    }
  };
  const [photoBusy, setPhotoBusy] = useState(false);
  const addPhoto = async (file) => {
    if (!file || photoBusy) return;
    setPhotoBusy(true);
    try {
      const res = await processPhoto(file, { mode: st.settings.cutout });
      const cur = store.getState().items.find((i) => i.id === itemId) || it;
      const patch = { photo: await store.saveImage(res.original), cutout: await store.saveImage(res.display), thumb: await store.saveImage(res.thumb), isCutout: !!res.cutout, studio: true };
      if (!cur.colors?.length) patch.colors = res.colors.map(({ name, hex }) => ({ name, hex }));
      await store.saveItem({ ...cur, ...patch });
      setMode('photo');
      store.toast('Photo ajoutée à la fiche', { icon: 'photo' });
    } catch (e) {
      store.toast('Impossible de lire cette photo', { tone: 'bad', icon: 'info' });
    } finally {
      setPhotoBusy(false);
    }
  };
  const ideas = useMemo(() => (showIdeas && it ? outfitsWithItem({ ...ctx, exclude: [] }, it, 3) : []), [showIdeas, it, ctx]);
  if (!it) return html`<${Sheet} id=${id} closing=${closing} title="Pièce"><p class="muted center">Cette pièce n'existe plus.</p><//>`;
  const n = wear[it.id] || 0;
  const cpw = it.price ? it.price / Math.max(1, n) : null;
  const stars = Math.min(5, Math.max(1, Math.round(it.rating || 3)));
  const since = addDays(dayKey(), -30);
  const n30 = st.outfits.filter((o) => o.status === 'worn' && o.date >= since && (o.ids || []).includes(it.id)).length;
  const rate = async (v) => {
    const cur = store.getState().items.find((i) => i.id === it.id) || it;
    if (v === (cur.rating || 3)) return;
    await store.saveItem({ ...cur, rating: v });
    store.toast(`${v} étoile${v > 1 ? 's' : ''} · ${STAR_WORD[v]}`, { icon: 'starFill' });
  };
  const laundry = it.status === 'laundry';
  const del = async () => {
    if (await askConfirm({ title: 'Supprimer cette pièce ?', message: `« ${it.name} » sera retirée de ton dressing.`, confirm: 'Supprimer', destructive: true })) {
      closeSheet(id);
      await store.deleteItem(it.id);
      store.toast('Pièce supprimée', { icon: 'trash' });
    }
  };
  const wearIdea = async (o) => {
    await store.updateDay({ current: { ...toRecord(o), source: 'edit' } });
    closeSheet(id);
    location.hash = '#today';
    store.toast('Tenue placée sur ta journée');
  };
  return html`<${Sheet} id=${id} closing=${closing} title=${CAT[it.category]?.one || 'Pièce'} full
    left=${html`<button class="btn ghost small" onClick=${() => openSheet('edit', { itemId: it.id })}>Modifier</button>`}>
    <${Relief} item=${it} mode=${mode} onMode=${setMode} />
    <h2 class="item-title">${it.name || it.type}</h2>
    <p class="muted" style="margin:4px 0 0">${[it.brand, it.type, colorsLabel(it.colors)].filter(Boolean).join(' · ')}</p>
    ${todo ? html`<${TodoCard} item=${it} onPhoto=${addPhoto} photoBusy=${photoBusy} />` : null}
    <div class="rate-card">
      <div class="rate-head"><span class="rate-label">Ta note</span><span class="rate-word">${STAR_WORD[stars]}</span></div>
      <${Stars} value=${stars} onChange=${rate} />
      <p class="footnote" style="margin:6px 0 0">${STAR_FREQ[stars]}</p>
    </div>
    <div class="stats">
      <div class="stat"><b>${n}</b><span>${n > 1 ? 'fois portée' : 'fois portée'}</span></div>
      <div class="stat"><b style="font-size:17px;line-height:1.6">${last[it.id] ? capitalize(agoLabel(last[it.id])) : 'Jamais'}</b><span>Dernière sortie</span></div>
      <div class="stat">${cpw != null ? html`<b>${formatPrice(cpw < 10 ? cpw : Math.round(cpw))}</b><span>Coût par port</span>` : html`<b>${n30}</b><span>Ces 30 jours</span>`}</div>
    </div>

    <button class="voice-cta" onClick=${() => openSheet('quiz', { itemId: it.id })}>
      <span class="ic"><${Icon} name="mic" /></span>
      <span class="grow"><b>${it.voice?.length ? 'Compléter à la voix' : 'Raconte-moi cette pièce'}</b><span>Questionnaire vocal · 1 minute</span></span>
      <${Icon} name="chevronRight" />
    </button>

    <div class="card" style="margin-top:14px">
      <dl style="margin:0">
        ${attr('Couleurs', html`<span class="row wrap" style="gap:8px">${(it.colors || []).map((c) => html`<span class="row" style="gap:5px"><i class="dot" style=${`display:inline-block;width:12px;height:12px;border-radius:50%;background:${c.hex};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></i>${c.name}</span>`)}</span>`)}
        ${attr('Matière', it.material)}
        ${attr('Motif', it.pattern && it.pattern !== 'Uni' ? it.pattern : 'Uni')}
        ${attr('Coupe', it.fit)}
        ${attr('Chaleur', html`<${Meter} value=${Math.round(it.warmth || 0)} />`)}
        ${attr('Élégance', html`<${Meter} value=${it.formality || 0} />`)}
        ${attr('Saisons', (it.seasons || []).map(capitalize).join(', ') || 'Toutes')}
        ${attr('Occasions', (it.occasions || []).map((o) => OCC[o]?.label).filter(Boolean).join(', '))}
        ${attr('Styles', (it.styles || []).join(', '))}
        ${attr('Taille', it.size)}
        ${attr('Prix', it.price ? formatPrice(it.price) : '')}
        ${attr('Pluie', it.rainOk ? 'Résiste à la pluie' : '')}
        ${isMidOuter(it) ? attr('Se porte', canLayerUnder(it) ? 'Seule ou sous un manteau' : 'Comme une veste, rien par-dessus') : ''}
      </dl>
    </div>
    ${it.notes || it.care
      ? html`<div class="card" style="margin-top:12px">
          ${it.notes ? html`<p style="margin:0 0 ${it.care ? 10 : 0}px;line-height:1.45">${it.notes}</p>` : null}
          ${it.care ? html`<p class="footnote" style="margin:0"><b>Entretien :</b> ${it.care}</p>` : null}
        </div>`
      : null}

    <${OnYouCard} item=${it} />

    <section class="section">
      <h2 class="section-title">Avec quoi la porter</h2>
      ${showIdeas
        ? ideas.length
          ? html`<div class="ideas">${ideas.map((o) => html`<button class="idea card tight" onClick=${() => wearIdea(o)}>
              <${OutfitBoard} outfit=${o} mini />
              <div class="idea-title">${localTitle(o, ctx)}</div>
              <div class="idea-sub">Porter aujourd'hui</div>
            </button>`)}</div>`
          : html`<p class="muted">Pas assez de pièces pour composer une tenue autour d'elle.</p>`
        : html`<button class="btn block soft" onClick=${() => setShowIdeas(true)}><${Icon} name="sparkles" />Composer 3 tenues avec cette pièce</button>`}
    </section>

    <div class="group" style="margin-top:22px">
      ${!it.iso && isoSpecFor(it) ? html`<${CellBtn} icon="cube" color="#0a84ff" label=${making ? 'Création du modèle 3D…' : 'Créer le modèle 3D'} onClick=${make3d} />` : null}
      ${['shoes', 'accessory'].includes(it.category) ? html`<${CellBtn} icon="search" color="#34c759" label="Préciser le modèle exact" onClick=${() => openSheet('itemref', { itemId: it.id })} />` : null}
      ${!it.photo && !it.cutout
        ? html`<label class="cell" style="cursor:pointer">
            <span class="ic" style="background:#5856d6"><${Icon} name="photo" /></span><span class="label">${photoBusy ? 'Préparation de la photo…' : 'Ajouter une photo'}</span><${Icon} name="chevronRight" class="chev" />
            <input type="file" accept="image/*" style="position:absolute;inset:0;opacity:0" onChange=${(e) => { addPhoto(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
          </label>`
        : null}
      ${it.cutout && !it.studio ? html`<${CellBtn} icon="wand" color="#af52de" label=${beautifying ? 'Retouche en cours…' : 'Embellir la photo'} onClick=${beautify} />` : null}
      <${CellBtn} icon="tag" color="#ff9500" label="Scanner l'étiquette" onClick=${() => openSheet('label', { itemId: it.id })} />
      <${CellBtn} icon="washer" color="#5ac8fa" label=${laundry ? 'Sortie du lavage' : 'Mettre au lavage'} onClick=${() => store.setItemStatus(it.id, laundry ? 'active' : 'laundry')} />
      <${CellBtn} icon="layers" color="#8e8e93" label=${it.status === 'archived' ? 'Remettre dans le dressing' : 'Archiver (ne plus proposer)'} onClick=${() => store.setItemStatus(it.id, it.status === 'archived' ? 'active' : 'archived')} />
      <${CellBtn} icon="trash" color="#ff3b30" label="Supprimer" danger onClick=${del} />
    </div>
    ${it.voice?.length
      ? html`<details class="card" style="margin-top:12px"><summary style="font-weight:600;cursor:pointer">Tes réponses vocales</summary>
          ${it.voice.map((x) => html`<p style="margin:10px 0 0;font-size:15px"><b>${x.q}</b><br /><span class="muted">${x.a || '—'}</span></p>`)}
        </details>`
      : null}
  <//>`;
}

function attr(label, value) {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return null;
  return html`<div class="attr"><dt>${label}</dt><dd>${value}</dd></div>`;
}

function CellBtn({ icon, color, label, onClick, danger }) {
  return html`<button class=${'cell' + (danger ? ' danger' : '')} onClick=${onClick}>
    <span class="ic" style=${`background:${color}`}><${Icon} name=${icon} /></span><span class="label">${label}</span><${Icon} name="chevronRight" class="chev" />
  </button>`;
}

/* ---------------- Formulaire ---------------- */

export function ItemForm({ value: it, onChange }) {
  const { profile } = useStore();
  const set = (patch) => {
    const next = { ...it, ...patch };
    // Occasions automatiques tant que l'utilisateur ne les a pas choisies lui-même
    if (next.occasionsAuto !== false && ('type' in patch || 'formality' in patch || 'category' in patch)) next.occasions = suggestOccasions(next);
    onChange(next);
  };
  const types = typesOf(it.category);
  const setType = (t) => {
    const info = TYPES[t];
    if (!info) return set({ type: t });
    set({ type: t, category: info.cat, warmth: Math.max(0, Math.min(5, Math.round(info.warmth + materialWarmthDelta(it.material)))), formality: info.formality, rainOk: info.rain || it.rainOk });
  };
  return html`<div class="form-stack">
    <${Field} label="Nom"><input class="input" value=${it.name} placeholder="Ex. : Chemise oxford bleu ciel" onInput=${(e) => set({ name: e.currentTarget.value })} /><//>
    <${Field} label="Ta note"><${Stars} value=${it.rating || 3} onChange=${(v) => set({ rating: v })} />
      <p class="footnote" style="margin:8px 2px 0">${STAR_FREQ[it.rating || 3] || STAR_FREQ[3]}</p><//>
    <${Field} label="Catégorie"><${Chips} options=${CATEGORIES.map((c) => ({ value: c.id, label: c.one }))} value=${it.category} onChange=${(v) => set({ category: v, type: typesOf(v).includes(it.type) ? it.type : '' })} /><//>
    <${Field} label="Type"><${Chips} options=${[...types, ...(it.type && !types.includes(it.type) ? [it.type] : [])]} value=${it.type} onChange=${setType} /><//>
    <${Field} at="colors" label="Couleurs (jusqu'à 3, la principale d'abord)"><${Swatches} value=${it.colors} onChange=${(v) => set({ colors: v })} /><//>
    <${Field} label="Motif"><${Chips} options=${PATTERNS} value=${it.pattern} onChange=${(v) => set({ pattern: v })} /><//>
    <${Field} at="material" label="Matière"><${Chips} scroll options=${MATERIALS} value=${it.material} onChange=${(v) => set({ material: v })} /><//>
    <${Field} label="Chaleur"><${Scale} icon="flame" value=${Math.round(it.warmth || 0)} onChange=${(v) => set({ warmth: v })} labels=${['Très léger', 'Très chaud']} /><//>
    <${Field} label="Élégance"><${Scale} icon="sparkles" value=${it.formality} onChange=${(v) => set({ formality: v })} labels=${['Détente', 'Cérémonie']} /><//>
    <${Field} label="Saisons"><${Chips} multi options=${SEASONS.map((s) => ({ value: s, label: capitalize(s) }))} value=${it.seasons} onChange=${(v) => set({ seasons: v })} /><//>
    <${Field} label="Occasions"><${Chips} multi options=${OCCASIONS.map((o) => ({ value: o.id, label: o.label }))} value=${it.occasions} onChange=${(v) => set({ occasions: v, occasionsAuto: false })} />
      <p class="footnote" style="margin:8px 2px 0">${it.occasionsAuto === false
        ? html`Choisies par toi. <button class="link-btn" onClick=${() => set({ occasionsAuto: true, occasions: suggestOccasions(it) })}>Revenir à l'automatique</button>`
        : 'Proposées automatiquement selon le type et l’élégance. Touche une bulle pour ajuster.'}</p><//>
    <${Field} label="Styles"><${Chips} multi options=${STYLES} value=${it.styles} onChange=${(v) => set({ styles: v.slice(-3) })} /><//>
    <${Field} at="fit" label="Coupe"><${Chips} options=${FITS} value=${it.fit} onChange=${(v) => set({ fit: v })} /><//>
    <div class="group">
      <div class="cell no-icon"><span class="label">Résiste à la pluie</span><${Switch} checked=${it.rainOk} onChange=${(v) => set({ rainOk: v })} label="Résiste à la pluie" /></div>
      ${isMidOuter(it) ? html`<div class="cell no-icon"><span class="label">Se met sous un manteau</span><${Switch} checked=${canLayerUnder(it)} onChange=${(v) => set({ underOk: v })} label="Se met sous un manteau" /></div>` : null}
      ${it.category === 'shoes' ? html`<div class="cell no-icon"><span class="label">Semelle basse</span><${Switch} checked=${lowShoe(it)} onChange=${(v) => set({ lowProfile: v })} label="Semelle basse" /></div>` : null}
      ${it.category === 'bottom' && !/short|bermuda/i.test(it.type || '') ? html`<div class="cell no-icon"><span class="label">Un peu long</span><${Switch} checked=${hemLong(it, profile)} onChange=${(v) => set({ hemLong: v })} label="Un peu long" /></div>` : null}
      <label class="cell no-icon" data-at="brand"><span class="label">Marque</span><input type="text" value=${it.brand} placeholder="—" onInput=${(e) => set({ brand: e.currentTarget.value })} /></label>
      <label class="cell no-icon" data-at="size"><span class="label">${it.category === 'shoes' ? 'Pointure' : 'Taille'}</span><input type="text" value=${it.size} placeholder="—" onInput=${(e) => set({ size: e.currentTarget.value })} /></label>
      <label class="cell no-icon" data-at="price"><span class="label">Prix payé (€)</span><input type="number" inputmode="decimal" value=${it.price ?? ''} placeholder="—" onInput=${(e) => set({ price: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })} /></label>
    </div>
    ${isMidOuter(it) ? html`<p class="footnote" style="margin:-6px 4px 0">${canLayerUnder(it)
      ? 'Assez fine pour aller sous un manteau long. Jamais sous un blouson ou une veste en jean : ça ferait deux vestes.'
      : 'Épaisse comme une veste : elle se porte seule, avec au plus un pull dessous, et jamais une autre veste par-dessus.'}</p>` : null}
    ${it.category === 'shoes' ? html`<p class="footnote" style="margin:-6px 4px 0">${lowShoe(it)
      ? 'Semelle fine : un pantalon un peu long traîne par terre avec. L’app ne les associe pas.'
      : 'Active « Semelle basse » si tes pantalons un peu longs traînent par terre avec ces chaussures.'}</p>` : null}
    ${it.category === 'bottom' && !/short|bermuda/i.test(it.type || '') ? html`<p class="footnote" style="margin:-6px 4px 0">${hemLong(it, profile)
      ? 'Il traîne par terre avec des chaussures basses : l’app le met plutôt avec des paires plus hautes.'
      : 'Active « Un peu long » s’il traîne par terre avec des chaussures basses.'}</p>` : null}
    <${Field} label="Notes"><textarea class="textarea" placeholder="Ce qu'il faut savoir : elle gratte, taille petit, parfaite avec mon jean brut…" value=${it.notes} onInput=${(e) => set({ notes: e.currentTarget.value })}></textarea><//>
  </div>`;
}

export function EditItemSheet({ id, closing, itemId, focus }) {
  const st = useStore();
  const orig = st.items.find((i) => i.id === itemId);
  const [draft, setDraft] = useState(orig ? { ...orig } : null);
  const form = useRef(null);
  // ouvert depuis « À compléter » : on arrive directement sur le champ qui manque
  useEffect(() => {
    const el = focus && form.current?.querySelector(`[data-at="${focus}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.add('wanted');
    el.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  if (!draft) return html`<${Sheet} id=${id} closing=${closing} title="Modifier"><p class="muted">Pièce introuvable.</p><//>`;
  const save = async () => {
    const saved = await store.saveItem({ ...draft, name: draft.name.trim() || draft.type || CAT[draft.category]?.one });
    const look = (x) => JSON.stringify([x.type, x.colors, x.pattern, x.material]);
    if (orig.iso && look(orig) !== look(saved)) makeIso(saved).catch(() => {});
    closeSheet(id);
    store.toast('Modifications enregistrées');
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Modifier" full
    left=${html`<button class="btn ghost small" onClick=${() => closeSheet(id)}>Annuler</button>`}
    right=${html`<button class="btn ghost small" style="font-weight:700" onClick=${save}>OK</button>`}>
    <div ref=${form}><${ItemForm} value=${draft} onChange=${setDraft} /></div>
  <//>`;
}
