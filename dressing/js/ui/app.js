// Racine de l'application : onglets, feuilles, notifications internes.
import { html, render } from '../vendor/preact-htm.js';
import { useState, useEffect, useStore, useUI, closeSheet, topSheet, Toast, ConfirmSheet } from './kit.js';
import { Icon } from './icons.js';
import { Today, SwapSheet, DaySheet, WeatherSheet, LocationSheet, OutfitSheet } from './today.js';
import { TomorrowSheet } from './tomorrow.js';
import { WeekSheet } from './week.js';
import { Wardrobe, ItemSheet, EditItemSheet } from './wardrobe.js';
import { AddItemSheet, LabelSheet, ItemRefSheet } from './add.js';
import { QuizSheet } from './quiz.js';
import { RatingSheet } from './rating.js';
import { TryOnSheet } from './tryon3d.js';
import { Shop, EvaluateSheet, WishSheet, WishLinkSheet, HideGapSheet, HiddenGapsSheet, PodiumSheet } from './shop.js';
import { Profile, PrefsSheet, NotifSheet, VoiceSheet, CutoutSheet, DataSheet, ThemeSheet } from './profile.js';
import { Onboarding } from './onboarding.js';
import { QuestionsSheet, AnswersSheet } from './questions.js';
import { HistorySheet, LogDaySheet, JacketsSheet } from './history.js';
import { BigQuizSheet, MorphoSheet, ColorSheet, MeasureSheet } from './morpho.js';
import { WrapSheet } from './wrap.js';
import { syncNotifier } from '../core/notify.js';
import { applyTheme, onMode } from '../core/themes.js';
import { TabBar } from './tabbar.js';
import { shouldPlay, MorningIntro } from './intro.js';
import * as store from '../core/store.js';

const SHEETS = {
  swap: SwapSheet, day: DaySheet, weather: WeatherSheet, location: LocationSheet, outfit: OutfitSheet,
  item: ItemSheet, edit: EditItemSheet, add: AddItemSheet, label: LabelSheet, itemref: ItemRefSheet, quiz: QuizSheet,
  evaluate: EvaluateSheet, wish: WishSheet, prefs: PrefsSheet, notif: NotifSheet,
  voice: VoiceSheet, cutout: CutoutSheet, data: DataSheet, confirm: ConfirmSheet, theme: ThemeSheet,
  questions: QuestionsSheet, answers: AnswersSheet, history: HistorySheet, logday: LogDaySheet, jackets: JacketsSheet, wrap: WrapSheet,
  hidegap: HideGapSheet, hiddengaps: HiddenGapsSheet, wishlink: WishLinkSheet,
  tomorrow: TomorrowSheet, week: WeekSheet, podium: PodiumSheet, rating: RatingSheet, tryon: TryOnSheet,
  bigquiz: BigQuizSheet, morpho: MorphoSheet, colorimetry: ColorSheet, measures: MeasureSheet,
};

const TABS = [
  { id: 'today', label: "Aujourd'hui", icon: 'sun' },
  { id: 'wardrobe', label: 'Dressing', icon: 'hanger' },
  { id: 'shop', label: 'Shopping', icon: 'bag' },
  { id: 'profile', label: 'Profil', icon: 'person' },
];
const VIEWS = { today: Today, wardrobe: Wardrobe, shop: Shop, profile: Profile };

const tabFromHash = () => {
  const h = location.hash.replace('#', '');
  return TABS.some((t) => t.id === h) ? h : 'today';
};

function Sheets() {
  const ui = useUI();
  useEffect(() => {
    document.documentElement.style.overflow = ui.sheets.length ? 'hidden' : '';
  }, [ui.sheets.length]);
  return ui.sheets.map((s) => {
    const C = SHEETS[s.type];
    return C ? html`<${C} key=${s.id} id=${s.id} closing=${s.closing} ...${s.props} />` : null;
  });
}

const PREVIEW = !!window.__DRESSING_PREVIEW__;

function PreviewNote() {
  const [hidden, setHidden] = useState(false);
  if (!PREVIEW || hidden) return null;
  return html`<div class="hint" style="margin:10px 16px 0;align-items:center">
    <${Icon} name="info" />
    <span class="grow">Aperçu pour découvrir l'app. Météo en direct, micro, notifications et données conservées : dans l'app installée sur ton iPhone (voir le guide).</span>
    <button class="icon-btn" style="width:30px;height:30px" onClick=${() => setHidden(true)} aria-label="Masquer"><${Icon} name="xmark" /></button>
  </div>`;
}

function App() {
  const st = useStore();
  const [tab, setTab] = useState(tabFromHash());
  const [, setMode] = useState(null);
  const [intro, setIntro] = useState(null); // null : pas encore décidé · 0 : rien · n : n-ième passage

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    const onKey = (e) => e.key === 'Escape' && topSheet() && closeSheet();
    addEventListener('hashchange', onHash);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // clair ↔ sombre : les photos changent de fond, tout l'affichage suit
  useEffect(() => onMode(setMode), []);

  // Apparence choisie dans Profil › Thème (aussi après l'import d'une sauvegarde)
  useEffect(() => {
    if (st.ready) applyTheme(st.settings.theme);
  }, [st.ready, st.settings.theme]);

  // Garde le service de notifications au courant (heure de réveil, ville, prénom, agenda)
  useEffect(() => {
    if (!st.ready || !st.settings.notifier.enabled) return undefined;
    const t = setTimeout(() => syncNotifier(store.getState()).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [st.ready, st.settings.wakeTime, st.settings.location?.lat, st.settings.location?.lon, st.profile.name, st.settings.notifier.ical]);

  // L'animation du matin : à la première ouverture du jour, ou au retour sur l'app un autre jour
  useEffect(() => {
    if (!st.ready) return undefined;
    const back = () => {
      if (document.visibilityState !== 'visible' || topSheet() || !shouldPlay()) return;
      if (location.hash && location.hash !== '#today') location.hash = 'today';
      setIntro((n) => (n || 0) + 1);
    };
    const again = () => { location.hash = 'today'; setIntro((n) => (n || 0) + 1); };
    document.addEventListener('visibilitychange', back);
    addEventListener('dressing-intro', again);
    return () => { document.removeEventListener('visibilitychange', back); removeEventListener('dressing-intro', again); };
  }, [st.ready]);
  // décidé avant le premier affichage, pour ne pas laisser voir l'app une fraction de seconde
  if (intro === null && st.ready) setIntro(st.profile.onboarded && tab === 'today' && shouldPlay() ? 1 : 0);

  if (!st.ready) return html`<div class="loading-screen"><span class="spinner"></span></div>`;
  if (!st.profile.onboarded) return html`<${Onboarding} /><${Sheets} /><${Toast} toast=${st.toast} />`;

  const View = VIEWS[tab];
  const go = (id) => {
    if (location.hash !== '#' + id) location.hash = id;
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return html`<div class="shell">
    <${PreviewNote} />
    ${st.storageError && !PREVIEW ? html`<div class="hint" style="margin:calc(var(--safe-t) + 10px) 16px -4px"><${Icon} name="info" /><span>${st.storageError}</span></div>` : null}
    <${View} key=${tab} />
    <${TabBar} tabs=${TABS} tab=${tab} go=${go} />
    <${Sheets} />
    <${Toast} toast=${st.toast} />
    ${intro ? html`<${MorningIntro} key=${intro} onDone=${() => setIntro(0)} />` : null}
  </div>`;
}

export function mount(el) {
  render(html`<${App} />`, el);
}
