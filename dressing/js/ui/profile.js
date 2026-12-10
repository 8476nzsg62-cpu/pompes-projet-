// Onglet « Profil » : portrait de style, statistiques, journal, préférences et réglages.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, Segmented, Swatches, Field, Switch, Thumb, Cell, Spinner, askConfirm } from './kit.js';
import { Icon } from './icons.js';
import { computeProfile } from '../core/profile.js';
import { stylePortraitAI, testKey, MODELS } from '../core/ai.js';
import { STYLES, OCCASIONS, OCC } from '../core/taxonomy.js';
import { frenchVoices, speak, voiceSupport } from '../core/voice.js';
import { formatShortDate, parseDayKey, isStandalone, isIOS } from '../core/util.js';
import { enablePush, sendTest, notifierStatus, requestPermission, syncNotifier, wakeLink, NOTIFIER_DEPLOY_URL } from '../core/notify.js';
import * as idb from '../core/idb.js';
import * as store from '../core/store.js';
import { embellishItem, makeIso } from './wardrobe.js';
import { isoSpecFor } from '../core/iso.js';

export function Profile() {
  const st = useStore();
  const prof = useMemo(() => computeProfile(st.items, st.outfits, st.memory, st.profile), [st.items, st.outfits, st.memory, st.profile]);
  const itemsById = useMemo(() => Object.fromEntries(st.items.map((i) => [i.id, i])), [st.items]);
  const [busy, setBusy] = useState(false);
  const p = st.profile;
  const portrait = p.portrait;
  const worn = st.outfits.filter((o) => o.status === 'worn').slice(0, 12);
  const initial = (p.name || '?').trim().charAt(0).toUpperCase();

  async function refreshPortrait() {
    if (!store.aiReady()) return openSheet('aiSettings');
    setBusy(true);
    try {
      const r = await stylePortraitAI({ local: prof });
      await store.updateProfile({ portrait: r });
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info', duration: 4200 });
    } finally {
      setBusy(false);
    }
  }

  return html`<main class="view">
    <div class="profile-head">
      <div class="avatar">${initial}</div>
      <h1>${p.name || 'Mon profil'}</h1>
      <div class="archetype">${portrait?.archetype || prof.title}</div>
      <div class="footnote">${[prof.paletteLabel, prof.formalityLabel].filter(Boolean).join(' · ')}</div>
    </div>

    <div class="card confidence" style="margin-top:18px">
      <div class="row between"><b>Je te connais à ${Math.round(prof.confidence * 100)} %</b><${Icon} name="sparkles" style="width:20px;height:20px;color:var(--accent)" /></div>
      <div class="bar"><i style=${`width:${Math.max(4, prof.confidence * 100)}%;background:var(--accent)`}></i></div>
      <p class="footnote" style="margin:0">Chaque tenue portée, chaque « j'aime », chaque pièce changée ou racontée à la voix affine mes propositions.</p>
    </div>

    <section class="section">
      <h2 class="section-title">Portrait de style ${portrait ? html`<button class="link btn ghost small" onClick=${refreshPortrait} disabled=${busy}>Actualiser</button>` : null}</h2>
      ${busy ? html`<div class="thinking"><span class="orb-mini"></span>Claude rédige ton portrait…</div>` : null}
      ${portrait
        ? html`<div class="card">
            <span class="ai-badge"><${Icon} name="sparkles" />Claude</span>
            <h3 style="font-size:22px;letter-spacing:-0.02em;margin:10px 0 6px">${portrait.headline}</h3>
            <p style="margin:0;line-height:1.5">${portrait.portrait}</p>
            <div class="chips" style="margin-top:12px">${(portrait.keywords || []).map((k) => html`<span class="tag accent">${k}</span>`)}</div>
            ${portrait.signature?.length ? html`<div class="group-title" style="margin:16px 0 8px">Tes pièces signature</div><div class="thumbs">${portrait.signature.map((id) => itemsById[id]).filter(Boolean).map((it) => html`<${Thumb} item=${it} onClick=${() => openSheet('item', { itemId: it.id })} />`)}</div>` : null}
            ${portrait.dos?.length ? html`<div class="group-title" style="margin:16px 0 6px">Pour aller plus loin</div><ul class="reasons" style="margin:0">${portrait.dos.map((d) => html`<li><${Icon} name="check" style="color:var(--good)" />${d}</li>`)}</ul>` : null}
            ${portrait.donts?.length ? html`<div class="group-title" style="margin:14px 0 6px">À éviter</div><ul class="reasons" style="margin:0">${portrait.donts.map((d) => html`<li><${Icon} name="xmark" style="color:var(--bad)" />${d}</li>`)}</ul>` : null}
            ${portrait.nextStep ? html`<div class="tip info" style="margin-top:14px"><${Icon} name="sparkles" />${portrait.nextStep}</div>` : null}
          </div>`
        : !busy
          ? html`<div class="card stack"><p class="muted" style="margin:0">${prof.stats.pieces ? 'Claude peut rédiger ton portrait de style à partir de ton dressing et de ce que tu portes vraiment.' : 'Ajoute des pièces pour révéler ton style.'}</p>
              <button class="btn primary" onClick=${refreshPortrait} disabled=${!prof.stats.pieces}><${Icon} name="sparkles" />${store.aiReady() ? 'Révéler mon style' : 'Activer Claude'}</button></div>`
          : null}
    </section>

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

    ${worn.length
      ? html`<section class="section">
          <h2 class="section-title">Journal</h2>
          <div class="card tight">
            ${worn.map((o) => html`<button class="journal-row" style="width:100%;text-align:left" onClick=${() => openSheet('outfit', { outfitId: o.id })}>
              <span class="when">${formatShortDate(parseDayKey(o.date))}</span>
              <span class="mini-pieces">${(o.ids || []).slice(0, 5).map((id) => itemsById[id]).filter(Boolean).map((it) => html`<${Thumb} item=${it} />`)}</span>
              <${Icon} name="chevronRight" class="chev" style="width:14px;height:14px;color:var(--ink-3)" />
            </button>`)}
          </div>
        </section>`
      : null}

    <div class="group-title">Mes préférences</div>
    <div class="group">
      <${Cell} icon="person" color="#5e5ce6" label="Profil et goûts" value=${p.likedStyles?.slice(0, 2).join(', ')} onClick=${() => openSheet('prefs')} />
      <${Cell} icon="location" color="#0a84ff" label="Ville" value=${st.settings.location?.name || 'Non définie'} onClick=${() => openSheet('location')} />
    </div>

    <div class="group-title">Réglages</div>
    <div class="group">
      <${Cell} icon="bell" color="#ff3b30" label="Réveil et notifications" value=${st.settings.notifier.enabled ? st.settings.wakeTime : 'Désactivées'} onClick=${() => openSheet('notif')} />
      <${Cell} icon="sparkles" color="#7b61ff" label="Claude (intelligence artificielle)" value=${store.aiReady() ? 'Activé' : 'Désactivé'} onClick=${() => openSheet('aiSettings')} />
      <${Cell} icon="speaker" color="#34c759" label="Voix" value=${st.settings.voice.speak ? 'Questions lues' : 'Muette'} onClick=${() => openSheet('voice')} />
      <${Cell} icon="wand" color="#ff9500" label="Photos : détourage et retouche" value=${{ local: 'Sur l’appareil', ai: 'Modèle IA', none: 'Désactivé' }[st.settings.cutout]} onClick=${() => openSheet('cutout')} />
      <${Cell} icon="download" color="#8e8e93" label="Sauvegarde et données" onClick=${() => openSheet('data')} />
    </div>
    <p class="group-foot">Tes vêtements, photos et réglages restent sur cet appareil. Seules les demandes à Claude (si tu l'actives) quittent ton téléphone.</p>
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

export function AISettingsSheet({ id, closing }) {
  const st = useStore();
  const a = st.settings.ai;
  const [key, setKey] = useState(a.apiKey);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const saveKey = async () => {
    const k = key.trim();
    await store.updateSettings({ ai: { apiKey: k, enabled: !!k || a.enabled } });
    if (!k) return;
    setTesting(true);
    try {
      await testKey();
      store.toast('Claude est connecté', { icon: 'sparkles' });
    } catch (e) {
      store.toast(e.message, { tone: 'bad', icon: 'info', duration: 5000 });
    } finally {
      setTesting(false);
    }
  };
  return html`<${Sheet} id=${id} closing=${closing} title="Claude" full>
    <div class="card" style="text-align:center">
      <span class="ai-badge" style="height:30px"><${Icon} name="sparkles" />Intelligence artificielle</span>
      <p style="margin:12px 0 0;line-height:1.5">Avec Claude, chaque photo est reconnue automatiquement, tes réponses vocales sont comprises, et tu reçois des tenues, un portrait de style et des conseils d'achat personnalisés.</p>
      <p class="footnote" style="margin:8px 0 0">Sans Claude, l'app reste complète grâce à son moteur local, gratuit et hors ligne.</p>
    </div>
    <div class="group" style="margin-top:16px">
      <div class="cell no-icon"><span class="label">Activer Claude</span><${Switch} checked=${a.enabled} onChange=${(v) => store.updateSettings({ ai: { enabled: v } })} label="Activer Claude" /></div>
      <div class="cell no-icon"><span class="label">Proposer la tenue chaque matin</span><${Switch} checked=${a.autoDaily} onChange=${(v) => store.updateSettings({ ai: { autoDaily: v } })} label="Tenue quotidienne par Claude" /></div>
    </div>
    <div class="group-title">Clé API</div>
    <div class="input-wrap">
      <${Icon} name="key" />
      <input class="input" type=${show ? 'text' : 'password'} autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…" value=${key} onInput=${(e) => setKey(e.currentTarget.value)} />
    </div>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn small" onClick=${() => setShow(!show)}><${Icon} name="eye" />${show ? 'Masquer' : 'Afficher'}</button>
      <button class="btn small primary" onClick=${saveKey} disabled=${testing}>${testing ? html`<${Spinner} />` : null}Enregistrer et tester</button>
    </div>
    <p class="group-foot" style="margin-left:4px">Crée une clé sur <a href="https://platform.claude.com/" target="_blank" rel="noopener">platform.claude.com</a> (Settings › API keys). Elle reste sur ce téléphone. Conseil : fixe une limite de dépense mensuelle dans la console.</p>
    <div class="group-title">Modèle</div>
    <div class="group">
      ${MODELS.map((m) => html`<button class="cell no-icon" onClick=${() => store.updateSettings({ ai: { model: m.id } })}>
        <span class="label"><div style="font-weight:600">${m.label}</div><div class="footnote">${m.note} · ${m.cost}</div></span>
        ${a.model === m.id ? html`<${Icon} name="check" style="width:20px;height:20px;color:var(--accent)" />` : null}
      </button>`)}
    </div>
    <p class="group-foot" style="margin-left:4px">Ordre de grandeur pour une tenue par jour et quelques ajouts : environ 1 à 3 € par mois avec Opus, beaucoup moins avec Haiku. Les montants exacts dépendent de la taille de ton dressing.</p>
  <//>`;
}

