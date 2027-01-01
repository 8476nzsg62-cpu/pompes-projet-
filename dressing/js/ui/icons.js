// Icônes au trait, dans l'esprit des SF Symbols.
import { html } from '../vendor/preact-htm.js';

const P = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.1M12 19.3v2.1M4.7 4.7l1.5 1.5M17.8 17.8l1.5 1.5M2.6 12h2.1M19.3 12h2.1M4.7 19.3l1.5-1.5M17.8 6.2l1.5-1.5"/>',
  moon: '<path d="M19.6 14.6A8 8 0 0 1 9.4 4.4a8 8 0 1 0 10.2 10.2z"/>',
  cloud: '<path d="M7 18.5h10.4a4 4 0 0 0 .6-7.96 5.5 5.5 0 0 0-10.4-1A4.5 4.5 0 0 0 7 18.5z"/>',
  thermo: '<path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 9v7.2"/>',
  umbrella: '<path d="M12 3.2a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9z"/><path d="M12 12.2v6.3a2 2 0 0 1-4 0"/>',
  wind: '<path d="M3 8.5h11a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7"/>',
  drop: '<path d="M12 3.2s6 6.3 6 10.8a6 6 0 0 1-12 0c0-4.5 6-10.8 6-10.8z"/>',
  grid: '<rect x="4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.8"/>',
  hanger: '<path d="M12 7.6a2.2 2.2 0 1 1 2.2-2.2c0 1.3-2.2 2-2.2 3.2v.6"/><path d="M12 9.2 3.2 15.6c-.9.6-.5 1.9.6 1.9h16.4c1.1 0 1.5-1.3.6-1.9z"/>',
  tshirt: '<path d="M9 3.6c.6 1.4 1.7 2.1 3 2.1s2.4-.7 3-2.1l5 2.2-1.7 4.3-2.3-.9V20a.5.5 0 0 1-.5.5h-7a.5.5 0 0 1-.5-.5V9.2l-2.3.9L4 5.8z"/>',
  bag: '<path d="M5.2 8h13.6l-1 12.5H6.2z"/><path d="M9 10V6.6a3 3 0 0 1 6 0V10"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.6 20.5a7.4 7.4 0 0 1 14.8 0"/>',
  openFront: '<path d="M9.2 4 4.6 6.2 3.6 19.4h4.9L10 9.4zM14.8 4l4.6 2.2 1 13.2h-4.9L14 9.4z"/>',
  collarOut: '<path d="M8.6 4.2 12 9.6l3.4-5.4M8.6 4.2 4.4 8.4l3.4 6.2L12 9.6l4.2 5 3.4-6.2-4.2-4.2"/><path d="M12 12.4v8"/>',
  collarIn: '<path d="M8.4 4.2 12 8.8l3.6-4.6"/><path d="M6 6.4c.6 4.2 3 6.6 6 6.6s5.4-2.4 6-6.6"/><path d="M6 6.4 3.8 8v12.2h16.4V8L18 6.4"/>',
  closeFront: '<path d="M9 4 5 6l-.4 13.4h14.8L19 6l-4-2-3 3.2z"/><path d="M12 7.2v12.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/>',
  photo: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 8.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.6 11a6.4 6.4 0 0 0 12.8 0M12 17.4V21"/>',
  speaker: '<path d="M4 9.5h3.4L12 5.6v12.8l-4.6-3.9H4z"/><path d="M15.6 9.1a4 4 0 0 1 0 5.8M18 6.6a7.5 7.5 0 0 1 0 10.8"/>',
  stop: '<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="2"/>',
  check: '<path d="m5 12.6 4.4 4.4L19 7.6"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8 5.3-5.5"/>',
  xmark: '<path d="M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  shuffle: '<path d="M3.5 7h3.6c4.2 0 5.1 10 9.4 10H20.5M18 14.5l2.5 2.5-2.5 2.5M3.5 17h3.6c1.5 0 2.5-1.3 3.4-2.9M13.3 9.8C14.1 8.3 15.1 7 16.6 7h3.9M18 4.5 20.5 7 18 9.5"/>',
  rotate: '<path d="M14.6 3.6 17.4 6l-2.8 2.4"/><path d="M17 6H10a5.5 5.5 0 0 0-5.5 5.5"/><rect x="6.5" y="11" width="11" height="9.5" rx="2"/>',
  refresh: '<path d="M19.5 11a7.6 7.6 0 0 0-13.6-4.4L4.5 8.4"/><path d="M4.5 4.4v4h4"/><path d="M4.5 13a7.6 7.6 0 0 0 13.6 4.4l1.4-1.8"/><path d="M19.5 19.6v-4h-4"/>',
  sparkles: '<path d="m10 3.6 1.6 4.4 4.4 1.6-4.4 1.6L10 15.6l-1.6-4.4L4 9.6 8.4 8z"/><path d="m18 14 .8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8z"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  search: '<circle cx="10.6" cy="10.6" r="6.4"/><path d="m15.5 15.5 5 5"/>',
  tag: '<path d="M3.5 12.2V4.6a1 1 0 0 1 1-1h7.6l8.4 8.4a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0z"/><circle cx="8" cy="8.1" r="1.6"/>',
  trash: '<path d="M4.5 6.6h15M9.5 6.6V4.6h5v2M6.6 6.6l1 13.4h8.8l1-13.4M10 10.6v5.8M14 10.6v5.8"/>',
  pencil: '<path d="M4 20l1-4.5L16.5 4a1.8 1.8 0 0 1 2.5 0l1 1a1.8 1.8 0 0 1 0 2.5L8.5 19z"/><path d="m14.5 6 3.5 3.5"/>',
  wand: '<path d="m4 20 11-11M13.6 7.6l2.8 2.8"/><path d="M18 3v3M16.5 4.5h3M20.2 9.2v2M19.2 10.2h2M10 3v2M9 4h2"/>',
  cube: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  star: '<path d="m12 3.6 2.6 5.2 5.8.9-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.4 2"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1.2-1.7-1.2-2.9 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.6" cy="11" r="1.1"/><circle cx="10" cy="7.1" r="1.1"/><circle cx="14.5" cy="7.1" r="1.1"/><circle cx="17.2" cy="10.5" r="1.1"/>',
  briefcase: '<rect x="3" y="7" width="18" height="12.6" rx="2"/><path d="M9 7V5.6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7M3 12.6h18"/>',
  book: '<path d="M12 6.6C10.2 5.2 7.6 4.7 4 5v13.4c3.6-.3 6.2.2 8 1.6 1.8-1.4 4.4-1.9 8-1.6V5c-3.6-.3-6.2.2-8 1.6z"/><path d="M12 6.6V20"/>',
  leaf: '<path d="M5 19.5C5 11.5 10 5 20 5c0 10-6 15-14 15"/><path d="M5 19.5c3-4 6-6.6 10-8.6"/>',
  run: '<circle cx="15" cy="4.6" r="1.8"/><path d="m8 21 3-6 3 2.5V21M6 12.6 9 9l4 .6 2.5 3.4 3 1"/><path d="m13 9.6-2 5.4"/>',
  house: '<path d="M4 10.6 12 4l8 6.6V20a.5.5 0 0 1-.5.5H15v-6H9v6H4.5A.5.5 0 0 1 4 20z"/>',
  plane: '<path d="M21 15.5v-1.8l-7.5-4.6V4.2a1.5 1.5 0 0 0-3 0v4.9L3 13.7v1.8l7.5-2.2v4.9l-2 1.5v1.3l3.5-.9 3.5.9v-1.3l-2-1.5v-4.9z"/>',
  location: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  sliders: '<path d="M4 7h9.5M17.5 7H20M4 17h3.5M11.5 17H20"/><circle cx="15.5" cy="7" r="2"/><circle cx="9.5" cy="17" r="2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.4-8.4M16 7l2.5 2.5M13.8 9.2l2 2"/>',
  download: '<path d="M12 4v11M7.5 10.6 12 15l4.5-4.4M5 19.6h14"/>',
  upload: '<path d="M12 15V4M7.5 8.4 12 4l4.5 4.4M5 19.6h14"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.6"/><path d="M3.5 9.6h17M8 3v4M16 3v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.4M12 7.6v.3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7L12 6.3"/><path d="M14 10a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
  washer: '<rect x="4" y="3" width="16" height="18" rx="2.6"/><circle cx="12" cy="13" r="4.4"/><path d="M7.6 6.6h.01M10.6 6.6h3"/>',
  flame: '<path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3.7-2.8-5.6-3.8-9.5-2.4 1.8-3.4 4.1-3.4 6-1-.8-1.7-1.9-1.9-3.3C7.6 9.6 5.5 11.8 5.5 14.5A6.5 6.5 0 0 0 12 21z"/>',
  layers: '<path d="m12 4 8.6 4.6L12 13.2 3.4 8.6z"/><path d="m3.4 12.6 8.6 4.6 8.6-4.6"/><path d="m3.4 16.4 8.6 4.6 8.6-4.6"/>',
  ellipsis: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  arrowUpRight: '<path d="M7 17 17 7M8.6 7H17v8.4"/>',
  share: '<path d="M12 3.6v11M8 7.6l4-4 4 4"/><path d="M7 11H5.6a1 1 0 0 0-1 1v7.4a1 1 0 0 0 1 1h12.8a1 1 0 0 0 1-1V12a1 1 0 0 0-1-1H17"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  eye: '<path d="M2.6 12S6 5.6 12 5.6 21.4 12 21.4 12 18 18.4 12 18.4 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="3"/>',
  euro: '<path d="M17.8 6.3a7.2 7.2 0 1 0 0 11.4"/><path d="M3.8 10.4h9.4M3.8 13.6h8.4"/>',
  ruler: '<path d="M3.5 16.5 16.5 3.5l4 4-13 13z"/><path d="m7 13 2 2M10 10l1.5 1.5M13 7l2 2"/>',
  bolt: '<path d="M13 2.6 5.5 13.5H12L11 21.4l7.5-10.9H12z"/>',
  wave: '<path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 10.5v3M21 12h.01"/>',
};

