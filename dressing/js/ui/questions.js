// « Mieux te connaître » : des questions rapides, une à la fois, avec des réponses en bulles.
import { html, useState, useEffect, useMemo, useStore, openSheet, closeSheet, Sheet, Chips, ItemArt } from './kit.js';
import { Icon } from './icons.js';
import * as store from '../core/store.js';
import { nextQuestions, questionStats, currentValue, answerPatch, skipPatch, PROFILE_QUESTIONS } from '../core/questions.js';
import { computeProfile } from '../core/profile.js';
import { speak, stopSpeaking, voiceSupport } from '../core/voice.js';

async function saveAnswer(q, value) {
  const { profile, item } = answerPatch(store.getState(), q, value);
  if (item) await store.saveItem(item);
  await store.updateProfile(profile);
}

export function QuestionsSheet({ id, closing }) {
  const st = useStore();
  const [queue, setQueue] = useState(() => nextQuestions(store.getState(), 5));
  const [idx, setIdx] = useState(0);
  const q = queue[idx];
  const [val, setVal] = useState(() => (q ? currentValue(q, st.profile, st.items) : null));
  const [busy, setBusy] = useState(false);
  const item = q?.kind === 'item' ? st.items.find((i) => i.id === q.itemId) : null;
  const speakOn = st.settings.voice.speak && voiceSupport().speak;

  useEffect(() => {
    if (q && speakOn) speak(q.q.replace(/[«»]/g, ''), st.settings.voice);
  }, [q?.id]);
  useEffect(() => () => stopSpeaking(), []);

  const goTo = (i, list = queue) => {
    setIdx(i);
    const nq = list[i];
    setVal(nq ? currentValue(nq, store.getState().profile, store.getState().items) : null);
  };
  const choose = async (v) => {
    if (busy) return;
    setVal(v);
    if (q.multi) return;
    setBusy(true);
    await saveAnswer(q, v);
    setTimeout(() => {
      setBusy(false);
      goTo(idx + 1);
    }, 260);
  };
  const confirmMulti = async () => {
    await saveAnswer(q, val || []);
    goTo(idx + 1);
  };
  const skip = async () => {
    await store.updateProfile(skipPatch(store.getState(), q));
    goTo(idx + 1);
  };
  const more = () => {
    const list = nextQuestions(store.getState(), 5);
    setQueue(list);
    goTo(0, list);
  };

  if (!q) return html`<${QuestionsDone} id=${id} closing=${closing} onMore=${more} />`;

  return html`<${Sheet} id=${id} closing=${closing} title="Mieux te connaître"
    footer=${html`<div class="btn-row">
      <button class="btn" onClick=${skip}>Passer</button>
      ${q.multi ? html`<button class="btn primary" onClick=${confirmMulti} disabled=${!(val || []).length}>Suivant</button>` : null}
    </div>`}>
    <div class="q-progress" aria-label=${`Question ${idx + 1} sur ${queue.length}`}>
      ${queue.map((_, i) => html`<i class=${i < idx ? 'done' : i === idx ? 'on' : ''}></i>`)}
    </div>
    ${item ? html`<div class="q-item"><${ItemArt} item=${item} /></div>` : null}
    <h2 class="q-title">${q.q}</h2>
    ${q.sub ? html`<p class="q-sub">${q.sub}</p>` : null}
    ${q.multi
      ? html`<${Chips} multi options=${q.options.map((o) => ({ value: o.value, label: o.label }))} value=${val || []} onChange=${setVal} />`
      : html`<div class="answers">
          ${q.options.map(
            (o) => html`<button type="button" class=${'answer' + (val === o.value ? ' on' : '')} onClick=${() => choose(o.value)} disabled=${busy && val !== o.value}>
              <span><b>${o.label}</b>${o.sub ? html`<small>${o.sub}</small>` : null}</span>
              ${val === o.value ? html`<${Icon} name="check" />` : null}
            </button>`,
          )}
        </div>`}
  <//>`;
}

function QuestionsDone({ id, closing, onMore }) {
  const st = useStore();
  const stats = useMemo(() => questionStats(st), [st.items, st.outfits, st.profile]);
  const conf = useMemo(() => computeProfile(st.items, st.outfits, st.memory, st.profile).confidence, [st.items, st.outfits, st.memory, st.profile]);
  return html`<${Sheet} id=${id} closing=${closing} title="Mieux te connaître">
    <div class="q-done">
      <div class="q-done-icon"><${Icon} name="sparkles" /></div>
      <h2>Merci !</h2>
      <p>Je te connais maintenant à <b>${Math.round(conf * 100)} %</b>. Tes réponses sont déjà prises en compte dans tes tenues.</p>
      <div class="stack" style="width:100%">
        ${stats.remaining
          ? html`<button class="btn primary block" onClick=${onMore}><${Icon} name="sparkles" />Encore ${Math.min(5, stats.remaining)} questions</button>`
          : html`<p class="footnote" style="margin:0">Tu as répondu à tout. D'autres questions viendront avec tes prochaines pièces.</p>`}
        <button class="btn block" onClick=${() => closeSheet(id)}>Terminer</button>
      </div>
    </div>
  <//>`;
}

/** Toutes tes réponses sur une page, modifiables. */
export function AnswersSheet({ id, closing }) {
  const st = useStore();
  return html`<${Sheet} id=${id} closing=${closing} title="Mes réponses" full>
    <p class="muted" style="margin:2px 4px 14px;font-size:15px;line-height:1.45">Change une réponse quand tu veux : les tenues suivent aussitôt.</p>
    ${PROFILE_QUESTIONS.map((q) => {
      const v = currentValue({ ...q, kind: 'profile' }, st.profile, st.items);
      return html`<div class="q-review">
        <div class="q-review-title">${q.q}</div>
        <${Chips}
          multi=${!!q.multi}
          small
          options=${q.options.map((o) => ({ value: o.value, label: o.label }))}
          value=${q.multi ? v || [] : v}
          onChange=${(nv) => saveAnswer({ ...q, kind: 'profile' }, nv)}
        />
      </div>`;
    })}
  <//>`;
}

/** Carte du profil : avancement et accès aux questions. */
export function KnowYou() {
  const st = useStore();
  const stats = useMemo(() => questionStats(st), [st.items, st.outfits, st.profile]);
  return html`<div class="know-you">
    <span class="footnote">${stats.profileAnswered < stats.profileTotal
      ? `${stats.profileAnswered} / ${stats.profileTotal} questions sur toi`
      : stats.remaining
        ? `Profil complet · ${stats.remaining} question${stats.remaining > 1 ? 's' : ''} sur tes pièces`
        : 'Tu as répondu à toutes mes questions'}</span>
    <div class="btn-row">
      ${stats.remaining
        ? html`<button class="btn primary small" onClick=${() => openSheet('questions')}><${Icon} name="sparkles" />${stats.answered ? 'Continuer les questions' : 'Réponds à 5 questions'}</button>`
        : null}
      ${stats.profileAnswered
        ? html`<button class="btn small" onClick=${() => openSheet('answers')}>Mes réponses</button>`
        : null}
    </div>
  </div>`;
}
