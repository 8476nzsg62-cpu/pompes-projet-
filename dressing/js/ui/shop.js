// Onglet « Shopping » : ce qui manque, évaluer un achat, idées de Claude, liste d'envies.
import { html, useState, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, Segmented, Swatches, Field, ScoreRing, Thumb, ItemArt, Spinner, Empty, askConfirm, useImage } from './kit.js';
import { Icon } from './icons.js';
import { wardrobeGaps, evaluatePurchase, searchLinks } from '../core/shopping.js';
import { evaluatePurchaseAI, suggestPurchasesAI, analyzeGarment } from '../core/ai.js';
import { CATEGORIES, CAT, typesOf, TYPES } from '../core/taxonomy.js';
import { colorByName } from '../core/colors.js';
import { processPhoto, toAIImage } from '../core/image.js';
import { listen, voiceSupport } from '../core/voice.js';
import * as store from '../core/store.js';

const toColors = (names) => (names || []).map((n) => ({ name: n, hex: colorByName(n)?.hex || '#999999' }));

function Prio({ p }) {
  const [label, tone] = p <= 1 ? ['Essentiel', 'warn'] : p === 2 ? ['Utile', 'accent'] : ['Bonus', ''];
  return html`<span class=${'tag ' + tone} style="flex:none">${label}</span>`;
}

function Links({ query, department }) {
  return html`<div class="links">${searchLinks(query, department).map((l) => html`<a class="chip small" href=${l.url} target="_blank" rel="noopener"><${Icon} name="arrowUpRight" />${l.label}</a>`)}</div>`;
}

export function Shop() {
  const st = useStore();
  const [tab, setTab] = useState('advice');
  const [busy, setBusy] = useState(false);
  const gaps = useMemo(() => wardrobeGaps(st.items, st.profile), [st.items, st.profile]);
  const sugs = st.profile.aiSuggestions;
  const ai = store.aiReady();
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);

  async function askIdeas() {
    if (!ai) return openSheet('aiSettings');
    setBusy(true);
    try {
      const list = await suggestPurchasesAI({ gaps });
      await store.updateProfile({ aiSuggestions: { at: Date.now(), list } });
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info', duration: 4200 });
    } finally {
      setBusy(false);
    }
  }

  const addWish = async (g) => {
    await store.saveWish({ name: g.title, category: g.category, type: g.type, colors: toColors(g.colors), note: g.why, query: g.query || g.searchQuery, priceRange: g.priceRange || '', source: g.source || 'gap' });
    store.toast('Ajouté à tes envies', { icon: 'heartFill' });
  };

  return html`<main class="view">
    <div class="head"><div><h1 class="large-title">Shopping</h1><p class="subtitle">Acheter mieux, pas plus</p></div></div>
    <${Segmented} options=${[{ value: 'advice', label: 'Conseils' }, { value: 'wish', label: `Mes envies${st.wishlist.length ? ' (' + st.wishlist.length + ')' : ''}` }]} value=${tab} onChange=${setTab} />

    ${tab === 'advice'
      ? html`
        <section class="section">
          <div class="hero-cta">
            <h3>Tu hésites sur un achat ?</h3>
            <p>Montre-moi la pièce : je te dis avec quoi elle irait, si tu as déjà quelque chose de proche, et si elle vaut le coup.</p>
            <div class="btn-row">
              <button class="btn primary" onClick=${() => openSheet('evaluate', { withPhoto: true })}><${Icon} name="camera" />Photo</button>
              <button class="btn" onClick=${() => openSheet('evaluate', {})}><${Icon} name="pencil" />Décrire</button>
            </div>
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">Ce qui manque <small>${gaps.length ? gaps.length + ' piste' + (gaps.length > 1 ? 's' : '') : ''}</small></h2>
          ${!st.items.length
            ? html`<div class="card"><p class="muted" style="margin:0">Ajoute quelques pièces : j'analyserai ce qui manque à ton dressing.</p></div>`
            : gaps.length
              ? gaps.map((g) => html`<div class="card gap-card" key=${g.id}>
                  <div class="row between"><h3>${g.title}</h3><${Prio} p=${g.priority} /></div>
                  <p>${g.why}</p>
                  ${g.orphan && itemsById[g.orphan] ? html`<div class="row"><${Thumb} item=${itemsById[g.orphan]} /></div>` : null}
                  <div class="row wrap">${toColors(g.colors).map((c) => html`<span class="tag"><i style=${`display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.hex};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></i>${c.name}</span>`)}</div>
                  <${Links} query=${g.query} department=${st.profile.department} />
                  <button class="btn small soft" style="justify-self:start" onClick=${() => addWish(g)}><${Icon} name="heart" />Ajouter à mes envies</button>
                </div>`)
              : html`<div class="card"><p style="margin:0">Ton dressing couvre l'essentiel. Bravo — pas besoin d'acheter pour l'instant.</p></div>`}
        </section>

        <section class="section">
          <h2 class="section-title">Idées de Claude ${sugs?.list?.length ? html`<button class="link btn ghost small" onClick=${askIdeas} disabled=${busy}>Actualiser</button>` : null}</h2>
          ${busy ? html`<div class="thinking"><span class="orb-mini"></span>Claude étudie ton dressing…</div>` : null}
          ${sugs?.list?.length
            ? sugs.list.map((s) => html`<div class="card gap-card">
                <div class="row between"><h3>${s.title}</h3><${Prio} p=${s.priority} /></div>
                <p>${s.why}</p>
                <div class="row wrap">
                  ${s.priceRange ? html`<span class="tag accent">${s.priceRange}</span>` : null}
                  ${toColors(s.colors).map((c) => html`<span class="tag"><i style=${`display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.hex}`}></i>${c.name}</span>`)}
                </div>
                <${Links} query=${s.searchQuery} department=${st.profile.department} />
                <button class="btn small soft" style="justify-self:start" onClick=${() => addWish({ ...s, source: 'claude' })}><${Icon} name="heart" />Ajouter à mes envies</button>
              </div>`)
            : !busy
              ? html`<div class="card stack">
                  <p style="margin:0" class="muted">Claude étudie tes pièces, ce que tu portes vraiment et ton style, puis te propose les achats les plus utiles — seconde main comprise.</p>
                  <button class="btn primary" onClick=${askIdeas} disabled=${!st.items.length}><${Icon} name="sparkles" />${ai ? 'Demander des idées' : 'Activer Claude'}</button>
                </div>`
              : null}
        </section>`
      : html`<section class="section">
          ${st.wishlist.length
            ? html`<div class="group">${st.wishlist.map((w) => html`<${WishRow} key=${w.id} wish=${w} />`)}</div>`
            : html`<${Empty} item=${{ type: 'Sac', category: 'accessory', colors: [{ name: 'Camel', hex: '#bf9563' }] }} title="Aucune envie pour l'instant" text="Ajoute ici les pièces qui te font de l'œil : je garde mon avis à côté pour t'aider à décider." >
                <button class="btn primary" onClick=${() => openSheet('evaluate', { withPhoto: true })}><${Icon} name="plus" />Évaluer une pièce</button>
              <//>`}
        </section>`}
  </main>`;
}