// Fills d'icônes pleines (cœur rempli, étoile remplie…)
const FILLED = new Set(['heartFill', 'starFill', 'micFill']);
const ALIAS = { heartFill: 'heart', starFill: 'star', micFill: 'mic' };

export function Icon({ name, size, class: cls = '', style }) {
  const key = ALIAS[name] || name;
  const body = P[key] || P.info;
  const filled = FILLED.has(name);
  return html`<svg
    class=${'icon ' + cls}
    viewBox="0 0 24 24"
    width=${size}
    height=${size}
    style=${style}
    fill=${filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width=${filled ? 1.2 : 1.85}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    dangerouslySetInnerHTML=${{ __html: body }}
  ></svg>`;
}

/* Icônes météo en couleur, comme l'app Météo. */
const SUN = '<circle cx="12" cy="12" r="4.4" fill="#FFCC00"/><path d="M12 2.4v2.2M12 19.4v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.4 12h2.2M19.4 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" stroke="#FFCC00" stroke-width="1.9" stroke-linecap="round"/>';
const cloudAt = (dy = 0, fill = 'var(--cloud-fill, #dfe6ee)') => `<path transform="translate(0 ${dy})" d="M7 18.5h10.4a4 4 0 0 0 .6-7.96 5.5 5.5 0 0 0-10.4-1A4.5 4.5 0 0 0 7 18.5z" fill="${fill}" stroke="var(--cloud-line, #aebbcb)" stroke-width="1.1"/>`;
const SMALL_SUN = '<g transform="translate(-3.2 -3.4) scale(.78)"><circle cx="12" cy="12" r="4.4" fill="#FFCC00"/><path d="M12 3v2M12 19v2M5 5l1.4 1.4M17.6 17.6 19 19M3 12h2M19 12h2M5 19l1.4-1.4M17.6 6.4 19 5" stroke="#FFCC00" stroke-width="2" stroke-linecap="round"/></g>';
const MOON = '<path d="M19.6 14.6A8 8 0 0 1 9.4 4.4a8 8 0 1 0 10.2 10.2z" fill="#FFD60A"/>';
const SMALL_MOON = '<g transform="translate(-2.6 -3) scale(.72)"><path d="M19.6 14.6A8 8 0 0 1 9.4 4.4a8 8 0 1 0 10.2 10.2z" fill="#FFD60A"/></g>';
const DROPS = '<path d="M8.6 19.6 7.6 22M12.6 19.6l-1 2.4M16.6 19.6l-1 2.4" stroke="#3E9BFF" stroke-width="1.9" stroke-linecap="round"/>';
const DRIZZLE = '<path d="M9 20.2v1.2M13 20.2v1.2M17 20.2v1.2" stroke="#3E9BFF" stroke-width="1.9" stroke-linecap="round"/>';
const FLAKES = '<g fill="#8FC9FF"><circle cx="8.4" cy="20.6" r="1.2"/><circle cx="12.4" cy="21.6" r="1.2"/><circle cx="16.4" cy="20.6" r="1.2"/></g>';
const BOLT = '<path d="M12.8 15.6 10 20h2.6l-1 3.4 3.6-5h-2.6l1.2-2.8z" fill="#FFCC00"/>';
const FOG = '<path d="M4 18.4h16M6 21.4h12" stroke="var(--cloud-line, #aebbcb)" stroke-width="1.9" stroke-linecap="round"/>';

const WX = {
  clear: SUN,
  moonstars: MOON + '<path d="M17.6 3.6v2.6M16.3 4.9h2.6" stroke="#FFD60A" stroke-width="1.5" stroke-linecap="round"/>',
  partly: SMALL_SUN + cloudAt(1.5),
  partlyNight: SMALL_MOON + cloudAt(1.5),
  cloudy: cloudAt(0),
  fog: cloudAt(-3) + FOG,
  drizzle: cloudAt(-3) + DRIZZLE,
  rain: cloudAt(-3) + DROPS,
  snow: cloudAt(-3) + FLAKES,
  storm: cloudAt(-3) + BOLT,
};

export function WeatherIcon({ sky, isDay = true, size }) {
  let key = sky || 'cloudy';
  if (key === 'clear' && !isDay) key = 'moonstars';
  if (key === 'partly' && !isDay) key = 'partlyNight';
  return html`<svg viewBox="0 0 24 24" width=${size} height=${size} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: WX[key] || WX.cloudy }}></svg>`;
}
