// Onglet « Profil » : style, statistiques, journal, préférences et réglages.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, Segmented, Swatches, Field, Switch, ItemArt, Thumb, Cell, Spinner, askConfirm } from './kit.js';
import { Icon } from './icons.js';
import { computeProfile } from '../core/profile.js';
import { outerBelow } from '../core/engine.js';
import { STYLES, OCCASIONS, OCC } from '../core/taxonomy.js';
import { frenchVoices, speak, voiceSupport } from '../core/voice.js';
import { isStandalone, isIOS } from '../core/util.js';
import { enablePush, sendTest, notifierStatus, requestPermission, syncNotifier, wakeLink, imageLink, textLink, widgetLink, supportsImages, supportsWidget, NOTIFIER_DEPLOY_URL } from '../core/notify.js';
import { widgetScript, WIDGETS } from '../core/widget.js';
import { syncOutfitImages, syncWidgetBoard } from './outfit-notify.js';
import { currentOutfit } from './today.js';
import * as idb from '../core/idb.js';
import * as store from '../core/store.js';
import { embellishItem, makeIso } from './wardrobe.js';
import { isoSpecFor } from '../core/iso.js';
import { KnowYou } from './questions.js';
import { Calendar } from './history.js';
import { WrapList } from './wrap.js';
import { MorphoColorCard } from './morpho.js';
import { THEMES, themeById, isDark } from '../core/themes.js';
import { isPack, packPlan, onlyModels, onlyFilms } from '../core/shots.js';

export function Profile() {
  const st = useStore();
  const prof = useMemo(() => computeProfile(st.items, st.outfits, st.memory, st.profile), [st.items, st.outfits, st.memory, st.profile]);
  const p = st.profile;
  const initial = (p.name || '?').trim().charAt(0).toUpperCase();

  return html`<main class="view">
    <div class="profile-head">
      <div class="avatar">${initial}</div>
      <h1>${p.name || 'Mon profil'}</h1>
      <div class="archetype">${prof.title}</div>
      <div class="footnote">${[prof.paletteLabel, prof.formalityLabel].filter(Boolean).join(' · ')}</div>
    </div>

    <div class="card confidence" style="margin-top:18px">
      <div class="row between"><b>Je te connais à ${Math.round(prof.confidence * 100)} %</b><${Icon} name="sparkles" style="width:20px;height:20px;color:var(--accent)" /></div>
      <div class="bar"><i style=${`width:${Math.max(4, prof.confidence * 100)}%;background:var(--accent)`}></i></div>
      <p class="footnote" style="margin:0">Chaque réponse, chaque tenue portée, chaque « j'aime » ou pièce changée affine mes propositions.</p>
      <${KnowYou} />
    </div>

    <${MorphoColorCard} />

    ${prof.stats.pieces
      ? html`<section class="section">
          <h2 class="section-title">Ton style</h2>
          <div class="card">
            <div class="bars">${prof.styles.slice(0, 5).map((s) => html`<div class="bar-row"><span>${s.name}</span><span class="bar"><i style=${`width:${Math.round(s.share * 100)}%`}></i></span><span>${Math.round(s.share * 100)} %</span></div>`)}</div>
            ${!prof.styles.length ? html`<p class="muted" style="margin:0">Indique des styles sur tes pièces ou dans tes préférences.</p>` : null}
          </div>
          <div class="card">
            <div class="palette">${prof.palette.map((c) => html`<i style=${`flex:${c.share};background:${c.hex}`} title=${c.name}></i>`)}</div>
            <div class="palette-legend">${prof.palette.map((c) => html`<span><i style=${`background:${c.hex}`}></i>${c.name} ${Math.round(c.share * 100)} %</span>`)}</div>
            <p class="footnote" style="margin:10px 0 0">La couleur principale de chaque pièce, comptée une fois.</p>
          </div>
        </section>
        <section class="section">
          <h2 class="section-title">En chiffres</h2>
          <div class="stat-grid">
            <div class="stat"><b>${prof.stats.pieces}</b><span>Pièces</span></div>
            <div class="stat"><b>${prof.stats.worn}</b><span>Tenues portées</span></div>
            <div class="stat"><b>${Math.round(prof.stats.utilization * 100)} %</b><span>Du dressing porté (30 j)</span></div>
            <div class="stat"><b>${prof.stats.streak} j</b><span>Série en cours</span></div>
            ${prof.stats.costPerWear != null ? html`<div class="stat"><b>${prof.stats.costPerWear.toFixed(2).replace('.', ',')} €</b><span>Coût moyen par port</span></div>` : null}
            <div class="stat"><b>${prof.stats.likes}</b><span>Tenues aimées</span></div>
          </div>
        </section>
        ${prof.favorites.length
          ? html`<section class="section"><h2 class="section-title">Tes favorites</h2><div class="thumbs">${prof.favorites.map((f) => html`<${Thumb} item=${f.item} onClick=${() => openSheet('item', { itemId: f.item.id })} />`)}</div></section>`
          : null}
        ${prof.sleeping.length
          ? html`<section class="section"><h2 class="section-title">À redécouvrir <small>pas portées depuis 2 mois</small></h2><div class="thumbs">${prof.sleeping.map((it) => html`<${Thumb} item=${it} onClick=${() => openSheet('item', { itemId: it.id })} />`)}</div></section>`
          : null}`
      : null}

    ${prof.stats.pieces
      ? html`<section class="section">
          <h2 class="section-title">Historique <small>tes tenues jour par jour</small></h2>
          <div class="card"><${Calendar} outfits=${st.outfits} items=${st.items} profile=${st.profile} /></div>
          <${WrapList} outfits=${st.outfits} max=${3} />
        </section>`
      : null}

    <div class="group-title">Mes préférences</div>
    <div class="group">
      <${Cell} icon="person" color="#5e5ce6" label="Profil et goûts" value=${p.likedStyles?.slice(0, 2).join(', ')} onClick=${() => openSheet('prefs')} />
      <${Cell} icon="location" color="#0a84ff" label="Ville" value=${st.settings.location?.name || 'Non définie'} onClick=${() => openSheet('location')} />
    </div>

    <div class="group-title">Réglages</div>
    <div class="group">
      <${Cell} icon="palette" color="#af52de" label="Thème" value=${themeById(st.settings.theme).name} onClick=${() => openSheet('theme')} />
      <${Cell} icon="hanger" color="#5e5ce6" label="Animation du matin"><${Switch} checked=${st.settings.intro !== false} label="Animation du matin" onChange=${(intro) => store.updateSettings({ intro })} /><//>
      ${st.settings.intro !== false ? html`<${Cell} icon="refresh" color="#5e5ce6" label="Revoir l’animation" onClick=${() => dispatchEvent(new Event('dressing-intro'))} />` : null}
      <${Cell} icon="bell" color="#ff3b30" label="Réveil et notifications" value=${st.settings.notifier.enabled ? st.settings.wakeTime : 'Désactivées'} onClick=${() => openSheet('notif')} />
      <${Cell} icon="layers" color="#34c759" label="Widgets" value=${st.settings.notifier.enabled && st.settings.notifier.widget ? `${WIDGETS.length} widgets` : 'Désactivés'} onClick=${() => openSheet('notif', st.settings.notifier.enabled && st.settings.notifier.ownerKey ? { focus: 'widgets' } : {})} />
      <${Cell} icon="speaker" color="#34c759" label="Voix" value=${st.settings.voice.speak ? 'Questions lues' : 'Muette'} onClick=${() => openSheet('voice')} />
      <${Cell} icon="wand" color="#ff9500" label="Photos : détourage et retouche" value=${{ local: 'Sur l’appareil', ai: 'Modèle IA', none: 'Désactivé' }[st.settings.cutout]} onClick=${() => openSheet('cutout')} />
      <${Cell} icon="download" color="#8e8e93" label="Sauvegarde et données" onClick=${() => openSheet('data')} />
    </div>
    <p class="group-foot">Tes vêtements, photos et réglages restent sur cet appareil. Tout est gratuit, sans compte ni abonnement.</p>
  </main>`;
}

