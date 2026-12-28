// Onglet « Shopping » : ce qui manque, évaluer un achat, liste d'envies.
import { html, useState, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, Segmented, Swatches, Field, ScoreRing, Thumb, ItemArt, Spinner, Empty, askConfirm, useImage, Stars } from './kit.js';
import { Icon } from './icons.js';
import { wardrobeGaps, evaluatePurchase, HIDE_REASONS, HIDE_REASON, hideEntry, activeHidden } from '../core/shopping.js';
import { shopLinks, usedPriceVerdict } from '../core/brands.js';
import { sizesFor } from '../core/morpho.js';
import { CATEGORIES, CAT, typesOf, TYPES } from '../core/taxonomy.js';
import { colorByName } from '../core/colors.js';
import { processPhoto } from '../core/image.js';
import { listen, voiceSupport } from '../core/voice.js';
import * as store from '../core/store.js';
import { parseDayKey } from '../core/util.js';
import { shoppingIdeas, nextIdeasState, trendIdeas, bagIdeas } from '../core/ideas.js';
import { TRENDS_SEASON } from '../core/trends.js';
import { linkInfo } from '../core/links.js';
import { parseRef } from '../core/refs.js';
import { missingPodium, ratePodium } from '../core/podium.js';

const toColors = (names) => (names || []).map((n) => ({ name: n, hex: colorByName(n)?.hex || '#999999' }));

/** Champ « lien de l'article » : coller depuis le presse-papiers, site reconnu sous le champ. */
function LinkField({ value, onChange, onInfo, autoFocus }) {
  const [txt, setTxt] = useState(value || '');
  const info = linkInfo(txt);
  const set = (t) => {
    setTxt(t);
    const i = linkInfo(t);
    onChange(i ? i.url : '');
    if (i && onInfo) onInfo(i);
  };
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!linkInfo(t)) return store.toast('Pas de lien dans le presse-papiers', { icon: 'link' });
      set(t);
    } catch {
      store.toast('Appuie longuement dans le champ, puis « Coller »', { icon: 'link' });
    }
  };
  return html`<div class="link-field">
    <div class="row">
      <input class="input" type="url" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="https://…" value=${txt} autofocus=${autoFocus}
        aria-label="Lien de l'article" onInput=${(e) => set(e.currentTarget.value)} />
      ${navigator.clipboard?.readText ? html`<button type="button" class="btn small soft" onClick=${paste}>Coller</button>` : null}
    </div>
    ${txt.trim()
      ? info
        ? html`<p class="footnote link-site"><${Icon} name="link" />${info.site}${info.title ? ' · ' + info.title : ''}</p>`
        : html`<p class="footnote link-site" style="color:var(--bad)">Ce n'est pas un lien web.</p>`
      : null}
  </div>`;
}

const siteOf = (url) => linkInfo(url)?.site || '';

function Prio({ p }) {
  const [label, tone] = p <= 1 ? ['Essentiel', 'warn'] : p === 2 ? ['Utile', 'accent'] : ['Bonus', ''];
  return html`<span class=${'tag ' + tone} style="flex:none">${label}</span>`;
}

/** Vinted, puis 3 marques choisies pour cette pièce (tes marques, les meilleures pour ce genre de pièce, une à découvrir). */
function Links({ advice }) {
  const st = useStore();
  const links = useMemo(() => shopLinks(advice, { items: st.items, prefs: st.profile }), [advice, st.items, st.profile]);
  const size = sizeHint(advice, st.profile.body);
  return html`<div class="shop-links">
    ${links.map((l) => html`<a class=${'shop-link' + (l.id === 'vinted' ? ' vinted' : '')} href=${l.url} target="_blank" rel="noopener">
      <b>${l.label}</b><span>${l.why}</span><${Icon} name="arrowUpRight" />
    </a>`)}
    ${size ? html`<p class="footnote shop-size"><${Icon} name="ruler" />${size}</p>` : null}
  </div>`;
}

/** « Ta taille probable : M » ou « jean W32 L32 », d'après tes mensurations. */
function sizeHint(advice, body) {
  if (!body || !Object.keys(body).length) return '';
  const s = sizesFor(body);
  const cat = advice.category;
  if (cat === 'bottom' && s.w) return `Ta taille probable : W${s.w}${s.l ? ' L' + s.l : ''}${advice.type === 'Jean' ? '' : ' (environ ' + (s.w + 10) + ' en taille française)'}`;
  if (['top', 'knit', 'outer'].includes(cat) && s.top) return `Ta taille probable : ${s.top}${s.topAlt ? ' ou ' + s.topAlt : ''}${/Chemise/.test(advice.type || '') && s.collar ? ` (col ${s.collar})` : ''}${s.topEstimated ? ', estimée' : ''}`;
  if (cat === 'shoes' && s.shoes) return `Ta pointure probable : ${String(s.shoes).replace('.', ',')}`;
  return '';
}

/** Guillemets et ponctuation collés à leur mot : jamais « ou : seuls en bout de ligne. */
const nb = (t) => String(t || '').replace(/« /g, '«\u00a0').replace(/ ([»:;?!])/g, '\u00a0$1');

/** Carte d'un conseil : « Ce qui manque » ou « Idées pour toi » (même croix, même écran de raison). */
function AdviceCard({ g, itemsById, department, onWish, index = 0 }) {
  const ref = g.orphan || g.ref;
  return html`<div class=${'card gap-card' + (g.idea ? ' idea' : '') + (g.pic ? ' has-pic' : '')} style=${g.idea ? `animation-delay:${index * 70}ms` : ''}>
    <div class="gap-head">
      <span class="gap-art"><${ItemArt} item=${{ type: g.type, category: g.category, colors: toColors(g.colors.slice(0, 1)), pic: g.pic }} /></span>
      <div class="grow">
        ${g.trend ? html`<span class="tag accent idea-tag trend-tag"><${Icon} name="flame" />${g.tag}</span>` : g.idea ? html`<span class="tag accent idea-tag">${g.tag}</span>` : html`<${Prio} p=${g.priority} />`}
        <h3>${g.title}</h3>
      </div>
      <button class="icon-btn gap-x" onClick=${() => openSheet('hidegap', { gap: g })} aria-label=${'Supprimer ce conseil : ' + g.title}><${Icon} name="xmark" /></button>
    </div>
    <p>${nb(g.why)}</p>
    ${ref && itemsById[ref] ? html`<div class="row"><${Thumb} item=${itemsById[ref]} /></div>` : null}
    ${!ref && g.pairs?.some((id) => itemsById[id])
      ? html`<div class="pair-row"><span class="footnote">Avec tes</span>${g.pairs.filter((id) => itemsById[id]).map((id) => html`<${Thumb} item=${itemsById[id]} onClick=${() => openSheet('item', { itemId: id })} />`)}</div>`
      : null}
    <div class="row wrap">${toColors(g.colors).map((c) => html`<span class="tag"><i style=${`display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.hex};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></i>${c.name}</span>`)}</div>
    <${Links} advice=${g} />
    <div class="row gap-actions">
      <button class="btn small soft" onClick=${() => onWish(g)}><${Icon} name="heart" />Mes envies</button>
      <button class="btn small soft" onClick=${() => openSheet('wishlink', { gap: g })}><${Icon} name="link" />Ajouter un lien</button>
    </div>
  </div>`;
}

