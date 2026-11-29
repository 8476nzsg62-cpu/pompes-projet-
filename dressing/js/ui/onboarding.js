// Premier lancement : quelques bulles pour faire connaissance.
import { html, useState, useMemo, Chips, Segmented, Spinner, openSheet } from './kit.js';
import { Icon } from './icons.js';
import { garmentSVG } from './garments.js';
import { STYLES, OCCASIONS } from '../core/taxonomy.js';
import { searchCity, geolocate } from '../core/weather.js';
import { debounce } from '../core/util.js';
import * as store from '../core/store.js';

const BUBBLES = [
  ['coat', '#bf9563', 8, 8, 120, 0],
  ['sweater', '#1e2a45', 58, 2, 104, 0.6],
  ['shirt', '#a9c5e6', 34, 34, 132, 1.2],
  ['jeans', '#3c5a80', 70, 44, 96, 0.3],
  ['sneaker', '#f7f7f5', 4, 56, 100, 0.9],
  ['scarf', '#8e8e93', 46, 70, 78, 1.5],
];

function Art() {
  const svgs = useMemo(() => BUBBLES.map(([s, c]) => garmentSVG(s, c)), []);
  return html`<div class="bubbles-art" aria-hidden="true">
    ${BUBBLES.map(([, , x, y, size, d], i) => html`<div class="b" style=${`left:${x}%;top:${y}%;width:${size}px;height:${size}px;--d:${d}s`}><div class="art" dangerouslySetInnerHTML=${{ __html: svgs[i] }}></div></div>`)}
  </div>`;
}

export function Onboarding() {
  const st = store.getState();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(st.profile.name || '');
  const [styles, setStyles] = useState(st.profile.likedStyles || []);
  const [occasions, setOccasions] = useState(st.profile.occasions || ['casual', 'work']);
  const [dept, setDept] = useState(st.profile.department || '');
  const [loc, setLoc] = useState(st.settings.location);
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const total = 6;
  const search = useMemo(() => debounce(async (v) => {
    if (v.trim().length < 2) return setRes([]);
    try { setRes(await searchCity(v.trim())); setErr(''); } catch (e) { setErr('Recherche indisponible hors connexion.'); }
  }, 350), []);

  const finish = async (then) => {
    await store.updateProfile({ name: name.trim(), likedStyles: styles, occasions, department: dept, onboarded: true });
    if (loc) await store.updateSettings({ location: loc });
    if (then === 'demo') await store.addDemo();
    if (then === 'add') setTimeout(() => openSheet('add'), 400);
  };
  const next = () => setStep(step + 1);
  const here = async () => {
    setBusy(true);
    try {
      const p = await geolocate();
      setLoc({ name: 'Ma position', region: '', lat: p.lat, lon: p.lon, auto: true });
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const progress = html`<div class="onb-progress">${Array.from({ length: total }, (_, i) => html`<i class=${i <= step ? 'on' : ''}></i>`)}</div>`;
  const top = html`<div class="onb-top">${step > 0 ? html`<button class="icon-btn" onClick=${() => setStep(step - 1)} aria-label="Retour"><${Icon} name="chevronLeft" /></button>` : html`<span></span>`}${step > 0 ? progress : html`<span></span>`}<span style="width:38px"></span></div>`;

  let body, foot;
  if (step === 0) {
    body = html`<${Art} /><h1>Ton dressing, chaque matin.</h1><p>Ajoute tes vêtements en photo. Chaque jour, je te propose la bonne tenue selon la météo, ta journée et tes goûts — et j'apprends de chacun de tes choix.</p>`;
    foot = html`<button class="btn primary block" onClick=${next}>Commencer</button><p class="footnote center" style="margin:4px 0 0">Gratuit, sans compte. Tout reste sur ton téléphone.</p>`;
  } else if (step === 1) {
    body = html`<h1>Comment tu t'appelles ?</h1><p>Pour te dire bonjour le matin.</p>
      <input class="input" style="font-size:22px;padding:16px 18px" placeholder="Ton prénom" value=${name} onInput=${(e) => setName(e.currentTarget.value)} autocomplete="given-name" />`;
    foot = html`<button class="btn primary block" onClick=${next}>${name.trim() ? 'Continuer' : 'Passer'}</button>`;
  } else if (step === 2) {
    body = html`<h1>Ton style, en quelques bulles</h1><p>Choisis-en un à trois. Tu pourras affiner plus tard : j'apprendrai surtout de ce que tu portes vraiment.</p>
      <${Chips} multi options=${STYLES} value=${styles} onChange=${(v) => setStyles(v.slice(-3))} />`;
    foot = html`<button class="btn primary block" onClick=${next}>Continuer</button>`;
  } else if (step === 3) {
    body = html`<h1>Tes journées types</h1><p>Pour proposer des tenues au bon niveau d'élégance, même sans que tu me dises rien.</p>
      <${Chips} multi options=${OCCASIONS.map((o) => ({ value: o.id, label: o.label, icon: o.icon }))} value=${occasions} onChange=${setOccasions} />`;
    foot = html`<button class="btn primary block" onClick=${next}>Continuer</button>`;
  } else if (step === 4) {
    body = html`<h1>Où es-tu ?</h1><p>La météo du jour guide chaque tenue : pluie, froid, chaleur…</p>
      <button class="btn soft block" onClick=${here} disabled=${busy}>${busy ? html`<${Spinner} />` : html`<${Icon} name="location" />`}Utiliser ma position</button>
      <div class="input-wrap"><${Icon} name="search" /><input class="input" placeholder="Ou cherche ta ville" value=${q} onInput=${(e) => { setQ(e.currentTarget.value); search(e.currentTarget.value); }} /></div>
      ${err ? html`<p class="footnote" style="color:var(--bad)">${err}</p>` : null}
      ${loc ? html`<div class="tag good" style="justify-self:start"><${Icon} name="check" />${loc.name}${loc.region ? ' · ' + loc.region : ''}</div>` : null}
      ${res.length ? html`<div class="group">${res.map((r) => html`<button class="cell no-icon" onClick=${() => { setLoc(r); setRes([]); setQ(''); }}><span class="label">${r.name}</span><span class="value">${r.region}</span></button>`)}</div>` : null}`;
    foot = html`<button class="btn primary block" onClick=${next}>${loc ? 'Continuer' : 'Plus tard'}</button>`;
  } else if (step === 5) {
    body = html`<h1>Pour les idées shopping</h1><p>Dans quel rayon dois-je chercher quand je te suggère une pièce ?</p>
      <${Segmented} options=${[{ value: 'homme', label: 'Homme' }, { value: 'femme', label: 'Femme' }, { value: '', label: 'Les deux' }]} value=${dept} onChange=${setDept} />`;
    foot = html`<button class="btn primary block" onClick=${next}>Continuer</button>`;
  } else {
    body = html`<${Art} /><h1>${name.trim() ? `C'est parti, ${name.trim()} !` : "C'est parti !"}</h1><p>Commence par photographier quelques pièces (un haut, un bas, des chaussures suffisent), ou découvre l'app avec un dressing d'exemple.</p>`;
    foot = html`<button class="btn primary block" onClick=${() => finish('add')}><${Icon} name="camera" />Ajouter ma première pièce</button>
      <button class="btn block" onClick=${() => finish('demo')}><${Icon} name="hanger" />Essayer avec un dressing d'exemple</button>
      <button class="btn ghost block" onClick=${() => finish()}>Plus tard</button>`;
  }
  return html`<div class="onb">${top}<div class="onb-body" key=${step}>${body}</div><div class="onb-foot">${foot}</div></div>`;
}
