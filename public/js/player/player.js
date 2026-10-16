/* =========================================================================
   Leitor em voz alta
   Lê uma "fonte" de trechos: { id, title, count, get(k) -> { text, lang, mark } }.
   get(k) é chamado na hora de ler cada trecho, então traduções que chegam
   durante a leitura já entram. `mark` é o data-tts do elemento a destacar.
   Motores: voz local (Piper, padrão) e vozes do navegador (reserva).
   ========================================================================= */
import { prefs } from '../core/prefs.js';
import { createLocalEngine } from './engines/local.js';
import { createWebEngine } from './engines/web.js';
import { createHighlighter } from './highlight.js';
import { PlayerBar } from './PlayerBar.js';
import { splitSentences } from './sentences.js';
import { nativeRate } from './speed.js';
import { baseLang, createVoices, hasWebVoices } from './voices.js';

export const ttsAvailable = hasWebVoices || 'Audio' in window;

const PREFETCH_LOOKAHEAD = 4;

const st = {
  source: null,
  block: 0, // trecho atual da fonte
  parts: [], // frases do trecho atual
  part: 0,
  playing: false,
  rate: Number(prefs.get('leitor:velocidade', '1.25')),
  lang: 'pt',
  engine: 'local',
  token: 0, // invalida callbacks de falas canceladas
  status: '', // ex.: "baixando a voz…"
};

const local = createLocalEngine();
const web = createWebEngine();
const marker = createHighlighter();
const voices = createVoices({ onChange: () => renderBar() });
let onChange = () => {};

/* ------------------------------- consultas -------------------------------- */

export const playingId = () => (st.source && st.playing ? st.source.id : null);
export const activeId = () => st.source?.id || null;
/** Estado do botão "Ouvir" de uma fonte: 'playing' | 'paused' | 'idle'. */
export const listenState = (id) => (playingId() === id ? 'playing' : activeId() === id ? 'paused' : 'idle');
/** Reaplica o destaque depois que a tela é redesenhada. */
export const highlight = () => marker.refresh();
/** Avisa o app quando o estado muda (para atualizar os botões "Ouvir"). */
export const onPlayerChange = (fn) => (onChange = fn);

/* -------------------------------- trechos --------------------------------- */

/** Carrega o próximo trecho com texto a partir de st.block. false se acabou. */
function loadBlock() {
  for (; st.block < st.source.count; st.block++) {
    const b = st.source.get(st.block);
    const parts = splitSentences(b?.text);
    if (!parts.length) continue;
    Object.assign(st, { parts, lang: b.lang || 'pt' });
    marker.set(b.mark || null);
    return true;
  }
  return false;
}

/** Próxima frase a tocar (para pedir o áudio antes e não ter pausa entre frases). */
function peekNext() {
  if (st.part + 1 < st.parts.length) return { text: st.parts[st.part + 1], lang: st.lang };
  const last = Math.min(st.source.count, st.block + PREFETCH_LOOKAHEAD);
  for (let k = st.block + 1; k < last; k++) {
    const b = st.source.get(k);
    const first = splitSentences(b?.text)[0];
    if (first) return { text: first, lang: b.lang || 'pt' };
  }
  return null;
}

function prefetchNext() {
  const next = st.source && peekNext();
  const voice = next && voices.pick(next.lang);
  if (voice?.engine === 'local') local.prefetch(next.text, voice.id, st.rate);
}

/* -------------------------------- leitura --------------------------------- */

function silence() {
  local.stop();
  web.stop();
}

const finished = (token) => () => token === st.token && st.playing && advance(1);

function speakWeb(text, voice, token) {
  web.speak({ text, voice, lang: st.lang, rate: st.rate, onEnd: finished(token) });
}

async function speakLocal(text, voiceId, token) {
  const firstUse = !voices.isReady(voiceId);
  if (firstUse) setStatus('baixando a voz (só na primeira vez)…');
  try {
    await local.speak({
      text,
      voiceId,
      rate: st.rate,
      onEnd: finished(token),
      isCurrent: () => token === st.token,
      shouldPlay: () => st.playing, // pausado enquanto o áudio era gerado
    });
    if (firstUse) {
      setStatus('');
      voices.loadLocal();
    }
    prefetchNext();
  } catch (err) {
    if (token !== st.token || err.name === 'AbortError') return;
    // Sem a voz local: lê esta frase com a voz do navegador
    setStatus(`voz local falhou (${err.message}); usando a do navegador`);
    speakWeb(text, voices.webFallback(st.lang), token);
  }
}

function speakCurrent() {
  const token = ++st.token;
  silence();
  if (!st.parts.length && !loadBlock()) return stop();
  const text = st.parts[st.part];
  const voice = voices.pick(st.lang);
  st.engine = voice.engine;
  if (voice.engine === 'local') speakLocal(text, voice.id, token);
  else speakWeb(text, voice.voice, token);
  updateMedia();
  renderBar();
}