/* ---------------- Podium : ce qui manque le plus ---------------- */

const RATE_LABEL = ['', 'Pas pour moi', 'Bof', 'Pourquoi pas', 'J’aime bien', 'Je la veux'];

function podiumOf(st) {
  return missingPodium(st.items, st.profile, { memory: st.memory, history: st.outfits, wishlist: st.wishlist });
}

const PodiumArt = ({ e }) => html`<${ItemArt} item=${{ type: e.type, category: e.category, colors: toColors(e.colors.slice(0, 1)) }} />`;

function Podium({ list }) {
  if (list.length < 3) return null;
  const [first, second, third] = list;
  const step = (e, place) => html`<button class=${'pd-step pd-' + place} onClick=${() => openSheet('podium', { kind: e.kind, entry: e })} aria-label=${`${place}e : ${e.title}, manque ${e.noteLabel} sur 10`}>
    <span class="pd-art"><${PodiumArt} e=${e} /></span>
    <span class="pd-name">${e.title}</span>
    ${e.rating ? html`<span class="pd-rated"><${Icon} name="starFill" />${e.rating}</span>` : null}
    <span class="pd-block"><b>${place}</b><small>${e.noteLabel}</small></span>
  </button>`;
  return html`<div class="podium">${step(second, 2)}${step(first, 1)}${step(third, 3)}</div>`;
}