/* ---------------- Feuilles de réglages ---------------- */

export function PrefsSheet({ id, closing }) {
  const st = useStore();
  const [d, setD] = useState({ ...st.profile, sizes: { ...st.profile.sizes } });
  const set = (patch) => setD({ ...d, ...patch });
  const save = async () => {
    await store.updateProfile(d);
    closeSheet(id);
    store.toast('Préférences enregistrées');
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Profil et goûts" full
    left=${html`<button class="btn ghost small" onClick=${() => closeSheet(id)}>Annuler</button>`}
    right=${html`<button class="btn ghost small" style="font-weight:700" onClick=${save}>OK</button>`}>
    <div class="form-stack" style="margin-top:4px">
      <${Field} label="Prénom"><input class="input" value=${d.name} onInput=${(e) => set({ name: e.currentTarget.value })} /><//>
      <${Field} label="Styles que tu aimes"><${Chips} multi options=${STYLES} value=${d.likedStyles} onChange=${(v) => set({ likedStyles: v, dislikedStyles: d.dislikedStyles.filter((x) => !v.includes(x)) })} /><//>
      <${Field} label="Styles que tu n'aimes pas"><${Chips} multi options=${STYLES} value=${d.dislikedStyles} onChange=${(v) => set({ dislikedStyles: v, likedStyles: d.likedStyles.filter((x) => !v.includes(x)) })} /><//>
      <${Field} label="Couleurs préférées"><${Swatches} value=${d.likedColors.map((n) => ({ name: n }))} max=${6} onChange=${(v) => set({ likedColors: v.map((c) => c.name) })} /><//>
      <${Field} label="Couleurs à éviter"><${Swatches} value=${d.dislikedColors.map((n) => ({ name: n }))} max=${6} onChange=${(v) => set({ dislikedColors: v.map((c) => c.name) })} /><//>
      <${Field} label="Tes journées types"><${Chips} multi options=${OCCASIONS.map((o) => ({ value: o.id, label: o.label }))} value=${d.occasions} onChange=${(v) => set({ occasions: v })} /><//>
      <${Field} label="Veste ou manteau d'office" hint=${`Quand le ressenti est à ${outerBelow(d)}° ou moins, la tenue proposée a toujours une veste ou un manteau.`}>
        <${Segmented} options=${[10, 12, 15, 18].map((v) => ({ value: v, label: `≤ ${v}°` }))} value=${outerBelow(d)} onChange=${(v) => set({ outerBelow: v })} />
      <//>
      <${Field} label="Ce que tu ne portes jamais"><input class="input" placeholder="Ex. : le jaune, les slims, les cols roulés" value=${d.avoid} onInput=${(e) => set({ avoid: e.currentTarget.value })} /><//>
      <${Field} label="Tes notes de style" hint="Ce que je retiens aussi de tes questionnaires vocaux."><textarea class="textarea" value=${d.notes} onInput=${(e) => set({ notes: e.currentTarget.value })}></textarea><//>
      <${Field} label="Rayon pour les idées shopping"><${Segmented} options=${[{ value: 'homme', label: 'Homme' }, { value: 'femme', label: 'Femme' }, { value: '', label: 'Les deux' }]} value=${d.department} onChange=${(v) => set({ department: v })} /><//>
      <div class="group">
        <label class="cell no-icon"><span class="label">Taille haut</span><input type="text" value=${d.sizes.top} placeholder="—" onInput=${(e) => set({ sizes: { ...d.sizes, top: e.currentTarget.value } })} /></label>
        <label class="cell no-icon"><span class="label">Taille bas</span><input type="text" value=${d.sizes.bottom} placeholder="—" onInput=${(e) => set({ sizes: { ...d.sizes, bottom: e.currentTarget.value } })} /></label>
        <label class="cell no-icon"><span class="label">Pointure</span><input type="text" value=${d.sizes.shoes} placeholder="—" onInput=${(e) => set({ sizes: { ...d.sizes, shoes: e.currentTarget.value } })} /></label>
        <label class="cell no-icon"><span class="label">Budget habituel</span><input type="text" value=${d.budget} placeholder="Ex. : 50 € par pièce" onInput=${(e) => set({ budget: e.currentTarget.value })} /></label>
      </div>
    </div>
  <//>`;
}

const copyText = (text, done = 'Lien copié') =>
  navigator.clipboard
    .writeText(text)
    .then(() => store.toast(done, { icon: 'link' }))
    .catch(() => store.toast('Copie impossible : sélectionne le texte à la main', { tone: 'bad', icon: 'info' }));

/** Copie le nouveau code du service (pour le mettre à jour dans Cloudflare). */
async function copyWorkerCode() {
  try {
    const text = fetch('./notifier/worker.js', { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error();
      return r.text();
    });
    // Safari exige une copie « dans le geste » : on lui passe une promesse
    if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await text);
    store.toast('Code copié', { icon: 'checkCircle' });
  } catch (_) {
    store.toast('Copie impossible : ouvre le fichier notifier/worker.js du projet', { tone: 'bad', icon: 'info', duration: 5000 });
  }
}

