// Composants d'interface partagés.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { subscribe, getState, getVersion, imageURL, cachedImageURL } from '../core/store.js';
import { typeInfo } from '../core/taxonomy.js';
import { PALETTE } from '../core/colors.js';
import { visualOf } from '../core/shots.js';
import { uid } from '../core/util.js';
import { garmentSVG } from './garments.js';
import { Icon } from './icons.js';
import { isDark } from '../core/themes.js';

export { html, useState, useEffect, useRef, useMemo };

/* ---------------- État ---------------- */

export function useStore() {
  const [, force] = useState(0);
  const seen = useRef(getVersion());
  seen.current = getVersion();
  useEffect(() => {
    const unsub = subscribe(() => force((x) => x + 1));
    // un changement a pu arriver entre le rendu et l'abonnement
    if (getVersion() !== seen.current) force((x) => x + 1);
    return unsub;
  }, []);
  return getState();
}

const ui = { sheets: [], version: 0 };
const uiSubs = new Set();
const emitUI = () => {
  ui.version++;
  uiSubs.forEach((f) => f());
};

export function useUI() {
  const [, force] = useState(0);
  const seen = useRef(ui.version);
  seen.current = ui.version;
  useEffect(() => {
    const f = () => force((x) => x + 1);
    uiSubs.add(f);
    if (ui.version !== seen.current) f();
    return () => uiSubs.delete(f);
  }, []);
  return ui;
}

export function openSheet(type, props = {}) {
  const id = uid();
  ui.sheets = [...ui.sheets, { id, type, props, closing: false }];
  emitUI();
  return id;
}

export function closeSheet(id) {
  const s = id ? ui.sheets.find((x) => x.id === id) : ui.sheets[ui.sheets.length - 1];
  if (!s || s.closing) return;
  s.closing = true;
  ui.sheets = [...ui.sheets];
  emitUI();
  setTimeout(() => {
    ui.sheets = ui.sheets.filter((x) => x !== s);
    emitUI();
    s.props.onClosed?.();
  }, 360);
}

export const topSheet = () => ui.sheets[ui.sheets.length - 1];

/** Petite boîte de confirmation façon iOS. */
export function askConfirm({ title, message = '', confirm = 'Confirmer', cancel = 'Annuler', destructive = false }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    openSheet('confirm', { title, message, confirm, cancel, destructive, onAnswer: finish, onClosed: () => finish(false) });
  });
}

/* ---------------- Feuille ---------------- */

export function Sheet({ id, closing, title, full, left, right, footer, children, onClose, label }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  const drag = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(raf);
  }, []);
  const close = () => (onClose ? onClose() : closeSheet(id));
  const onDown = (e) => {
    if (e.target.closest('button, input, a, textarea, select')) return;
    drag.current = { y: e.clientY, dy: 0, t: Date.now() };
    ref.current?.classList.add('dragging');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {
      /* ignoré */
    }
  };
  const onMove = (e) => {
    if (!drag.current || !ref.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    drag.current.dy = dy;
    ref.current.style.transform = `translate(-50%, ${dy}px)`;
  };
  const onUp = () => {
    if (!drag.current || !ref.current) return;
    const { dy, t } = drag.current;
    drag.current = null;
    ref.current.classList.remove('dragging');
    ref.current.style.transform = '';
    if (dy > 110 || dy / Math.max(1, Date.now() - t) > 0.65) close();
  };
  const visible = shown && !closing;
  return html`
    <div class=${'sheet-backdrop' + (visible ? ' in' : '')} onClick=${close}></div>
    <section ref=${ref} class=${'sheet' + (full ? ' full' : '') + (visible ? ' in' : '')} role="dialog" aria-modal="true" aria-label=${label || title}>
      <header class="sheet-head" onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp}>
        <div class="side">${left}</div>
        <h2>${title}</h2>
        <div class="side end">
          ${right !== undefined
            ? right
            : html`<button class="icon-btn" onClick=${close} aria-label="Fermer"><${Icon} name="xmark" /></button>`}
        </div>
      </header>
      <div class="sheet-body">${children}</div>
      ${footer ? html`<div class="sheet-foot">${footer}</div>` : null}
    </section>
  `;
}

export function ConfirmSheet({ id, closing, title, message, confirm, cancel, destructive, onAnswer }) {
  const answer = (v) => {
    onAnswer?.(v);
    closeSheet(id);
  };
  return html`<${Sheet} id=${id} closing=${closing} title=${title} right=${null}>
    ${message ? html`<p class="center muted" style="margin:0 8px 18px;font-size:15px;line-height:1.45">${message}</p>` : null}
    <div class="stack">
      <button class=${'btn block ' + (destructive ? 'danger' : 'primary')} onClick=${() => answer(true)}>${confirm}</button>
      <button class="btn block" onClick=${() => answer(false)}>${cancel}</button>
    </div>
  <//>`;
}