function wishItem(w) {
  return { id: w.id, name: w.name, type: w.type, category: w.category, colors: w.colors, thumb: w.photo || null, isCutout: w.isCutout };
}

function WishRow({ wish: w }) {
  const score = w.ai?.score ?? w.local?.score;
  const verdict = w.ai?.verdict ?? w.local?.verdict;
  return html`<button class="cell" onClick=${() => openSheet('wish', { wishId: w.id })}>
    <${Thumb} item=${wishItem(w)} />
    <span class="label"><div style="font-weight:600;font-size:16px">${w.name}</div>
      <div class="footnote">${[verdict, score != null ? `${String(score).replace('.', ',')}/10` : '', w.price ? `${w.price} €` : w.priceRange].filter(Boolean).join(' · ') || 'Pas encore évaluée'}</div></span>
    <${Icon} name="chevronRight" class="chev" />
  </button>`;
}

function ResultCards({ local, aiRes, itemsById }) {
  return html`
    ${local
      ? html`<div class="card" style="margin-top:14px">
          <div class="row" style="gap:16px"><${ScoreRing} score=${local.score} /><div><p class="verdict">${local.verdict}</p><p class="footnote" style="margin:2px 0 0">Avis du moteur local · ${local.outfits} tenue${local.outfits > 1 ? 's' : ''} possible${local.outfits > 1 ? 's' : ''}</p></div></div>
          <ul class="reasons" style="margin:14px 0 0">
            ${local.pros.map((p) => html`<li><${Icon} name="check" style="color:var(--good)" />${p}</li>`)}
            ${local.cons.map((p) => html`<li><${Icon} name="xmark" style="color:var(--bad)" />${p}</li>`)}
          </ul>
          ${local.pairsWith?.length ? html`<div class="group-title" style="margin:14px 0 8px">Irait avec</div><div class="thumbs">${local.pairsWith.map((it) => html`<${Thumb} item=${it} />`)}</div>` : null}
        </div>`
      : null}
    ${aiRes
      ? html`<div class="card" style="margin-top:12px">
          <div class="row" style="gap:16px"><${ScoreRing} score=${aiRes.score} /><div><span class="ai-badge"><${Icon} name="sparkles" />Avis de Claude</span><p class="verdict" style="margin-top:6px">${aiRes.verdict}</p></div></div>
          <p style="margin:14px 0 0;line-height:1.45">${aiRes.summary}</p>
          ${aiRes.outfitIdeas?.length ? html`<ul class="reasons" style="margin:12px 0 0">${aiRes.outfitIdeas.map((x) => html`<li><${Icon} name="hanger" />${x}</li>`)}</ul>` : null}
          <ul class="reasons" style="margin:12px 0 0">
            ${(aiRes.pros || []).map((p) => html`<li><${Icon} name="check" style="color:var(--good)" />${p}</li>`)}
            ${(aiRes.cons || []).map((p) => html`<li><${Icon} name="xmark" style="color:var(--bad)" />${p}</li>`)}
          </ul>
          ${aiRes.pairsWith?.length ? html`<div class="group-title" style="margin:14px 0 8px">Irait avec</div><div class="thumbs">${aiRes.pairsWith.map((id) => itemsById[id]).filter(Boolean).map((it) => html`<${Thumb} item=${it} />`)}</div>` : null}
          ${aiRes.redundantWith?.length ? html`<div class="group-title" style="margin:14px 0 8px">Déjà proche dans ton dressing</div><div class="thumbs">${aiRes.redundantWith.map((id) => itemsById[id]).filter(Boolean).map((it) => html`<${Thumb} item=${it} />`)}</div>` : null}
          ${aiRes.advice ? html`<div class="tip info" style="margin-top:14px"><${Icon} name="sparkles" />${aiRes.advice}</div>` : null}
        </div>`
      : null}`;
}

