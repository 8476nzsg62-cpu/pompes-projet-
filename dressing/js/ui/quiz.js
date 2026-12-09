// Questionnaire vocal pour mieux connaître une pièce.
import { html, useState, useEffect, useMemo, useRef, useStore, closeSheet, Sheet, ItemArt, Spinner } from './kit.js';
import { Icon } from './icons.js';
import { buildQuestions, speak, stopSpeaking, listen, voiceSupport, applyAnswerLocal } from '../core/voice.js';
import { parseVoiceAnswers, applyVoiceResult } from '../core/ai.js';
import { OCC } from '../core/taxonomy.js';
import * as store from '../core/store.js';
import { formatPrice } from '../core/util.js';

const FIELDS = [
  ['name', 'Nom'], ['type', 'Type'], ['brand', 'Marque'], ['material', 'Matière'], ['fit', 'Coupe'], ['size', 'Taille'],
  ['warmth', 'Chaleur'], ['formality', 'Élégance'], ['rating', 'Coup de cœur'], ['comfort', 'Confort'], ['price', 'Prix'],
  ['seasons', 'Saisons'], ['occasions', 'Occasions'], ['styles', 'Styles'], ['rainOk', 'Pluie'], ['notes', 'Notes'],
];

function fmt(k, v) {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '—';
  if (k === 'occasions') return v.map((o) => OCC[o]?.label || o).join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (k === 'rainOk') return v ? 'Résiste à la pluie' : 'Craint la pluie';
  if (['warmth', 'formality', 'rating', 'comfort'].includes(k)) return `${v} / 5`;
  if (k === 'price') return formatPrice(v);
  return String(v);
}