export function NotifSheet({ id, closing }) {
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
      ${status ? html`<p class="footnote center">Service joint · prochain envoi à ${status.wakeTime || st.settings.wakeTime}</p>` : null}
    </div>

    ${n.enabled && n.ownerKey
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
    <h3 class="group-title" style="margin-top:22px">Modèles 3D</h3>
    <div class="card">
      <p style="margin:0 0 12px;line-height:1.45">Chaque vêtement est reconstruit en 3D, déplié, avec ses couleurs et ses détails (col, fermeture, poches). Les chaussures et accessoires gardent leur photo.</p>
      <${Segmented} options=${[{ value: '3d', label: 'Modèle 3D' }, { value: 'photo', label: 'Photo' }]} value=${st.settings.visual || '3d'} onChange=${(v) => store.updateSettings({ visual: v })} />
      <div style="margin-top:12px">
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
  const doImport = async (file) => {
    if (!file) return;
    if (!(await askConfirm({ title: 'Remplacer tes données ?', message: 'La sauvegarde remplacera tout le contenu actuel de l’app.', confirm: 'Importer', destructive: true }))) return;
    setBusy('import');
    try {
      await store.importAll(JSON.parse(await file.text()));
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
      <label class="cell" style="position:relative"><span class="ic" style="background:#34c759"><${Icon} name="download" /></span><span class="label">Restaurer une sauvegarde</span>
        <input type="file" accept="application/json,.json" style="position:absolute;inset:0;opacity:0" onChange=${(e) => { doImport(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
    </div>
    <p class="group-foot" style=${preview ? 'display:none' : ''}>Pense à exporter de temps en temps (vers Fichiers ou iCloud Drive) : tout est stocké uniquement sur ce téléphone.${est?.usage ? ` Espace utilisé : ${(est.usage / 1048576).toFixed(1).replace('.', ',')} Mo.` : ''}</p>
    <div class="group" style="margin-top:18px">
      <button class="cell" onClick=${() => (hasDemo ? store.removeDemo() : store.addDemo())}><span class="ic" style="background:#ff9500"><${Icon} name="hanger" /></span><span class="label">${hasDemo ? "Retirer le dressing d'exemple" : "Ajouter le dressing d'exemple"}</span></button>
      <button class="cell danger" onClick=${reset}><span class="ic" style="background:#ff3b30"><${Icon} name="trash" /></span><span class="label">Tout effacer</span></button>
    </div>
  <//>`;
}