/** Notification avec l'image de la tenue, via l'app Raccourcis (le Web Push d'iPhone n'affiche pas d'image). */
function ImageNotif({ n }) {
  const [busy, setBusy] = useState(false);
  const outdated = n.imageError === 'outdated';
  // service pas encore à jour : il se redéploie tout seul depuis GitHub, on revérifie à l'ouverture
  useEffect(() => {
    if (n.imageMode && outdated) prepare(false);
  }, []);
  const toggle = async (v) => {
    const patch = v ? { imageMode: true, useAlarm: true, alarmBefore: !!n.useAlarm, imageError: '' } : { imageMode: false, useAlarm: !!n.alarmBefore };
    await store.updateSettings({ notifier: patch });
    syncNotifier(store.getState()).catch(() => {});
    if (v) prepare(false);
  };
  const prepare = async (open = true) => {
    setBusy(true);
    try {
      await store.refreshWeather().catch(() => {});
      const cur = currentOutfit();
      if (!cur.main) throw new Error('Ajoute quelques pièces pour avoir une tenue.');
      await syncOutfitImages({ ...cur, force: true });
      await store.updateSettings({ notifier: { imageError: '' } });
      store.toast('Image de la tenue prête', { icon: 'checkCircle' });
      if (open) window.open(imageLink(store.getState().settings.notifier), '_blank', 'noopener');
    } catch (e) {
      await store.updateSettings({ notifier: { imageError: e.outdated ? 'outdated' : e.message } });
      if (!e.outdated) store.toast(e.message, { tone: 'bad', icon: 'info', duration: 5000 });
    } finally {
      setBusy(false);
    }
  };
  return html`<div class="group-title">Notification avec l'image</div>
    <div class="group">
      <div class="cell"><span class="ic" style="background:#5856d6"><${Icon} name="sparkles" /></span><span class="label">Image de ma tenue (Raccourcis)</span>
        <${Switch} checked=${!!n.imageMode} label="Image de ma tenue (Raccourcis)" onChange=${toggle} />
      </div>
    </div>
    <p class="group-foot">${n.imageMode
      ? "L'app prépare l'image de ta tenue du jour et de demain. Au réveil, Raccourcis l'affiche dans une notification. La notification texte habituelle est coupée pour ne pas en recevoir deux."
      : "Sur iPhone, une web app ne peut pas mettre d'image dans ses notifications. L'app Raccourcis, elle, le peut : active ceci pour recevoir directement l'image de ta tenue."}</p>
    ${n.imageMode && outdated
      ? html`<div class="card stack img-update" style="margin-top:10px">
          <b>Ton service se met à jour tout seul</b>
          <p class="footnote" style="margin:0;line-height:1.5">Il est relié à ton projet GitHub : chaque nouvelle version de Dressing y arrive toute seule en 2 à 3 minutes. <b>Rien à copier ni à modifier dans Cloudflare.</b> Réessaie dans un instant.</p>
          <button class="btn block" onClick=${() => prepare(false)} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="refresh" />`}Réessayer</button>
          <p class="footnote" style="margin:0;line-height:1.5">Toujours bloqué au bout de 15 minutes ? Seulement depuis un ordinateur : <button class="link-btn" onClick=${copyWorkerCode}>copier le nouveau code</button> et le coller dans Cloudflare (le téléphone n'affiche pas le clavier dans cet éditeur).</p>
        </div>`
      : null}
    ${n.imageMode && !outdated
      ? html`<div class="card stack" style="margin-top:10px">
          <b>Ton lien image</b>
          <p class="footnote" style="margin:0;word-break:break-all">${imageLink(n)}</p>
          <button class="btn soft block" onClick=${() => copyText(imageLink(n))}><${Icon} name="link" />Copier le lien image</button>
          <ol class="steps">
            <li>Dans <b>Raccourcis</b> › <b>Automatisation</b> › <b>+</b> › <b>Alarme</b> › « Est arrêtée » (ou <b>Heure de la journée</b>) › <b>Exécuter immédiatement</b> › <b>Nouveau raccourci vide</b>.</li>
            <li>Ajoute l'action <b>Obtenir le contenu de l'URL</b> et colle le lien image.</li>
            <li>Ajoute l'action <b>Afficher la notification</b>, écris « Ta tenue du jour », puis touche la flèche › <b>Pièce jointe</b> : <b>Contenu de l'URL</b>.</li>
            <li>Tu avais déjà une automatisation avec le lien « /wake » ? Retire-lui cette action, sinon tu auras deux notifications.</li>
          </ol>
          <p class="footnote" style="margin:0;line-height:1.5">Bonus : pour ajouter « Bonjour, la météo et les pièces » sous l'image, ajoute avant la notification une 2e action <b>Obtenir le contenu de l'URL</b> avec <button class="link-btn" onClick=${() => copyText(textLink(n), 'Lien texte copié')}>le lien texte</button> et mets ce résultat dans le texte de la notification (la pièce jointe reste le premier « Contenu de l'URL »).</p>
          <button class="btn block" onClick=${() => prepare(true)} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="eye" />`}Préparer et voir l'image</button>
          ${n.imageError ? html`<p class="footnote" style="margin:0;color:var(--bad)">${n.imageError}</p>` : null}
          <p class="footnote" style="margin:0">Garde ces liens secrets. L'image se met à jour à chaque fois que tu ouvres Dressing ; si tu ne l'as pas ouverte la veille, la notification t'invite à l'ouvrir.</p>
        </div>`
      : null}`;
}