export function QuizSheet({ id, closing, itemId }) {
  const st = useStore();
  const item = st.items.find((i) => i.id === itemId);
  const questions = useMemo(() => buildQuestions(item?.aiQuestions), [itemId]);
  const support = voiceSupport();
  const speakOn = st.settings.voice.speak && support.speak;
  const [idx, setIdx] = useState(-1);
  const [phase, setPhase] = useState('intro');
  const [answers, setAnswers] = useState([]);
  const [partial, setPartial] = useState('');
  const [text, setText] = useState('');
  const [micBroken, setMicBroken] = useState(!support.listen);
  const [changes, setChanges] = useState([]);
  const rec = useRef(null);
  const inputRef = useRef(null);
  const alive = useRef(true);

  useEffect(() => () => {
    alive.current = false;
    rec.current?.abort();
    stopSpeaking();
  }, []);

  if (!item) return null;

  async function ask(n, prev = answers) {
    if (!alive.current) return;
    setIdx(n);
    setPartial('');
    setText('');
    const q = questions[n].q;
    if (speakOn) {
      setPhase('speaking');
      await speak(q, st.settings.voice);
      if (!alive.current) return;
    }
    startListening(n, prev);
  }

  function startListening(n = idx, prev = answers) {
    if (micBroken) {
      setPhase('typing');
      return;
    }
    setPhase('listening');
    const r = listen({
      onPartial: (t) => setPartial(t),
      onFinal: (t) => {
        rec.current = null;
        if (!alive.current) return;
        if (t) answer(n, t, prev);
        else {
          setPhase('typing');
          setText(partial);
        }
      },
      onError: () => {
        rec.current = null;
        if (!alive.current) return;
        setMicBroken(true);
        setPhase('typing');
      },
    });
    if (!r) {
      setMicBroken(true);
      setPhase('typing');
    }
    rec.current = r;
  }

  function answer(n, a, prev = answers) {
    const next = [...prev.slice(0, n), { key: questions[n].key, q: questions[n].q, a: (a || '').trim() }];
    setAnswers(next);
    if (n + 1 < questions.length) ask(n + 1, next);
    else finish(next);
  }

  async function finish(all) {
    rec.current?.abort();
    stopSpeaking();
    setPhase('thinking');
    let updated = { ...item, voice: all.map(({ q, a }) => ({ q, a })) };
    const useAI = store.aiReady() && all.some((x) => x.a);
    let done = false;
    if (useAI) {
      try {
        const r = await parseVoiceAnswers(item, all);
        updated = applyVoiceResult(updated, r);
        if (r.profileNotes) await store.updateProfile({ notes: [st.profile.notes, r.profileNotes].filter(Boolean).join(' ').slice(-1500) });
        done = true;
      } catch (e) {
        store.toast(e.message, { tone: 'bad', icon: 'info' });
      }
    }
    if (!done) for (const x of all) updated = applyAnswerLocal(updated, x.key, x.a);
    await store.saveItem(updated);
    if (!alive.current) return;
    setChanges(FIELDS.filter(([k]) => JSON.stringify(item[k] ?? null) !== JSON.stringify(updated[k] ?? null)).map(([k, label]) => ({ label, value: fmt(k, updated[k]) })));
    setPhase('done');
    if (speakOn) speak('Merci, c’est noté !', st.settings.voice);
  }

  const q = idx >= 0 ? questions[idx] : null;
  const orbClass = phase === 'speaking' ? 'speaking' : phase === 'listening' ? 'listening' : 'idle';

  return html`<${Sheet} id=${id} closing=${closing} title=${item.name} full>
    <div class="quiz">
      ${phase === 'intro'
        ? html`<div class="orb-wrap"><div class="orb idle"></div></div>
            <h3 class="question">On parle de cette pièce ?</h3>
            <p class="transcript">${questions.length} petites questions, à voix haute. Réponds naturellement, comme à un ami.</p>
            ${micBroken
              ? html`<div class="hint" style="text-align:left"><${Icon} name="mic" /><span>Ici, je ne peux pas écouter directement : touche la <b>touche micro du clavier</b> pour dicter chaque réponse.</span></div>`
              : null}
            <button class="btn primary" style="min-width:220px" onClick=${() => ask(0, [])}><${Icon} name="mic" />Commencer</button>`
        : phase === 'thinking'
          ? html`<div class="orb-wrap"><div class="orb speaking"></div></div>
              <h3 class="question">J'analyse tes réponses…</h3>
              <${Spinner} />`
          : phase === 'done'
            ? html`<div class="orb-wrap" style="width:120px;height:120px"><div class="thumb" style="width:110px;height:110px;border-radius:50%"><${ItemArt} item=${item} /></div></div>
                <h3 class="question">Merci, c'est noté !</h3>
                ${changes.length
                  ? html`<div class="card" style="width:100%;text-align:left"><dl style="margin:0">${changes.map((c) => html`<div class="attr"><dt>${c.label}</dt><dd>${c.value}</dd></div>`)}</dl></div>`
                  : html`<p class="transcript">Tes réponses sont enregistrées sur la fiche.</p>`}
                <button class="btn primary" style="min-width:200px" onClick=${() => closeSheet(id)}>Terminer</button>`
            : html`<div class="progress-dots">${questions.map((_, i) => html`<i class=${i === idx ? 'on' : i < idx ? 'done' : ''}></i>`)}</div>
                <div class="orb-wrap"><div class=${'orb ' + orbClass}></div></div>
                <h3 class="question">${q?.q}</h3>
                ${phase === 'typing'
                  ? html`<div style="width:100%;display:grid;gap:10px">
                      <textarea ref=${inputRef} class="textarea" rows="3" placeholder="Ta réponse (touche 🎤 sur le clavier pour dicter)" value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
                      <div class="btn-row">
                        <button class="btn" onClick=${() => answer(idx, '')}>Passer</button>
                        <button class="btn primary" onClick=${() => answer(idx, text)}>Suivant</button>
                      </div>
                    </div>`
                  : html`<p class="transcript">${partial || (phase === 'speaking' ? '' : 'Je t’écoute…')}</p>`}
                <div class="quiz-controls">
                  <button class="icon-btn" aria-label="Répéter la question" onClick=${() => { rec.current?.abort(); ask(idx); }}><${Icon} name="speaker" /></button>
                  ${phase !== 'typing'
                    ? html`<button class=${'mic-btn' + (phase === 'listening' ? ' on' : '')} aria-label=${phase === 'listening' ? 'Valider ma réponse' : 'Répondre'}
                        onClick=${() => (phase === 'listening' ? rec.current?.stop() : (stopSpeaking(), startListening()))}>
                        <${Icon} name=${phase === 'listening' ? 'check' : 'mic'} />
                      </button>`
                    : html`<button class="mic-btn" aria-label="Réessayer la dictée" onClick=${() => { setMicBroken(false); startListening(); }} disabled=${!support.listen}><${Icon} name="mic" /></button>`}
                  <button class="icon-btn" aria-label="Question suivante" onClick=${() => { rec.current?.abort(); answer(idx, partial || text); }}><${Icon} name="chevronRight" /></button>
                </div>
                <button class="btn ghost small" onClick=${() => finish(answers.concat(idx >= answers.length && (partial || text) ? [{ key: q.key, q: q.q, a: partial || text }] : []))}>Terminer maintenant</button>`}
    </div>
  <//>`;
}