/* ---------------- Images ---------------- */

export function useImage(id) {
  const [url, setUrl] = useState(() => cachedImageURL(id));
  useEffect(() => {
    let alive = true;
    if (!id) {
      setUrl(null);
      return undefined;
    }
    const c = cachedImageURL(id);
    if (c) setUrl(c);
    else imageURL(id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

/** Visuel affiché pour une pièce : 'shot' | 'iso' | 'own' (mode : 'shot' | '3d' | 'photo' pour forcer). */
export const visual = (item, mode) => visualOf(item, mode || getState().settings.visual);
/** La nuit, une photo studio quitte son fond clair : la pièce détourée se pose sur un fond anthracite. */
const nightCut = (item) => isDark() && !!(item?.shotCut || item?.shotMini);
/** Une image qui remplit toute la vignette (avec son propre fond) : photo studio ou photo non détourée. */
export const isPhoto = (item, mode) => {
  const v = visual(item, mode);
  return (v === 'shot' && !nightCut(item)) || (v === 'own' && !!(item && (item.thumb || item.cutout) && !item.isCutout));
};

/**
 * Visuel d'une pièce : photo studio, modèle 3D, photo détourée, photo, ou illustration teintée.
 * fill : l'image remplit la vignette, la photo studio garde son fond (sinon la pièce est détourée).
 */
export function ItemArt({ item, full = false, mode, fill = false }) {
  const v = visual(item, mode);
  const imgId =
    v === 'shot'
      ? fill && !nightCut(item)
        ? full
          ? item.shot
          : item.shotThumb || item.shot
        : (full ? item.shotCut : item.shotMini || item.shotCut) || item.shot
      : v === 'iso'
        ? full
          ? item.iso
          : item.isoThumb || item.iso
        : full
          ? item?.cutout || item?.thumb
          : item?.thumb || item?.cutout;
  const url = useImage(imgId);
  const shape = typeInfo(item?.type, item?.category).shape;
  const hex = item?.colors?.[0]?.hex;
  const svg = useMemo(() => garmentSVG(shape, hex), [shape, hex]);
  if (item?.pic) return html`<div class="art"><img src=${item.pic} alt="" decoding="async" /></div>`; // photo fournie avec l'app
  if (imgId && url) return html`<div class="art"><img src=${url} alt="" decoding="async" /></div>`;
  return html`<div class="art" dangerouslySetInnerHTML=${{ __html: svg }}></div>`;
}

export function Thumb({ item, onClick }) {
  if (!item) return null;
  const cls = 'thumb' + (isPhoto(item) ? ' photo' : '');
  return onClick
    ? html`<button class=${cls} onClick=${onClick} aria-label=${item.name}><${ItemArt} item=${item} fill /></button>`
    : html`<div class=${cls} title=${item.name}><${ItemArt} item=${item} fill /></div>`;
}

/* ---------------- Contrôles ---------------- */

export function Chips({ options, value, onChange, multi = false, scroll = false, accent = false, small = false }) {
  const isOn = (v) => (multi ? (value || []).includes(v) : value === v);
  const toggle = (v) => {
    if (multi) {
      const cur = value || [];
      onChange(cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
    } else onChange(value === v ? (multi ? null : v) : v);
  };
  return html`<div class=${'chips' + (scroll ? ' scroll' : '')}>
    ${options.map((o) => {
      const opt = typeof o === 'string' ? { value: o, label: o } : o;
      return html`<button
        type="button"
        class=${'chip' + (isOn(opt.value) ? ' on' : '') + (accent ? ' accent' : '') + (small ? ' small' : '')}
        aria-pressed=${isOn(opt.value)}
        onClick=${() => toggle(opt.value)}
      >
        ${opt.icon ? html`<${Icon} name=${opt.icon} />` : null}${opt.dot ? html`<i class="dot" style=${`background:${opt.dot}`}></i>` : null}${opt.label}
        ${opt.count != null ? html`<span class="count">${opt.count}</span>` : null}
      </button>`;
    })}
  </div>`;
}

export function Segmented({ options, value, onChange }) {
  return html`<div class="segmented" role="tablist">
    ${options.map((o) => html`<button type="button" role="tab" aria-selected=${value === o.value} class=${value === o.value ? 'on' : ''} onClick=${() => onChange(o.value)}>${o.label}</button>`)}
  </div>`;
}

export function Switch({ checked, onChange, label }) {
  return html`<label class="switch"><input type="checkbox" checked=${!!checked} aria-label=${label} onChange=${(e) => onChange(e.currentTarget.checked)} /><span></span></label>`;
}

export function Scale({ value, onChange, icon = 'flame', min = 1, max = 5, labels }) {
  const vals = [];
  for (let v = min; v <= max; v++) vals.push(v);
  return html`<div class="stack" style="gap:6px">
    <div class="scale">${vals.map((v) => html`<button type="button" class=${v <= (value || 0) ? 'on' : ''} onClick=${() => onChange(v)} aria-label=${String(v)}><${Icon} name=${icon} /></button>`)}</div>
    ${labels ? html`<div class="scale-labels"><span>${labels[0]}</span><span>${labels[1]}</span></div>` : null}
  </div>`;
}

export function Stars({ value, onChange }) {
  return html`<div class="stars">${[1, 2, 3, 4, 5].map((v) => html`<button type="button" class=${v <= (value || 0) ? 'on' : ''} onClick=${() => onChange(v)} aria-label=${v + ' sur 5'}><${Icon} name=${v <= (value || 0) ? 'starFill' : 'star'} /></button>`)}</div>`;
}

export function Swatches({ value = [], onChange, multi = true, names = null, max = 3 }) {
  const list = names ? PALETTE.filter((p) => names.includes(p.name)) : PALETTE;
  const onNames = (value || []).map((c) => (typeof c === 'string' ? c : c.name));
  const toggle = (p) => {
    if (!multi) return onChange([{ name: p.name, hex: p.hex }]);
    const has = onNames.includes(p.name);
    let next = has ? value.filter((c) => (typeof c === 'string' ? c : c.name) !== p.name) : [...value, { name: p.name, hex: p.hex }];
    if (next.length > max) next = next.slice(next.length - max);
    onChange(next);
  };
  return html`<div class="swatches">
    ${list.map((p) => html`<div class="swatch-cell">
      <button type="button" class=${'swatch' + (onNames.includes(p.name) ? ' on' : '')} style=${`background:${p.hex}`} onClick=${() => toggle(p)} aria-label=${p.name} aria-pressed=${onNames.includes(p.name)}></button>
      <div class="swatch-name">${p.name}</div>
    </div>`)}
  </div>`;
}

export function Field({ label, children, hint, at }) {
  return html`<div class="field" data-at=${at}><span class="label">${label}</span>${children}${hint ? html`<span class="footnote" style="padding-left:4px">${hint}</span>` : null}</div>`;
}

export function Empty({ item, title, text, children }) {
  return html`<div class="empty">
    ${item ? html`<div class="art-circle"><${ItemArt} item=${item} /></div>` : null}
    <h3>${title}</h3>
    ${text ? html`<p>${text}</p>` : null}
    ${children}
  </div>`;
}

export function ScoreRing({ score, max = 10 }) {
  const p = Math.round((score / max) * 100);
  const color = score >= 7 ? 'var(--good)' : score >= 4.5 ? 'var(--warn)' : 'var(--bad)';
  return html`<div class="score-ring" style=${`--p:${p};--ring:${color}`}><b>${String(score).replace('.', ',')}</b></div>`;
}

export function Meter({ value, max = 5 }) {
  const out = [];
  for (let i = 1; i <= max; i++) out.push(html`<i class=${i <= value ? 'on' : ''}></i>`);
  return html`<span class="meter" aria-label=${`${value} sur ${max}`}>${out}</span>`;
}

export function Spinner() {
  return html`<span class="spinner" role="status" aria-label="Chargement"></span>`;
}

export function Toast({ toast }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!toast) return setShown(false);
    const r = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(r);
  }, [toast?.id]);
  if (!toast) return null;
  return html`<div class=${'toast glass' + (shown ? ' in' : '') + (toast.tone === 'bad' ? ' bad' : '')} role="status">
    <${Icon} name=${toast.icon || 'check'} /><span>${toast.text}</span>
  </div>`;
}

export function Cell({ icon, color = '#8e8e93', label, value, onClick, children, chevron = true, danger = false }) {
  const inner = html`${icon ? html`<span class="ic" style=${`background:${color}`}><${Icon} name=${icon} /></span>` : null}
    <span class="label">${label}</span>
    ${value != null ? html`<span class="value">${value}</span>` : null}
    ${children}
    ${onClick && chevron ? html`<${Icon} name="chevronRight" class="chev" />` : null}`;
  const cls = 'cell' + (icon ? '' : ' no-icon') + (danger ? ' danger' : '') + (onClick ? '' : ' static');
  return onClick ? html`<button type="button" class=${cls} onClick=${onClick}>${inner}</button>` : html`<div class=${cls}>${inner}</div>`;
}

/** Bouton de dictée : utilise la reconnaissance vocale si elle existe, sinon invite à la dictée du clavier. */
export function useFocusOnOpen(ref, delay = 450) {
  useEffect(() => {
    const t = setTimeout(() => ref.current?.focus(), delay);
    return () => clearTimeout(t);
  }, []);
}