function PodiumSection() {
  const st = useStore();
  const list = useMemo(() => (st.items.length ? podiumOf(st) : []), [st.items, st.profile, st.memory, st.outfits, st.wishlist]);
  if (list.length < 3) return null;
  const rated = Object.keys(st.profile.podium?.ratings || {}).length;
  return html`<section class="section">
    <h2 class="section-title">Ce qui te manque le plus <small>Note sur 10</small></h2>
    <div class="card podium-card">
      <${Podium} list=${list} />
      <div class="group pd-rest">
        ${list.slice(3).map((e) => html`<button class="cell" onClick=${() => openSheet('podium', { kind: e.kind, entry: e })}>
          <span class="pd-rank">${e.rank}</span>
          <span class="pd-thumb"><${PodiumArt} e=${e} /></span>
          <span class="label"><div class="pd-row-title">${e.title}</div><div class="footnote">${e.rating ? '★ ' + e.rating + ' · ' + RATE_LABEL[e.rating] : e.steered === 'up' ? 'Remontée grâce à tes notes' : e.steered === 'down' ? 'Descendue d’après tes notes' : e.fashion}</div></span>
          <span class="pd-note">${e.noteLabel}</span>
        </button>`)}
      </div>
    </div>
    <p class="section-sub" style="margin-top:10px">D'après les règles d'une garde-robe bien construite, ce que chaque pièce apporterait à la tienne, ta colorimétrie et ton style. ${rated ? `Tu as noté ${rated} pièce${rated > 1 ? 's' : ''} : tes notes orientent ce podium et mes idées.` : 'Touche une pièce pour la noter : tes notes orientent ce podium et mes idées.'}</p>
  </section>`;
}

export function PodiumSheet({ id, closing, kind, entry }) {
  const st = useStore();
  const list = useMemo(() => podiumOf({ ...st }), [st.items, st.profile, st.memory, st.outfits, st.wishlist]);
  const live = list.find((e) => e.kind === kind);
  const e = live || entry;
  const rating = st.profile.podium?.ratings?.[kind] || 0;
  const rate = async (r) => {
    const next = r === rating ? 0 : r;
    await store.updateProfile({ podium: ratePodium(st.profile, kind, next) });
    if (next === 1) store.toast('Retirée du podium et des idées', { icon: 'xmark' });
    else if (next >= 4) store.toast('Noté : plus de pièces de ce genre', { icon: 'heartFill' });
    else if (next) store.toast('Note enregistrée', { icon: 'checkCircle' });
  };
  const addWish = async () => {
    await store.saveWish({ name: e.title, category: e.category, type: e.type, colors: toColors(e.colors), note: e.fashion, query: e.query, source: 'podium' });
    store.toast('Ajouté à tes envies', { icon: 'heartFill' });
  };
  return html`<${Sheet} id=${id} closing=${closing} title=${live ? `N° ${live.rank} de ton podium` : 'Pièce du podium'}>
    <div class="pd-hero">
      <span class="pd-hero-art"><${PodiumArt} e=${e} /></span>
      <div class="grow">
        <h3>${e.title}</h3>
        <div class="pd-meter"><span class="pd-big">${live ? live.noteLabel : '–'}</span><span class="footnote">${live ? 'sur 10 : à quel point elle manque' : 'Retirée du podium'}</span></div>
      </div>
    </div>
    <div class="card stack" style="margin-top:14px">
      <p style="margin:0;line-height:1.45"><b>La règle de mode.</b> ${e.fashion}</p>
      ${e.why ? html`<p style="margin:0;line-height:1.45;color:var(--ink-2)">${e.why}</p>` : null}
      ${e.partners?.length ? html`<div class="row wrap" style="gap:8px">${e.partners.slice(0, 4).map((p) => html`<${Thumb} item=${p} />`)}</div>` : null}
      <div class="row wrap">${toColors(e.colors).map((c) => html`<span class="tag"><i style=${`display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.hex};box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)`}></i>${c.name}</span>`)}</div>
    </div>
    <div class="group-title">Ta note</div>
    <div class="card pd-rate">
      <${Stars} value=${rating} onChange=${rate} />
      <p class="footnote" style="margin:6px 0 0">${rating ? RATE_LABEL[rating] + ' · touche la même étoile pour effacer' : 'Ta note oriente le podium et les idées : 1 étoile la retire, 5 étoiles la garde en tête et fait remonter les pièces du même genre.'}</p>
    </div>
    <div class="group-title">Où la trouver</div>
    <${Links} advice=${e} />
    <div class="row gap-actions" style="margin-top:12px">
      <button class="btn small soft" onClick=${addWish}><${Icon} name="heart" />Mes envies</button>
      <button class="btn small soft" onClick=${() => openSheet('wishlink', { gap: { ...e, why: e.fashion } })}><${Icon} name="link" />Ajouter un lien</button>
    </div>
  <//>`;
}