export function EvaluateSheet({ id, closing, withPhoto }) {
  const st = useStore();
  const ai = store.aiReady();
  const [photo, setPhoto] = useState(null);
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('top');
  const [type, setType] = useState('');
  const [colors, setColors] = useState([]);
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [local, setLocal] = useState(null);
  const [aiRes, setAiRes] = useState(null);
  const [rec, setRec] = useState(null);
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);

  async function onPhoto(file) {
    if (!file) return;
    setBusy('Préparation de la photo');
    try {
      const res = await processPhoto(file, { mode: 'local' });
      setPhoto({ ...res, url: URL.createObjectURL(res.display) });
      if (res.colors?.length) setColors(res.colors.slice(0, 1).map(({ name, hex }) => ({ name, hex })));
      if (ai) {
        setBusy('Claude reconnaît la pièce');
        const a = await analyzeGarment({ photo: await toAIImage(res.display) });
        setCat(a.category);
        setType(a.type);
        if (a.colors?.length) setColors(a.colors.slice(0, 2));
        if (!desc) setDesc(a.name);
      }
    } catch (e) {
      store.toast(e.message || 'Photo illisible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  }

  async function evaluate() {
    const cand = { name: desc || type || CAT[cat].one, category: TYPES[type]?.cat || cat, type: type || typesOf(cat)[0], colors };
    setLocal(evaluatePurchase(cand, st.items, { prefs: st.profile }));
    if (ai) {
      setBusy('Claude réfléchit');
      try {
        const l = evaluatePurchase(cand, st.items, { prefs: st.profile });
        setAiRes(await evaluatePurchaseAI({ photo: photo ? await toAIImage(photo.display) : null, description: [desc, type, colors.map((c) => c.name).join(' ')].filter(Boolean).join(', '), price, url, local: l }));
      } catch (e) {
        store.toast(e.message, { tone: 'bad', icon: 'info', duration: 4200 });
      } finally {
        setBusy('');
      }
    }
  }

  async function save() {
    const photoId = photo ? await store.saveImage(photo.thumb) : null;
    await store.saveWish({
      name: aiRes?.name || desc || type || CAT[cat].one,
      category: cat,
      type,
      colors,
      price: price ? Number(price) : null,
      url,
      photo: photoId,
      isCutout: !!photo?.cutout,
      local: local ? { score: local.score, verdict: local.verdict, outfits: local.outfits, pros: local.pros, cons: local.cons, pairs: local.pairsWith.map((i) => i.id) } : null,
      ai: aiRes,
      source: 'evaluate',
    });
    closeSheet(id);
    store.toast('Ajouté à tes envies', { icon: 'heartFill' });
  }

  const dictate = () => {
    if (rec) return rec.stop();
    const r = listen({ onFinal: (t) => { setRec(null); if (t) setDesc((d) => (d ? d + ' ' : '') + t); }, onError: () => { setRec(null); store.toast('Utilise le micro du clavier pour dicter', { icon: 'mic' }); } });
    setRec(r);
  };

  return html`<${Sheet} id=${id} closing=${closing} title="Évaluer un achat" full
    footer=${local || aiRes
      ? html`<div class="btn-row"><button class="btn" onClick=${evaluate} disabled=${!!busy}>Réévaluer</button><button class="btn primary" onClick=${save}><${Icon} name="heart" />Garder</button></div>`
      : html`<button class="btn primary block" onClick=${evaluate} disabled=${!!busy || (!type && !desc)}>${busy ? html`<${Spinner} />` : html`<${Icon} name="sparkles" />`}${busy || 'Évaluer'}</button>`}>
    ${photo
      ? html`<div class=${'preview' + (photo.cutout ? ' cut' : '')} style="aspect-ratio:4/3"><img src=${photo.url} alt="" /></div>`
      : html`<label class="pick" style="grid-template-columns:auto 1fr;justify-items:start;text-align:left;align-items:center">
          <span class="big"><${Icon} name="camera" /></span><span>${withPhoto ? 'Photo de la pièce (capture d’écran du site ou photo en magasin)' : 'Ajouter une photo (facultatif)'}</span>
          <input type="file" accept="image/*" onChange=${(e) => { onPhoto(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
        </label>`}
    ${busy && !local ? html`<div class="thinking" style="margin:12px 0 0"><span class="orb-mini"></span>${busy}…</div>` : null}
    <div class="form-stack">
      <${Field} label="Description">
        <textarea class="textarea" rows="2" placeholder="Ex. : surchemise en velours côtelé vert olive" value=${desc} onInput=${(e) => setDesc(e.currentTarget.value)}></textarea>
        ${voiceSupport().listen ? html`<button class="btn small soft" style="justify-self:start" onClick=${dictate}><${Icon} name=${rec ? 'stop' : 'mic'} />${rec ? 'Arrêter' : 'Dicter'}</button>` : null}
      <//>
      <${Field} label="Catégorie"><${Chips} options=${CATEGORIES.map((c) => ({ value: c.id, label: c.one }))} value=${cat} onChange=${(v) => { setCat(v); setType(''); }} /><//>
      <${Field} label="Type"><${Chips} options=${[...typesOf(cat), ...(type && !typesOf(cat).includes(type) ? [type] : [])]} value=${type} onChange=${setType} /><//>
      <${Field} label="Couleur"><${Swatches} value=${colors} onChange=${setColors} max=${2} /><//>
      <div class="group">
        <label class="cell no-icon"><span class="label">Prix (€)</span><input type="number" inputmode="decimal" placeholder="—" value=${price} onInput=${(e) => setPrice(e.currentTarget.value)} /></label>
        <label class="cell no-icon"><span class="label">Lien</span><input type="url" placeholder="https://…" value=${url} onInput=${(e) => setUrl(e.currentTarget.value)} /></label>
      </div>
    </div>
    <${ResultCards} local=${local} aiRes=${aiRes} itemsById=${itemsById} />
  <//>`;
}

export function WishSheet({ id, closing, wishId }) {
  const st = useStore();
  const w = st.wishlist.find((x) => x.id === wishId);
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  const photoUrl = useImage(w?.photo);
  if (!w) return null;
  const local = w.local ? { ...w.local, pairsWith: (w.local.pairs || []).map((id) => itemsById[id]).filter(Boolean) } : null;
  const bought = async () => {
    closeSheet(id);
    await store.deleteWish(w.id);
    openSheet('add', { initial: { name: w.name, category: w.category || 'top', type: w.type || '', colors: w.colors || [], price: w.price || null } });
  };
  const del = async () => {
    if (await askConfirm({ title: 'Retirer cette envie ?', confirm: 'Retirer', destructive: true })) {
      closeSheet(id);
      store.deleteWish(w.id);
    }
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Envie" full>
    <div class="relief"><div class=${'relief-card' + (photoUrl && !w.isCutout ? ' photo' : '')}><${ItemArt} item=${wishItem(w)} full /></div></div>
    <h2 class="item-title">${w.name}</h2>
    <p class="muted" style="margin:4px 0 0">${[w.type, w.colors?.map((c) => c.name).join(', '), w.price ? `${w.price} €` : w.priceRange].filter(Boolean).join(' · ')}</p>
    ${w.note ? html`<p style="line-height:1.45">${w.note}</p>` : null}
    ${w.url && /^https:\/\//.test(w.url) ? html`<a class="btn small soft" href=${w.url} target="_blank" rel="noopener" style="margin-top:8px"><${Icon} name="link" />Voir la pièce</a>` : null}
    <${ResultCards} local=${local} aiRes=${w.ai} itemsById=${itemsById} />
    ${w.query ? html`<div class="section"><h2 class="section-title">Chercher</h2><${Links} query=${w.query} department=${st.profile.department} /></div>` : null}
    <div class="btn-row" style="margin-top:22px">
      <button class="btn danger" onClick=${del}><${Icon} name="trash" />Retirer</button>
      <button class="btn primary" onClick=${bought}><${Icon} name="bag" />Je l'ai acheté</button>
    </div>
  <//>`;
}