/** Widgets de l'écran d'accueil (prochaine tenue, semaine, chiffres, à ressortir, achat), via l'app gratuite Scriptable. */
function WidgetSetup({ n }) {
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(null);
  const prepare = async () => {
    setBusy(true);
    try {
      if (!(await supportsImages(n, { fresh: true })) || !supportsWidget(n)) {
        setOk(false);
        return;
      }
      setOk(true);
      await store.refreshWeather().catch(() => {});
      const cur = currentOutfit();
      if (cur.main) await syncOutfitImages({ ...cur, force: true });
      else await syncWidgetBoard({ force: true });
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info', duration: 5000 });
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (n.widget) prepare();
  }, []);
  const toggle = async (v) => {
    await store.updateSettings({ notifier: { widget: v } });
    if (v) prepare();
  };
  return html`<div class="group-title" id="widgets">Widgets écran d'accueil</div>
    <div class="group">
      <div class="cell"><span class="ic" style="background:#34c759"><${Icon} name="eye" /></span><span class="label">Widgets Dressing</span>
        <${Switch} checked=${!!n.widget} label="Widgets Dressing" onChange=${toggle} />
      </div>
    </div>
    <p class="group-foot">${n.widget
      ? '5 widgets, en petit, moyen ou grand, et sur l’écran verrouillé. Touche un mot pour le copier.'
      : "Une web app ne peut pas créer de widget sur iPhone. L'app gratuite Scriptable, elle, le peut : active ceci pour voir ta prochaine tenue, ta semaine, tes chiffres, les pièces à ressortir et ton prochain achat sur l'écran d'accueil ou l'écran verrouillé."}</p>
    ${n.widget
      ? html`<div class="group">
          ${WIDGETS.map((wd) => html`<button class="cell widget-cell" onClick=${() => (wd.word ? copyText(wd.word, `« ${wd.word} » copié`) : store.toast('Laisse « Parameter » vide pour celui-ci'))}>
            <span class="ic" style=${`background:${wd.color}`}><${Icon} name=${wd.icon} /></span>
            <span class="label">${wd.name}<small>${wd.line}</small></span>
            <span class="widget-word">${wd.word || 'vide'}</span>
          </button>`)}
        </div>`
      : null}
    ${n.widget && ok === false
      ? html`<div class="card stack" style="margin-top:10px">
          <b>Ton service se met à jour</b>
          <p class="footnote" style="margin:0;line-height:1.5">Il reçoit la nouvelle version de Dressing tout seul en 2 à 3 minutes. Réessaie dans un instant.</p>
          <button class="btn block" onClick=${prepare} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="refresh" />`}Réessayer</button>
        </div>`
      : null}
    ${n.widget && ok !== false
      ? html`<div class="card stack" style="margin-top:10px">
          <ol class="steps">
            <li>Installe <b>Scriptable</b> depuis l'App Store (gratuit, sans pub).</li>
            <li>Touche <b>Copier le script</b> ci-dessous. Dans Scriptable, touche <b>+</b>, colle, puis renomme le script « Dressing ».</li>
            <li>Sur l'écran d'accueil, appui long › <b>Modifier</b> › <b>Ajouter un widget</b> › <b>Scriptable</b>. La taille <b>moyenne</b> est la plus belle pour la tenue et la semaine en photos.</li>
            <li>Appui long sur le widget › <b>Modifier le widget</b> › <b>Script</b> : « Dressing ». Laisse « When Interacting » sur <b>Open URL</b> : en le touchant, tu verras ta tenue en grand et en couleur.</li>
            <li>Dans <b>Parameter</b>, écris le mot du widget voulu (voir la liste) : <b>semaine</b>, <b>chiffres</b>, <b>ressortir</b> ou <b>achat</b>. Laisse vide pour la prochaine tenue. Ajoute autant de widgets que tu veux, avec le même script.</li>
          </ol>
          <button class="btn primary block" onClick=${() => copyText(widgetScript(widgetLink(n)), 'Script copié')}><${Icon} name="link" />Copier le script</button>
          <button class="btn block" onClick=${prepare} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="refresh" />`}Actualiser les widgets</button>
          <p class="footnote" style="margin:0;line-height:1.5">Ça marche aussi sur l'écran verrouillé (widget rond, rectangulaire ou en ligne) : iOS l'affiche sans couleur, alors tes pièces y apparaissent en silhouettes blanches. Sur l'écran d'accueil, garde les icônes en <b>Clair</b>, <b>Sombre</b> ou <b>Automatique</b> : en « Transparent » ou « Teinté », iOS enlève aussi les couleurs des widgets. Les widgets se mettent à jour tout seuls ; leurs données, elles, sont préparées quand tu ouvres Dressing. Tu avais déjà les widgets ? Recopie le script une fois et remplace l'ancien dans Scriptable. Garde le script pour toi : il contient ta clé.</p>
        </div>`
      : null}`;
}