export function Shop() {
  const st = useStore();
  const [tab, setTab] = useState('advice');
  const [spin, setSpin] = useState(0);
  const gaps = useMemo(() => wardrobeGaps(st.items, st.profile), [st.items, st.profile]);
  const hiddenCount = activeHidden(st.profile).length;
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  const ideasState = st.profile.shopIdeas || { round: 0, seen: [] };
  const [allTrends, setAllTrends] = useState(false);
  // Tendances de la saison accordées à ton dressing (les 4 premières, puis jusqu'à 8)
  const trends = useMemo(
    () => (st.items.length ? trendIdeas(st.items, st.profile, { memory: st.memory, history: st.outfits, wishlist: st.wishlist, gaps, count: 8 }) : []),
    [st.items, st.profile, st.memory, st.outfits, st.wishlist, gaps],
  );
  const shownTrends = allTrends ? trends : trends.slice(0, 4);
  const ideas = useMemo(
    () => (st.items.length ? shoppingIdeas(st.items, st.profile, { memory: st.memory, history: st.outfits, wishlist: st.wishlist, gaps, round: ideasState.round, seen: ideasState.seen, skipKinds: trends.slice(0, 4).map((t) => t.base).filter(Boolean) }) : []),
    [st.items, st.profile, st.memory, st.outfits, st.wishlist, gaps, trends],
  );

  // Sacoches : tant qu'il n'y en a pas dans le dressing (les 2 meilleures, puis les autres modèles)
  const [allBags, setAllBags] = useState(false);
  const bags = useMemo(
    () => (st.items.length ? bagIdeas(st.items, st.profile, { memory: st.memory, history: st.outfits, wishlist: st.wishlist }) : []),
    [st.items, st.profile, st.memory, st.outfits, st.wishlist],
  );

  const addWish = async (g) => {
    await store.saveWish(wishFromGap(g));
    store.toast('Ajouté à tes envies', { icon: 'heartFill' });
  };
  // Nouvelles idées : on retient celles qu'on vient de voir pour ne pas les remontrer tout de suite
  const refresh = async (scroll = false) => {
    setSpin((n) => n + 1);
    await store.updateProfile({ shopIdeas: nextIdeasState(ideasState, ideas) });
    if (scroll) document.getElementById('ideas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };


  // Les idées passent avant « Ce qui manque » quand il ne reste que des bonus
  const firstIdeas = ideas.length > 0 && !gaps.some((g) => g.priority <= 2);
  const gapsSection = html`<section class="section">
          <h2 class="section-title">Ce qui manque <small>${gaps.length ? gaps.length + ' piste' + (gaps.length > 1 ? 's' : '') : ''}</small></h2>
          ${!st.items.length
            ? html`<div class="card"><p class="muted" style="margin:0">Ajoute quelques pièces : j'analyserai ce qui manque à ton dressing.</p></div>`
            : gaps.length
              ? gaps.map((g) => html`<${AdviceCard} key=${g.id} g=${g} itemsById=${itemsById} department=${st.profile.department} onWish=${addWish} />`)
              : html`<div class="card"><p style="margin:0">${hiddenCount ? 'Plus aucun conseil pour l’instant : ton dressing couvre l’essentiel.' : 'Ton dressing couvre l\'essentiel. Bravo — pas besoin d\'acheter pour l\'instant.'}</p></div>`}
        </section>`;
  const ideasSection = st.items.length
          ? html`<section class="section" id="ideas">
              <div class="ideas-head">
                <h2 class="section-title">Idées pour toi</h2>
                <button class="btn small soft" onClick=${() => refresh()} aria-label="Actualiser les idées"><${Icon} name="refresh" class=${spin ? "spin-once" : ""} key=${spin} />Actualiser</button>
              </div>
              <p class="section-sub">Des pièces qui compléteraient ton dressing, choisies d'après ce qu'elles iraient avec tes vêtements, tes couleurs, tes styles et tes pièces préférées.</p>
              ${ideas.length
                ? ideas.map((g, i) => html`<${AdviceCard} key=${g.id} g=${g} index=${i} itemsById=${itemsById} department=${st.profile.department} onWish=${addWish} />`)
                : html`<div class="card"><p style="margin:0">Je n'ai plus d'idée qui respecte tes choix pour l'instant. Remets des conseils supprimés, ou ajoute des pièces : j'en trouverai d'autres.</p></div>`}
              <button class="btn soft block more-ideas" onClick=${() => refresh(true)}><${Icon} name="refresh" />D'autres idées</button>
            </section>`
          : null;

  const trendsSection = trends.length
    ? html`<section class="section" id="trends">
        <h2 class="section-title">Tendances de l'hiver <small>${TRENDS_SEASON.replace('Automne-hiver ', '')}</small></h2>
        <p class="section-sub">Les pièces fortes de la saison, gardées seulement si elles vont avec tes vêtements, ton style et tes couleurs.</p>
        ${shownTrends.map((g, i) => html`<${AdviceCard} key=${g.id} g=${g} index=${i} itemsById=${itemsById} department=${st.profile.department} onWish=${addWish} />`)}
        ${trends.length > 4
          ? html`<button class="btn soft block more-ideas" onClick=${() => setAllTrends(!allTrends)}><${Icon} name="chevronDown" class=${allTrends ? 'flip' : ''} />${allTrends ? 'Moins de tendances' : `${trends.length - 4} autre${trends.length - 4 > 1 ? 's' : ''} tendance${trends.length - 4 > 1 ? 's' : ''}`}</button>`
          : null}
      </section>`
    : null;

  const more = bags.length - 2;
  const bagsSection = bags.length
    ? html`<section class="section" id="bags">
        <h2 class="section-title">Sacoches <small>${bags.length} modèle${bags.length > 1 ? 's' : ''}</small></h2>
        <p class="section-sub">Des couleurs qui vont avec tes vestes, tes pulls et tes chaussures.</p>
        ${(allBags ? bags : bags.slice(0, 2)).map((g, i) => html`<${AdviceCard} key=${g.id} g=${g} index=${i} itemsById=${itemsById} department=${st.profile.department} onWish=${addWish} />`)}
        ${more > 0
          ? html`<button class="btn soft block more-ideas" onClick=${() => setAllBags(!allBags)}><${Icon} name="chevronDown" class=${allBags ? 'flip' : ''} />${allBags ? 'Moins de sacoches' : `${more} autre${more > 1 ? 's' : ''} modèle${more > 1 ? 's' : ''}`}</button>`
          : null}
      </section>`
    : null;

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

        <${PodiumSection} />
        ${bagsSection}
        ${firstIdeas ? [trendsSection, ideasSection, gapsSection] : [gapsSection, trendsSection, ideasSection]}
        ${hiddenCount
          ? html`<div class="section" style="margin-top:-6px"><button class="btn small ghost hidden-link" onClick=${() => openSheet('hiddengaps')}><${Icon} name="trash" />${hiddenCount} conseil${hiddenCount > 1 ? 's' : ''} supprimé${hiddenCount > 1 ? 's' : ''}</button></div>`
          : null}`
      : html`<section class="section">
          ${st.wishlist.length
            ? html`<div class="group">${st.wishlist.map((w) => html`<${WishRow} key=${w.id} wish=${w} />`)}</div>`
            : html`<${Empty} item=${{ type: 'Sac', category: 'accessory', colors: [{ name: 'Camel', hex: '#bf9563' }] }} title="Aucune envie pour l'instant" text="Ajoute ici les pièces qui te font de l'œil : je garde mon avis à côté pour t'aider à décider." >
                <button class="btn primary" onClick=${() => openSheet('evaluate', { withPhoto: true })}><${Icon} name="plus" />Évaluer une pièce</button>
              <//>`}
        </section>`}
  </main>`;
}

const wishFromGap = (g) => ({ name: g.title, category: g.category, type: g.type, colors: toColors(g.colors), note: g.why, query: g.query || g.searchQuery, priceRange: g.priceRange || '', source: g.source || 'gap', ...(g.pic ? { pic: g.pic } : {}) });

/** « Ajouter un lien » sur une idée : l'article trouvé rejoint tes envies, avec l'idée et ses conseils. */
export function WishLinkSheet({ id, closing, gap }) {
  const [url, setUrl] = useState('');
  const [price, setPrice] = useState('');
  const save = async () => {
    await store.saveWish({ ...wishFromGap(gap), url, price: price ? Number(String(price).replace(',', '.')) : null });
    closeSheet(id);
    store.toast('Ajouté à tes envies, avec le lien', { icon: 'heartFill' });
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Ajouter un lien"
    footer=${html`<button class="btn primary block" disabled=${!url} onClick=${save}><${Icon} name="heart" />Ajouter à mes envies</button>`}>
    <p class="muted" style="margin:0 4px 14px;line-height:1.45">Tu as trouvé un article pour « ${gap.title} » ? Colle son lien (Uniqlo, Zara, Vinted…) : je le garde dans tes envies avec cette idée.</p>
    <${LinkField} value=${url} onChange=${setUrl} />
    <div class="group" style="margin-top:14px">
      <label class="cell no-icon"><span class="label">Prix (€)</span><input type="text" inputmode="decimal" placeholder="Facultatif" value=${price} onInput=${(e) => setPrice(e.currentTarget.value)} /></label>
    </div>
  <//>`;
}

function wishItem(w) {
  return { id: w.id, name: w.name, type: w.type, category: w.category, colors: w.colors, thumb: w.photo || null, isCutout: w.isCutout, pic: w.photo ? null : w.pic };
}

function WishRow({ wish: w }) {
  const score = w.local?.score;
  const verdict = w.local?.verdict;
  return html`<button class="cell" onClick=${() => openSheet('wish', { wishId: w.id })}>
    <${Thumb} item=${wishItem(w)} />
    <span class="label"><div style="font-weight:600;font-size:16px">${w.name}</div>
      <div class="footnote">${[verdict, score != null ? `${String(score).replace('.', ',')}/10` : '', w.price ? `${String(w.price).replace(".", ",")} €` : w.priceRange, w.url ? siteOf(w.url) : ''].filter(Boolean).join(' · ') || 'Pas encore évaluée'}</div></span>
    <${Icon} name="chevronRight" class="chev" />
  </button>`;
}

function ResultCards({ local }) {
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
      : null}`;
}

export function EvaluateSheet({ id, closing, withPhoto }) {
  const st = useStore();
  const [photo, setPhoto] = useState(null);
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('top');
  const [type, setType] = useState('');
  const [colors, setColors] = useState([]);
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [local, setLocal] = useState(null);
  const [rec, setRec] = useState(null);

  async function onPhoto(file) {
    if (!file) return;
    setBusy('Préparation de la photo');
    try {
      const res = await processPhoto(file, { mode: 'local' });
      setPhoto({ ...res, url: URL.createObjectURL(res.display) });
      if (res.colors?.length) setColors(res.colors.slice(0, 1).map(({ name, hex }) => ({ name, hex })));
    } catch (e) {
      store.toast(e.message || 'Photo illisible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  }

  // Lien collé : la marque et, si l'adresse le dit, la pièce (type, couleur) remplissent la fiche
  function fromLink(info) {
    const r = info.title ? parseRef(info.title) : null;
    if (r?.ok) {
      const it = r.item;
      if (it.category && CAT[it.category]) setCat(it.category);
      if (it.type) setType(it.type);
      if (it.colors?.length && !colors.length) setColors(it.colors.slice(0, 2).map(({ name, hex }) => ({ name, hex })));
    }
    if (!desc.trim() && (info.title || info.brand)) setDesc([info.title, info.brand && !info.title.toLowerCase().includes(info.brand.toLowerCase()) ? info.brand : ''].filter(Boolean).join(' '));
  }

  async function evaluate() {
    const cand = { name: desc || type || CAT[cat].one, category: TYPES[type]?.cat || cat, type: type || typesOf(cat)[0], colors };
    setLocal(evaluatePurchase(cand, st.items, { prefs: st.profile }));
  }

  async function save() {
    const photoId = photo ? await store.saveImage(photo.thumb) : null;
    await store.saveWish({
      name: desc || type || CAT[cat].one,
      category: cat,
      type,
      colors,
      price: price ? Number(price) : null,
      url,
      photo: photoId,
      isCutout: !!photo?.cutout,
      local: local ? { score: local.score, verdict: local.verdict, outfits: local.outfits, pros: local.pros, cons: local.cons, pairs: local.pairsWith.map((i) => i.id) } : null,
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
    footer=${local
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
      <${Field} label="Lien de l'article (facultatif)" hint="Colle le lien du site : je reconnais la marque, et souvent la pièce."><${LinkField} value=${url} onChange=${setUrl} onInfo=${fromLink} /><//>
      <${Field} label="Description">
        <textarea class="textarea" rows="2" placeholder="Ex. : surchemise en velours côtelé vert olive" value=${desc} onInput=${(e) => setDesc(e.currentTarget.value)}></textarea>
        ${voiceSupport().listen ? html`<button class="btn small soft" style="justify-self:start" onClick=${dictate}><${Icon} name=${rec ? 'stop' : 'mic'} />${rec ? 'Arrêter' : 'Dicter'}</button>` : null}
      <//>
      <${Field} label="Catégorie"><${Chips} options=${CATEGORIES.map((c) => ({ value: c.id, label: c.one }))} value=${cat} onChange=${(v) => { setCat(v); setType(''); }} /><//>
      <${Field} label="Type"><${Chips} options=${[...typesOf(cat), ...(type && !typesOf(cat).includes(type) ? [type] : [])]} value=${type} onChange=${setType} /><//>
      <${Field} label="Couleur"><${Swatches} value=${colors} onChange=${setColors} max=${2} /><//>
      <div class="group">
        <label class="cell no-icon"><span class="label">Prix (€)</span><input type="number" inputmode="decimal" placeholder="—" value=${price} onInput=${(e) => setPrice(e.currentTarget.value)} /></label>
      </div>
    </div>
    <${ResultCards} local=${local} />
  <//>`;
}

export function WishSheet({ id, closing, wishId }) {
  const st = useStore();
  const w = st.wishlist.find((x) => x.id === wishId);
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  const photoUrl = useImage(w?.photo);
  if (!w) return null;
  const deal = siteOf(w.url) === 'Vinted' ? usedPriceVerdict(w, st.profile) : null;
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
    <p class="muted" style="margin:4px 0 0">${[w.type, w.colors?.map((c) => c.name).join(', '), w.price ? `${String(w.price).replace(".", ",")} €` : w.priceRange].filter(Boolean).join(' · ')}</p>
    ${deal ? html`<p style="margin:10px 0 0"><span class=${'tag ' + deal.tone} style="height:auto;min-height:26px;padding:4px 10px">${deal.text}</span></p>` : null}
    ${w.note ? html`<p style="line-height:1.45">${w.note}</p>` : null}
    <${WishLink} wish=${w} />
    ${local
      ? html`<${ResultCards} local=${local} />`
      : html`<button class="btn soft block" style="margin-top:14px" onClick=${() => evaluateWish(w, st)}><${Icon} name="sparkles" />Évaluer avec mon dressing</button>`}
    ${w.query ? html`<div class="section"><h2 class="section-title">Où la trouver</h2><${Links} advice=${{ id: w.id, query: w.query, type: w.type, category: w.category, title: w.name }} /></div>` : null}
    <div class="btn-row" style="margin-top:22px">
      <button class="btn danger" onClick=${del}><${Icon} name="trash" />Retirer</button>
      <button class="btn primary" onClick=${bought}><${Icon} name="bag" />Je l'ai acheté</button>
    </div>
  <//>`;
}

/** Lien d'une envie : l'ouvrir, le changer ou en ajouter un. */
function WishLink({ wish: w }) {
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(w.url || '');
  const ok = linkInfo(w.url || '');
  const save = async (v) => {
    await store.saveWish({ ...w, url: v });
    setEditing(false);
  };
  if (ok && !editing) {
    return html`<div class="row wrap" style="margin-top:10px">
      <a class="btn small primary" href=${ok.url} target="_blank" rel="noopener"><${Icon} name="arrowUpRight" />Voir sur ${ok.site}</a>
      <button class="btn small soft" onClick=${() => setEditing(true)}><${Icon} name="pencil" />Changer le lien</button>
    </div>`;
  }
  return html`<div class="card" style="margin-top:12px">
    <b style="display:block;margin-bottom:8px">Lien de l'article</b>
    <${LinkField} value=${url} onChange=${setUrl} />
    <div class="btn-row" style="margin-top:10px">
      ${ok ? html`<button class="btn small" onClick=${() => save('')}>Retirer le lien</button>` : null}
      <button class="btn small primary" disabled=${!url} onClick=${() => save(url)}>Enregistrer</button>
    </div>
  </div>`;
}

/** Avis du moteur local sur une envie (ajoutée depuis une idée, sans évaluation). */
async function evaluateWish(w, st) {
  const cat = w.category || TYPES[w.type]?.cat || 'top';
  const local = evaluatePurchase({ name: w.name, category: cat, type: w.type || typesOf(cat)[0], colors: w.colors || [] }, st.items, { prefs: st.profile });
  await store.saveWish({ ...w, local: { score: local.score, verdict: local.verdict, outfits: local.outfits, pros: local.pros, cons: local.cons, pairs: local.pairsWith.map((i) => i.id) } });
}

const fmtShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });

const HIDE_TOASTS = {
  have: 'Conseil supprimé. Ajoute ta pièce : mes conseils seront plus justes',
  style: 'Compris : plus de pièces de ce genre',
  useless: 'Conseil supprimé',
  later: 'Je te le reproposerai dans un mois',
  budget: 'Je te le reproposerai dans deux mois',
  other: 'Conseil supprimé, merci pour ta réponse',
};

/** Supprimer un conseil d'achat, en disant pourquoi (la raison change les conseils suivants). */
export function HideGapSheet({ id, closing, gap }) {
  const st = useStore();
  const [reason, setReason] = useState(null);
  const all = toColors(gap?.colors || []);
  const [colors, setColors] = useState([]); // couleurs refusées : aucune au départ
  const [note, setNote] = useState('');
  if (!gap) return null;
  const picked = colors.map((c) => c.name);
  const partial = reason === 'color' && picked.length > 0 && picked.length < all.length;
  const ready = reason && !(reason === 'color' && !picked.length);

  const save = async (thenAdd = false) => {
    const entry = hideEntry(gap, reason, { note, colors: picked });
    const keep = (st.profile.shopHidden || []).filter((e) => !(e.id === entry.id && e.reason === entry.reason) && !(e.until && e.until <= entry.date));
    await store.updateProfile({ shopHidden: [...keep, entry] });
    closeSheet(id);
    const text = reason === 'color' ? (partial ? `Conseil gardé, sans ${picked.join(', ').toLowerCase()}` : 'Compris : je ne te proposerai plus ces couleurs') : HIDE_TOASTS[reason];
    store.toast(text, { icon: reason === 'later' || reason === 'budget' ? 'clock' : 'checkCircle', duration: 3200 });
    if (thenAdd) setTimeout(() => openSheet('add', { initial: { name: '', category: gap.category || 'top', type: gap.type || '', colors: [] } }), 380);
  };

  const label = !ready ? (reason === 'color' ? 'Touche au moins une couleur' : 'Choisis une raison') : partial ? `Garder le conseil sans ${picked.length > 1 ? 'ces couleurs' : 'cette couleur'}` : 'Supprimer ce conseil';
  return html`<${Sheet} id=${id} closing=${closing} title="Supprimer ce conseil" full
    footer=${html`
      ${reason === 'have' ? html`<button class="btn soft block" style="margin-bottom:10px" onClick=${() => save(true)}><${Icon} name="plus" />Supprimer et ajouter ma pièce</button>` : null}
      <button class=${'btn block ' + (ready && !partial ? 'danger-fill' : 'primary')} onClick=${() => save()} disabled=${!ready}>${label}</button>`}>
    <div class="card hide-gap">
      <span class="hide-art"><${ItemArt} item=${{ type: gap.type, category: gap.category, colors: all }} /></span>
      <div class="grow"><b>${gap.title}</b><p>${gap.why}</p></div>
    </div>
    <h2 class="q-title" style="margin-top:18px">Pourquoi il ne te va pas ?</h2>
    <p class="q-sub">Ta réponse m'aide à mieux te conseiller.</p>
    <div class="answers">
      ${HIDE_REASONS.map((r) => {
        const on = reason === r.id;
        return html`<div class="reason-wrap">
          <button type="button" class=${'answer reason' + (on ? ' on' : '')} onClick=${() => setReason(r.id)} aria-pressed=${on}>
            <span class="reason-icon"><${Icon} name=${r.icon} /></span>
            <span class="grow"><b>${r.label}</b><small>${r.id === 'color' && on ? 'Je ne te proposerai plus ces couleurs' : r.sub}</small></span>
            ${on ? html`<${Icon} name="checkCircle" />` : null}
          </button>
          ${on && r.id === 'color' && all.length
            ? html`<div class="reason-extra">
                <p class="footnote">Touche les couleurs qui ne te plaisent pas :</p>
                <${Swatches} value=${colors} onChange=${setColors} names=${all.map((c) => c.name)} max=${all.length} />
              </div>`
            : null}
          ${on && r.id === 'other'
            ? html`<div class="reason-extra"><textarea class="textarea" rows="2" placeholder="Facultatif" value=${note} onInput=${(e) => setNote(e.currentTarget.value)}></textarea></div>`
            : null}
        </div>`;
      })}
    </div>
  <//>`;
}