function nextBlock() {
  Object.assign(st, { block: st.block + 1, part: 0, parts: [] });
  return loadBlock();
}

function advance(dir) {
  st.part += dir;
  const endOfBlock = st.part >= st.parts.length;
  if (endOfBlock && !nextBlock()) return stop();
  if (st.playing) speakCurrent();
  else renderBar();
}

/** Pula para o trecho seguinte/anterior inteiro (parágrafo ou manchete). */
function jump(dir) {
  if (!st.source) return;
  const restartBlock = dir < 0 && st.part > 0;
  if (restartBlock) st.part = 0;
  else {
    Object.assign(st, { block: Math.min(Math.max(0, st.block + dir), st.source.count - 1), part: 0, parts: [] });
    loadBlock();
  }
  if (st.playing) speakCurrent();
  else renderBar();
}

/* --------------------------------- ações ---------------------------------- */

/** Começa a ler uma fonte. Se for a mesma que já está tocando, pausa/continua. */
export function play(source) {
  if (!ttsAvailable) return false;
  if (st.source?.id === source.id) return toggle();
  Object.assign(st, { source, block: 0, part: 0, parts: [], playing: true, status: '' });
  speakCurrent();
  return true;
}

function pause() {
  st.playing = false;
  if (st.engine === 'local') local.pause();
  else {
    st.token++;
    web.stop();
  }
  renderBar();
}

/** Áudio local continua do ponto exato; voz do navegador repete a frase (pause/resume do Chrome falha). */
function resume() {
  st.playing = true;
  if (st.engine !== 'local' || !local.canResume()) return speakCurrent();
  local.resume(finished(st.token)).catch(() => speakCurrent());
  renderBar();
}

export function toggle() {
  if (!st.source) return false;
  if (st.playing) pause();
  else resume();
  updateMedia();
  return true;
}

export function stop() {
  st.token++;
  silence();
  Object.assign(st, { source: null, playing: false, parts: [], status: '' });
  marker.clear();
  updateMedia();
  renderBar();
}

function setRate(rate) {
  const sameNative = nativeRate(rate) === nativeRate(st.rate);
  st.rate = rate;
  prefs.set('leitor:velocidade', String(rate));
  if (st.engine === 'local' && sameNative) {
    local.setRate(rate); // só o tocador muda: ajusta sem repetir a frase
    prefetchNext();
    return renderBar();
  }
  if (st.playing) speakCurrent(); // aplica na hora, repetindo a frase atual
  else renderBar();
}

function setVoice(key) {
  voices.save(st.lang, key);
  if (st.playing) speakCurrent();
}

const setStatus = (status) => {
  st.status = status;
  renderBar();
};

/* ---------------------------------- tela ---------------------------------- */

function renderBar() {
  const bar = document.getElementById('player');
  if (!bar) return;
  bar.hidden = !st.source;
  document.body.classList.toggle('has-player', Boolean(st.source));
  onChange();
  if (!st.source) return;
  bar.innerHTML = PlayerBar({
    title: st.source.title,
    playing: st.playing,
    block: st.block,
    count: st.source.count,
    lang: baseLang(st.lang),
    status: st.status,
    rate: st.rate,
    voiceOptions: voices.options(st.lang),
    voice: voices.pick(st.lang),
  });
}

/* Teclas de mídia do teclado/fone (funcionam com a voz local, que toca como áudio) */
function updateMedia() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  ms.playbackState = st.source ? (st.playing ? 'playing' : 'paused') : 'none';
  if (st.source && window.MediaMetadata) ms.metadata = new MediaMetadata({ title: st.source.title, artist: 'Feira de Notícias' });
}

const BAR_BUTTONS = { prev: () => jump(-1), next: () => jump(1), toggle, stop };
const SHORTCUTS = { p: toggle, P: toggle, ArrowRight: () => jump(1), ArrowLeft: () => jump(-1) };

function bindMediaKeys() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  ms.setActionHandler('play', () => !st.playing && toggle());
  ms.setActionHandler('pause', () => st.playing && toggle());
  ms.setActionHandler('nexttrack', () => jump(1));
  ms.setActionHandler('previoustrack', () => jump(-1));
  ms.setActionHandler('stop', stop);
}

export function initPlayer() {
  const bar = document.getElementById('player');
  if (!bar) return;
  voices.loadLocal();
  bar.addEventListener('click', (e) => BAR_BUTTONS[e.target.closest('button[data-p]')?.dataset.p]?.());
  bar.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-p]');
    if (sel?.dataset.p === 'rate') setRate(Number(sel.value));
    if (sel?.dataset.p === 'voice') setVoice(sel.value);
  });
  // Atalhos: Alt+P pausa/continua, Alt+→/← pulam trecho
  document.addEventListener('keydown', (e) => {
    const action = st.source && e.altKey && SHORTCUTS[e.key];
    if (!action) return;
    action();
    e.preventDefault();
  });
  bindMediaKeys();
  addEventListener('beforeunload', web.stop);
}