export function NotifSheet({ id, closing, focus }) {
  const st = useStore();
  const n = st.settings.notifier;
  const [url, setUrl] = useState(n.url);
  const [ical, setIcal] = useState(n.ical);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const installed = isStandalone();
  const pushOK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(() => {
    if (n.url) notifierStatus(n).then(setStatus).catch(() => setStatus(null));
    // ouverte depuis « Widgets » : on descend jusqu'aux widgets
    if (focus) setTimeout(() => document.getElementById(focus)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 450);
  }, []);
  const activate = async () => {
    setBusy(true);
    try {
      await requestPermission();
      await store.updateSettings({ notifier: { url: url.trim().replace(/\/+$/, ''), ical: ical.trim() } });
      await enablePush(store.getState());
      store.toast('Notifications activées', { icon: 'bell' });
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info', duration: 5000 });
    } finally {
      setBusy(false);
    }
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Réveil et notifications" full>
    <div class="group">
      <label class="cell"><span class="ic" style="background:#ff9500"><${Icon} name="clock" /></span><span class="label">Heure de réveil</span>
        <input type="time" value=${st.settings.wakeTime} onChange=${(e) => store.updateSettings({ wakeTime: e.currentTarget.value || '07:30' })} /></label>
    </div>
    <p class="group-foot">Chaque matin à cette heure, une notification t'invite à découvrir ta tenue du jour, avec la météo.</p>

    <div class="group-title">Notifications push</div>
    ${!installed
      ? html`<div class="hint"><${Icon} name="info" /><span>${isIOS() ? 'Sur iPhone, les notifications ne marchent que depuis l’app installée : dans Safari, touche Partager › « Sur l’écran d’accueil », puis rouvre l’app depuis son icône.' : 'Installe d’abord l’app sur ton écran d’accueil pour recevoir les notifications.'}</span></div>`
      : !pushOK
        ? html`<div class="hint"><${Icon} name="info" /><span>Ton navigateur ne gère pas les notifications push.</span></div>`
        : null}
    <div class="stack" style="margin-top:10px">
      ${!n.url
        ? html`<div class="card stack">
            <b>1. Crée ton service gratuit (une seule fois)</b>
            <p class="footnote" style="margin:0">Un compte Cloudflare gratuit suffit. Le bouton crée tout automatiquement ; à la fin, copie l'adresse qui se termine par « workers.dev ».</p>
            <a class="btn soft block" href=${NOTIFIER_DEPLOY_URL} target="_blank" rel="noopener"><${Icon} name="arrowUpRight" />Créer mon service sur Cloudflare</a>
            <b>2. Colle son adresse ci-dessous</b>
          </div>`
        : null}
      <${Field} label="Adresse de ton service de notifications" hint="Le guide pas à pas est aussi dans le fichier dressing/notifier/LISEZMOI.md.">
        <input class="input" type="url" placeholder="https://dressing-notifier.toi.workers.dev" value=${url} onInput=${(e) => setUrl(e.currentTarget.value)} autocapitalize="off" />
      <//>
      <${Field} label="Lien iCal de ton agenda (facultatif)" hint="Google Agenda : Paramètres › ton agenda › « Adresse secrète au format iCal ». iCloud : partage public du calendrier. Je lis les événements du jour pour deviner l'occasion.">
        <input class="input" type="url" placeholder="https://calendar.google.com/…/basic.ics" value=${ical} onInput=${(e) => setIcal(e.currentTarget.value)} autocapitalize="off" />
      <//>
      <button class="btn primary block" onClick=${activate} disabled=${busy || !url.trim()}>${busy ? html`<${Spinner} />` : html`<${Icon} name="bell" />`}${n.enabled ? 'Mettre à jour' : 'Activer les notifications'}</button>
      ${n.enabled ? html`<button class="btn block" onClick=${() => sendTest(n).then(() => store.toast('Notification envoyée', { icon: 'bell' })).catch((e) => store.toast(e.message, { tone: 'bad', icon: 'info' }))}>Envoyer une notification de test</button>` : null}
      ${status ? html`<p class="footnote center">${n.useAlarm ? 'Service joint' : `Service joint · prochain envoi à ${status.wakeTime || st.settings.wakeTime}`}</p>` : null}
    </div>

    ${n.enabled && n.ownerKey ? html`<${ImageNotif} n=${n} />` : null}
    ${n.enabled && n.ownerKey ? html`<${WidgetSetup} n=${n} />` : null}
    ${n.enabled && n.ownerKey && n.imageMode
      ? null
      : n.enabled && n.ownerKey
      ? html`<div class="group-title">Avec le réveil de ton iPhone</div>
        <div class="group">
          <div class="cell no-icon"><span class="label">Seulement quand j'arrête mon réveil</span>
            <${Switch} checked=${!!n.useAlarm} label="Seulement quand j'arrête mon réveil" onChange=${async (v) => { await store.updateSettings({ notifier: { useAlarm: v } }); syncNotifier(store.getState()).catch((e) => store.toast(e.message, { tone: 'bad', icon: 'info' })); }} />
          </div>
        </div>
        <p class="group-foot">${n.useAlarm ? "L'heure fixe ci-dessus n'est plus utilisée : la notification part quand tu arrêtes ton réveil." : 'Active-le pour suivre ton vrai réveil au lieu de l’heure fixe.'}</p>
        <div class="card stack" style="margin-top:10px">
          <b>Ton lien personnel</b>
          <p class="footnote" style="margin:0;word-break:break-all">${wakeLink(n)}</p>
          <button class="btn soft block" onClick=${() => navigator.clipboard.writeText(wakeLink(n)).then(() => store.toast('Lien copié', { icon: 'link' })).catch(() => store.toast('Copie impossible : sélectionne le lien à la main', { tone: 'bad', icon: 'info' }))}><${Icon} name="link" />Copier le lien</button>
          <p class="footnote" style="margin:0;line-height:1.5">Dans l'app <b>Raccourcis</b> › <b>Automatisation</b> › <b>+</b> › <b>Réveil</b> › « Est arrêté » (ou <b>Alarme</b> › « Est arrêtée ») › <b>Exécuter immédiatement</b> › <b>Nouveau raccourci vide</b> › ajoute l'action <b>Obtenir le contenu de l'URL</b> et colle ce lien. Garde-le secret : il permet de t'envoyer la notification.</p>
        </div>`
      : html`<div class="group-title">Sans serveur : l'alarme de ton iPhone</div>
        <div class="card">
          <p style="margin:0 0 10px;line-height:1.45">Le plus simple, sans rien installer : dans l'app <b>Raccourcis</b> › Automatisation › <b>Alarme</b> « est arrêtée » › action <b>Afficher une notification</b> « Ta tenue du jour t'attend ».</p>
          <p class="footnote" style="margin:0">Tu ouvres ensuite Dressing depuis ton écran d'accueil : la tenue est déjà prête.</p>
        </div>`}
  <//>`;
}

/** Un petit écran de l'app, en clair ou en sombre, quel que soit le thème en cours. */
function LookArt({ mode, item }) {
  return html`<span class="look-art" data-look=${mode} aria-hidden="true">
    <i class="look-title"></i>
    <span class="look-chips"><i class="on"></i><i></i><i></i></span>
    <span class="look-studio">${item ? html`<${ItemArt} item=${item} />` : null}</span>
    <i class="look-btn"></i>
    <span class="look-bar"><i></i><b></b><b></b><b></b></span>
  </span>`;
}

export function ThemeSheet({ id, closing }) {
  const st = useStore();
  const cur = themeById(st.settings.theme).id;
  const now = isDark() ? 'sombre' : 'clair';
  const item = useMemo(() => ['knit', 'outer', 'top'].map((c) => st.items.find((i) => i.category === c && (i.shotMini || i.shotCut))).find(Boolean), [st.items]);
  const set = (theme) => store.updateSettings({ theme });
  return html`<${Sheet} id=${id} closing=${closing} title="Thème">
    <div class="looks">
      ${THEMES.filter((t) => t.mode).map(
        (t) => html`<button type="button" class="look" aria-pressed=${now === t.id} onClick=${() => set(t.id)}>
          <${LookArt} mode=${t.mode} item=${item} />
          <span class="look-name">${t.name}</span>
          <span class=${'look-check' + (now === t.id ? ' on' : '')}>${now === t.id ? html`<${Icon} name="check" />` : null}</span>
        </button>`,
      )}
    </div>
    <div class="group" style="margin-top:20px">
      <div class="cell no-icon static"><span class="label">Automatique</span><${Switch} checked=${cur === 'auto'} label="Automatique" onChange=${(on) => set(on ? 'auto' : now)} /></div>
    </div>
    <p class="group-foot">${cur === 'auto' ? 'L\'app suit le mode clair ou sombre de ton iPhone.' : `L'app reste en ${cur}, même si ton iPhone change de mode.`}</p>
  <//>`;
}

export function VoiceSheet({ id, closing }) {
  const st = useStore();
  const v = st.settings.voice;
  const [voices, setVoices] = useState([]);
  const sup = voiceSupport();
  useEffect(() => {
    frenchVoices().then(setVoices);
  }, []);
  return html`<${Sheet} id=${id} closing=${closing} title="Voix">
    <div class="group">
      <div class="cell no-icon"><span class="label">Lire les questions à voix haute</span><${Switch} checked=${v.speak} onChange=${(x) => store.updateSettings({ voice: { speak: x } })} label="Lire les questions" /></div>
      <div class="cell no-icon static"><span class="label">Reconnaissance vocale</span><span class="value">${sup.listen ? 'Disponible' : 'Dictée du clavier'}</span></div>
    </div>
    ${voices.length
      ? html`<div class="group-title">Voix française</div>
        <div class="group">${voices.map((x) => html`<button class="cell no-icon" onClick=${() => { store.updateSettings({ voice: { voiceURI: x.voiceURI } }); speak('Bonjour ! Parlons de ta garde-robe.', { voiceURI: x.voiceURI, rate: v.rate }); }}>
          <span class="label">${x.name}</span>${(v.voiceURI || voices[0]?.voiceURI) === x.voiceURI ? html`<${Icon} name="check" style="width:20px;height:20px;color:var(--accent)" />` : null}
        </button>`)}</div>
        <p class="group-foot">Astuce iPhone : Réglages › Accessibilité › Contenu énoncé › Voix › Français, pour télécharger une voix « améliorée », plus naturelle.</p>`
      : null}
    <div class="group-title">Débit</div>
    <div class="card tight"><input type="range" min="0.7" max="1.3" step="0.05" value=${v.rate} style="width:100%" onChange=${(e) => store.updateSettings({ voice: { rate: Number(e.currentTarget.value) } })} /></div>
  <//>`;
}

export function CutoutSheet({ id, closing }) {
  const st = useStore();
  const [prog, setProg] = useState(null);
  const todo = st.items.filter((i) => i.cutout && !i.studio);
  const shots = st.items.filter((i) => i.shot).length;
  const todo3d = st.items.filter((i) => !i.iso && isoSpecFor(i));
  const [prog3d, setProg3d] = useState(null);
  const run3d = async () => {
    const list = todo3d.slice();
    let done = 0;
    setProg3d({ done, total: list.length });
    for (const it of list) {
      try {
        await makeIso(it);
      } catch (e) {
        console.warn(e);
      }
      setProg3d({ done: ++done, total: list.length });
      await new Promise((r) => setTimeout(r, 20));
    }
    setProg3d(null);
    store.toast(list.length > 1 ? `${list.length} modèles 3D créés` : 'Modèle 3D créé', { icon: 'cube' });
  };
  const runAll = async () => {
    const list = todo.slice();
    let done = 0;
    setProg({ done, total: list.length });
    for (const it of list) {
      try {
        await embellishItem(it);
      } catch (e) {
        console.warn(e);
      }
      setProg({ done: ++done, total: list.length });
      await new Promise((r) => setTimeout(r, 20));
    }
    setProg(null);
    store.toast(list.length > 1 ? `${list.length} photos embellies` : 'Photo embellie', { icon: 'wand' });
  };
  const opts = [
    { value: 'local', label: 'Sur l’appareil', text: 'Gratuit, instantané, hors ligne. Idéal si la pièce est photographiée sur un fond uni (drap, mur, sol).' },
    { value: 'ai', label: 'Modèle IA', text: 'Plus précis sur les fonds chargés. Télécharge une fois un modèle d’environ 40 Mo (Wi-Fi conseillé), puis fonctionne sur le téléphone.' },
    { value: 'none', label: 'Désactivé', text: 'La photo est seulement recadrée et retouchée.' },
  ];
  return html`<${Sheet} id=${id} closing=${closing} title="Photos">
    <div class="group">${opts.map((o) => html`<button class="cell no-icon" onClick=${() => store.updateSettings({ cutout: o.value })}>
      <span class="label"><div style="font-weight:600">${o.label}</div><div class="footnote">${o.text}</div></span>
      ${st.settings.cutout === o.value ? html`<${Icon} name="check" style="width:20px;height:20px;color:var(--accent)" />` : null}
    </button>`)}</div>
    <p class="group-foot">Sur iPhone, le meilleur détourage reste celui de Photos : appui long sur le vêtement › Partager › enregistrer, puis importer l'image ici. Il est conservé tel quel.</p>
    <h3 class="group-title" style="margin-top:22px">Visuel des pièces</h3>
    <div class="card">
      <${Segmented} options=${[{ value: 'shot', label: 'Studio' }, { value: '3d', label: 'Modèle 3D' }, { value: 'photo', label: 'Mes photos' }]} value=${st.settings.visual || 'shot'} onChange=${(v) => store.updateSettings({ visual: v })} />
      <p class="footnote" style="margin:12px 0 0">${shots && shots === st.items.length
        ? 'Toutes tes pièces ont leur photo studio.'
        : shots
        ? `${shots > 1 ? `${shots} pièces ont` : 'Une pièce a'} une photo studio. Les autres gardent leur modèle 3D.`
        : 'Aucune photo studio pour l’instant : tes pièces gardent leur modèle 3D.'}</p>
    </div>
    <h3 class="group-title" style="margin-top:22px">Modèles 3D</h3>
    <div class="card">
      <p style="margin:0 0 12px;line-height:1.45">Chaque vêtement est reconstruit en 3D, déplié, avec ses couleurs et ses détails (col, fermeture, poches). Les chaussures, accessoires et bijoux pour homme ont un vrai modèle 3D.</p>
      <div>
        ${prog3d
          ? html`<div class="row" style="gap:8px"><${Spinner} />Création ${prog3d.done} / ${prog3d.total}…</div>`
          : todo3d.length
            ? html`<button class="btn soft block" onClick=${run3d}><${Icon} name="cube" />${todo3d.length > 1 ? `Créer ${todo3d.length} modèles 3D` : 'Créer le modèle 3D manquant'}</button>`
            : html`<p class="footnote" style="margin:0">Toutes tes pièces compatibles ont leur modèle 3D.</p>`}
      </div>
    </div>
    <h3 class="group-title" style="margin-top:22px">Retouche studio</h3>
    <div class="card">
      <p style="margin:0 0 12px;line-height:1.45">Bords nettoyés, grain lissé, tissu plus net et plus de relief, sans changer la couleur. Appliquée automatiquement aux nouvelles photos.</p>
      ${prog
        ? html`<div class="row" style="gap:8px"><${Spinner} />Retouche ${prog.done} / ${prog.total}…</div>`
        : todo.length
          ? html`<button class="btn primary block" onClick=${runAll}><${Icon} name="wand" />${todo.length > 1 ? `Embellir mes ${todo.length} photos` : 'Embellir ma photo'}</button>`
          : html`<p class="footnote" style="margin:0">Toutes tes photos sont déjà embellies.</p>`}
    </div>
  <//>`;
}

export function DataSheet({ id, closing }) {
  const st = useStore();
  const [est, setEst] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    idb.estimate().then(setEst);
  }, []);
  const doExport = async () => {
    setBusy('export');
    try {
      const data = await store.exportAll();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const name = `dressing-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Sauvegarde Dressing' });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch (e) {
      if (e.name !== 'AbortError') store.toast('Export impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  };
  // seulement les photos studio, en plusieurs petits fichiers si besoin
  const [ready, setReady] = useState(null);
  const sendShots = async (parts) => {
    const files = parts.map((p) => new File([p.blob], p.name, { type: 'application/json' }));
    if (navigator.canShare?.({ files })) await navigator.share({ files });
    else {
      for (const f of files) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 8000);
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  };
  const doExportShots = async () => {
    setBusy('photos');
    let parts = ready;
    try {
      parts ||= await store.exportShots();
      if (!parts.length) {
        store.toast('Aucune photo studio à exporter', { tone: 'bad', icon: 'info' });
        return;
      }
      await sendShots(parts);
      setReady(null);
    } catch (e) {
      // préparation trop longue : l'iPhone veut un nouveau toucher pour ouvrir le partage
      if (e.name === 'NotAllowedError' && parts?.length) setReady(parts);
      else if (e.name === 'AbortError') setReady(null);
      else store.toast('Export impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  };
  const shotCount = st.items.filter((i) => !i.demo && (i.shot || i.shotCut)).length;
  // pack de photos studio : ajoute des images, sans rien remplacer d'autre
  const addShots = async (data) => {
    const plan = packPlan(store.getState().items, data);
    const n = plan.update.length, extra = plan.add.map((m) => m.shot.add.name), solid = onlyModels(data.shots);
    if (onlyFilms(data.shots)) {
      store.toast('Ces films ne servent plus : ton dressing est maintenant en vraie 3D', { icon: 'cube' });
      return;
    }
    if (!n && !extra.length) {
      store.toast(solid ? 'Aucune pièce ne correspond à ce fichier' : 'Aucune pièce ne correspond à ces photos', { tone: 'bad', icon: 'info' });
      return;
    }
    const message = [
      n ? (solid ? `${n > 1 ? `${n} pièces passent` : 'Une pièce passe'} en vraie 3D, à tourner du doigt dans l’onglet Dressing.` : n > 1 ? `${n} pièces reçoivent leur photo.` : 'Une pièce reçoit sa photo.') : '',
      extra.length ? `${extra.length > 1 ? 'Nouvelles pièces' : 'Nouvelle pièce'} : ${extra.join(', ')}.` : '',
      'Le reste de ton dressing ne change pas.',
    ].filter(Boolean).join(' ');
    if (!(await askConfirm({ title: solid ? 'Ajouter le dressing en 3D ?' : 'Ajouter les photos studio ?', message, confirm: 'Ajouter' }))) return;
    setBusy('shots');
    try {
      const res = await store.importShots(data);
      const total = res.updated + res.added.length;
      store.toast(solid ? `${total} pièce${total > 1 ? 's' : ''} en 3D` : `${total} photo${total > 1 ? 's' : ''} ajoutée${total > 1 ? 's' : ''}`, { icon: solid ? 'cube' : 'photo' });
      closeSheet(id);
    } catch (e) {
      store.toast(e.message || 'Ajout impossible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  };
  const doImport = async (file) => {
    if (!file) return;
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch (_) {
      store.toast('Fichier illisible', { tone: 'bad', icon: 'info' });
      return;
    }
    if (isPack(data)) {
      await addShots(data);
      return;
    }
    if (!(await askConfirm({ title: 'Remplacer tes données ?', message: 'La sauvegarde remplacera tout le contenu actuel de l’app.', confirm: 'Importer', destructive: true }))) return;
    setBusy('import');
    try {
      await store.importAll(data);
      store.toast('Sauvegarde restaurée');
      closeSheet(id);
    } catch (e) {
      store.toast(e.message || 'Fichier illisible', { tone: 'bad', icon: 'info' });
    } finally {
      setBusy('');
    }
  };
  const reset = async () => {
    if (await askConfirm({ title: 'Tout effacer ?', message: 'Pièces, photos, journal et réglages seront supprimés de cet appareil.', confirm: 'Tout effacer', destructive: true })) {
      await store.resetAll();
      closeSheet(id);
    }
  };
  const hasDemo = st.items.some((i) => i.demo);
  const preview = !!globalThis.__DRESSING_PREVIEW__;
  return html`<${Sheet} id=${id} closing=${closing} title="Sauvegarde et données">
    ${preview ? html`<div class="hint"><${Icon} name="info" /><span>Dans l'aperçu, rien n'est conservé ni exportable : la sauvegarde fonctionne dans l'app installée sur ton téléphone.</span></div>` : null}
    <div class="group" style=${preview ? 'display:none' : ''}>
      <button class="cell" onClick=${doExport} disabled=${!!busy}><span class="ic" style="background:#0a84ff"><${Icon} name="upload" /></span><span class="label">Exporter une sauvegarde</span>${busy === 'export' ? html`<${Spinner} />` : null}</button>
      ${shotCount ? html`<button class="cell" onClick=${doExportShots} disabled=${!!busy}><span class="ic" style="background:#5856d6"><${Icon} name="photo" /></span><span class="label">${ready ? 'Partager les photos' : 'Exporter mes photos'}</span>${busy === 'photos' ? html`<${Spinner} />` : html`<span class="value">${ready ? `${ready.length} fichier${ready.length > 1 ? 's' : ''}` : shotCount}</span>`}</button>` : null}
      <label class="cell" style="position:relative"><span class="ic" style="background:#34c759"><${Icon} name="download" /></span><span class="label">Restaurer une sauvegarde</span>
        <input type="file" accept="application/json,.json" style="position:absolute;inset:0;opacity:0" onChange=${(e) => { doImport(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
      <label class="cell" style="position:relative"><span class="ic" style="background:#ff2d55"><${Icon} name="photo" /></span><span class="label">Ajouter un pack de photos</span>${busy === 'shots' ? html`<${Spinner} />` : null}
        <input type="file" accept="application/json,.json" aria-label="Ajouter un pack de photos" style="position:absolute;inset:0;opacity:0" onChange=${(e) => { doImport(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
    </div>
    <p class="group-foot" style=${preview ? 'display:none' : ''}>Pense à exporter de temps en temps (vers Fichiers ou iCloud Drive) : tout est stocké uniquement sur ce téléphone.${est?.usage ? ` Espace utilisé : ${(est.usage / 1048576).toFixed(1).replace('.', ',')} Mo.` : ''}</p>
    <div class="group" style="margin-top:18px">
      <button class="cell" onClick=${() => (hasDemo ? store.removeDemo() : store.addDemo())}><span class="ic" style="background:#ff9500"><${Icon} name="hanger" /></span><span class="label">${hasDemo ? "Retirer le dressing d'exemple" : "Ajouter le dressing d'exemple"}</span></button>
      <button class="cell danger" onClick=${reset}><span class="ic" style="background:#ff3b30"><${Icon} name="trash" /></span><span class="label">Tout effacer</span></button>
    </div>
  <//>`;
}