/** Les conseils supprimés, avec leur raison : on peut les remettre. */
export function HiddenGapsSheet({ id, closing }) {
  const st = useStore();
  const list = activeHidden(st.profile);
  const restore = async (e) => {
    await store.updateProfile({ shopHidden: (st.profile.shopHidden || []).filter((x) => x !== e) });
    store.toast('Conseil remis', { icon: 'refresh' });
    if (list.length <= 1) closeSheet(id);
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Conseils supprimés">
    ${list.length
      ? html`<div class="group">
          ${list.map((e) => {
            const r = HIDE_REASON[e.reason] || HIDE_REASON.other;
            const isColor = e.reason === 'color' && e.colors?.length;
            const cols = isColor ? e.colors.join(', ').toLowerCase() : '';
            const title = isColor ? `Plus ${/^[aeiouyéèêàâîôû]/i.test(cols) ? 'd’' : 'de '}${cols}` : e.title;
            const detail = isColor
              ? `Pas ces couleurs · depuis « ${e.title} »`
              : [r.label, e.until ? `revient le ${fmtShort.format(parseDayKey(e.until))}` : ''].filter(Boolean).join(' · ');
            return html`<div class="cell no-icon hidden-row">
              <span class="label"><div style="font-weight:600">${title}</div><div class="footnote">${detail}</div>${e.note ? html`<div class="footnote">« ${e.note} »</div>` : null}</span>
              <button class="btn small soft" onClick=${() => restore(e)}>Remettre</button>
            </div>`;
          })}
        </div>
        <p class="group-foot">« Pas mon style » retire cette sorte de pièce de tous mes conseils (idées, tendances et podium), et « Pas ces couleurs » retire ces couleurs de tous mes conseils.</p>`
      : html`<p class="muted" style="margin:4px">Aucun conseil supprimé.</p>`}
  <//>`;
}
