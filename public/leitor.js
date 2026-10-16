/* =========================================================================
   Leitor em voz alta
   Lê uma "fonte" de trechos: { id, title, count, get(k) -> { text, lang, mark } }.
   get(k) é chamado na hora de ler cada trecho, então traduções que chegam
   durante a leitura já entram. `mark` é o valor de data-tts do elemento a destacar.

   Dois motores:
   - "local": Piper no container `voz` (padrão). A velocidade é feita na síntese
     até onde o modelo acelera bem e o resto pelo tocador, mantendo o tom.
   - "web": vozes do navegador (Web Speech API), usadas quando o Piper não está
     disponível ou quando escolhidas na barra.
   ========================================================================= */

const synth = window.speechSynthesis;
const hasWebVoices = Boolean(synth && window.SpeechSynthesisUtterance);
export const ttsAvailable = hasWebVoices || 'Audio' in window;

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const pref = {
  get(k, d) {
    try {
      return localStorage.getItem(`feira:leitor:${k}`) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`feira:leitor:${k}`, v);
    } catch {}
  },
};

const st = {
  source: null,
  block: 0, // trecho atual da fonte
  parts: [], // frases do trecho atual
  part: 0,
  playing: false,
  rate: Number(pref.get('velocidade', '1.25')),
  lang: 'pt',
  token: 0, // invalida callbacks de falas canceladas
  status: '', // ex.: "baixando a voz…"
};

const base = (lang) => (lang || 'pt').slice(0, 2).toLowerCase();
const LANG_TAG = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };

/* -------------------------------- vozes --------------------------------- */

let webVoices = [];
let localVoices = []; // [{ id, lang, nome, pronta }]

const loadWebVoices = () => (webVoices = hasWebVoices ? synth.getVoices() : []);
if (hasWebVoices) {
  loadWebVoices();
  synth.addEventListener?.('voiceschanged', () => {
    loadWebVoices();
    renderBar();
  });
}

async function loadLocalVoices() {
  try {
    const res = await fetch('/api/voz/vozes');
    localVoices = res.ok ? await res.json() : [];
  } catch {
    localVoices = [];
  }
  renderBar();
}

/** Todas as opções de voz para um idioma: locais primeiro. */
function voiceOptions(lang) {
  return [
    ...localVoices
      .filter((v) => base(v.lang) === base(lang))
      .map((v) => ({ key: `local:${v.id}`, engine: 'local', id: v.id, label: `${v.nome} · local${v.pronta ? '' : ' (baixa no 1º uso)'}` })),
    ...webVoices
      .filter((v) => base(v.lang) === base(lang))
      .map((v) => ({ key: `web:${v.name}`, engine: 'web', voice: v, label: `${v.name} · ${v.localService ? 'navegador' : 'online'}` })),
  ];
}

function pickVoice(lang) {
  const opts = voiceOptions(lang);
  const saved = pref.get(`voz:${base(lang)}`, '');
  return (
    opts.find((o) => o.key === saved) ||
    opts.find((o) => o.engine === 'local') ||
    opts.find((o) => o.engine === 'web' && o.voice.lang === LANG_TAG[base(lang)]) ||
    opts[0] ||
    { key: 'web:', engine: 'web', voice: null }
  );
}

/* ------------------------- velocidade do Piper -------------------------- */

// Medido com as vozes pt_BR-faber e en_US-lessac: pedir `velocidade` v na síntese
// rende só E(v) de aceleração real, e acima de 1.75 quase não muda.
const NATIVE_MAX = 1.75;
const NATIVE_GAIN = [
  [1, 1],
  [1.25, 1.12],
  [1.5, 1.32],
  [1.75, 1.48],
];
const nativeRate = (rate = st.rate) => Math.min(Math.max(rate, 0.5), NATIVE_MAX);
function nativeGain(v) {
  if (v <= 1) return v;
  for (let i = 1; i < NATIVE_GAIN.length; i++) {
    const [x0, y0] = NATIVE_GAIN[i - 1];
    const [x1, y1] = NATIVE_GAIN[i];
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
  }
  return NATIVE_GAIN.at(-1)[1];
}
/** Quanto o tocador ainda acelera depois da síntese (1 = nada). */
const playerRate = () => st.rate / nativeGain(nativeRate());

/* --------------------------- áudio do Piper ----------------------------- */

const audio = new Audio();
audio.preservesPitch = true; // acelera sem deixar a voz fina
const cache = new Map(); // chave -> Promise<objectURL>

function localAudio(text, voiceId, speed) {
  const key = `${voiceId}|${speed}|${text}`;
  if (!cache.has(key)) {
    const job = fetch('/api/voz/falar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: text, voz: voiceId, velocidade: speed }),
    }).then(async (res) => {
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      return URL.createObjectURL(await res.blob());
    });
    job.catch(() => cache.delete(key));
    cache.set(key, job);
    while (cache.size > 40) {
      const [oldKey, old] = cache.entries().next().value;
      cache.delete(oldKey);
      old.then((u) => URL.revokeObjectURL(u)).catch(() => {});
    }
  }
  return cache.get(key);
}

/** Próxima frase a tocar (para pedir o áudio antes e não ter pausa entre frases). */
function peekNext() {
  if (st.part + 1 < st.parts.length) return { text: st.parts[st.part + 1], lang: st.lang };
  for (let k = st.block + 1; k < Math.min(st.source.count, st.block + 4); k++) {
    const b = st.source.get(k);
    const first = b && splitSentences(b.text)[0];
    if (first) return { text: first, lang: b.lang || 'pt' };
  }
  return null;
}

function prefetchNext() {
  const next = st.source && peekNext();
  if (!next) return;
  const v = pickVoice(next.lang);
  if (v.engine === 'local') localAudio(next.text, v.id, nativeRate()).catch(() => {});
}

/** Quebra em frases curtas: vozes do Chrome travam em falas longas e o Piper responde mais rápido. */
function splitSentences(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out = [];
  for (const s of clean.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || [clean]) {
    let rest = s.trim();
    while (rest.length > 220) {
      const cut = rest.lastIndexOf(' ', 200) > 80 ? rest.lastIndexOf(' ', 200) : 200;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/* ------------------------------ destaque -------------------------------- */

let lastMark = null;
export function highlight(scroll = false) {
  for (const el of document.querySelectorAll('.tts-on')) el.classList.remove('tts-on');
  if (!st.source || !lastMark) return;
  const el = document.querySelector(`[data-tts="${CSS.escape(lastMark)}"]`);
  if (!el) return;
  el.classList.add('tts-on');
  if (scroll) {
    const r = el.getBoundingClientRect();
    const bar = document.getElementById('player')?.offsetHeight || 0;
    if (r.top < 80 || r.bottom > innerHeight - bar - 20) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

/* ------------------------------- leitura -------------------------------- */

function loadBlock() {
  while (st.block < st.source.count) {
    const b = st.source.get(st.block);
    const parts = b ? splitSentences(b.text) : [];
    if (parts.length) {
      st.parts = parts;
      st.lang = b.lang || 'pt';
      lastMark = b.mark || null;
      highlight(true);
      return true;
    }
    st.block++;
  }
  return false;
}

function silence() {
  audio.onended = null;
  audio.pause();
  if (hasWebVoices) synth.cancel();
}

const done = (token) => {
  if (token === st.token && st.playing) advance(1);
};

function speakWeb(text, voice, token) {
  if (!hasWebVoices) return done(token);
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang || LANG_TAG[base(st.lang)] || st.lang;
  u.rate = st.rate;
  u.onend = () => done(token);
  u.onerror = (e) => {
    if (e.error !== 'interrupted' && e.error !== 'canceled') done(token); // pula o trecho problemático
  };
  synth.speak(u);
}

async function speakLocal(text, voiceId, token) {
  const first = !localVoices.find((v) => v.id === voiceId)?.pronta;
  if (first) {
    st.status = 'baixando a voz (só na primeira vez)…';
    renderBar();
  }
  try {
    const url = await localAudio(text, voiceId, nativeRate());
    if (token !== st.token) return;
    if (first) {
      st.status = '';
      loadLocalVoices();
    }
    audio.src = url;
    audio.defaultPlaybackRate = audio.playbackRate = playerRate();
    audio.onended = () => done(token);
    if (!st.playing) return; // pausado enquanto o áudio era gerado
    await audio.play();
    prefetchNext();
  } catch (err) {
    if (token !== st.token || err.name === 'AbortError') return;
    // Sem a voz local: lê esta frase com a voz do navegador
    st.status = `voz local falhou (${err.message}); usando a do navegador`;
    renderBar();
    speakWeb(text, voiceOptions(st.lang).find((o) => o.engine === 'web')?.voice || null, token);
  }
}

function speakCurrent() {
  const token = ++st.token;
  silence();
  if (!st.parts.length && !loadBlock()) return stop();
  const text = st.parts[st.part];
  const v = pickVoice(st.lang);
  st.engine = v.engine;
  if (v.engine === 'local') speakLocal(text, v.id, token);
  else speakWeb(text, v.voice, token);
  updateMedia();
  renderBar();
}

function advance(dir) {
  st.part += dir;
  if (st.part >= st.parts.length) {
    st.block++;
    st.part = 0;
    st.parts = [];
    if (!loadBlock()) return stop();
  }
  if (st.playing) speakCurrent();
  else renderBar();
}

/** Começa a ler uma fonte. Se for a mesma que já está tocando, pausa/continua. */
export function play(source) {
  if (!ttsAvailable) return false;
  if (st.source && st.source.id === source.id) {
    toggle();
    return true;
  }
  st.source = source;
  st.block = 0;
  st.part = 0;
  st.parts = [];
  st.playing = true;
  st.status = '';
  speakCurrent();
  return true;
}

export function toggle() {
  if (!st.source) return;
  st.playing = !st.playing;
  if (st.playing) {
    // Áudio local pausa e continua do ponto exato; voz do navegador repete a frase
    // (pause/resume do Chrome falha com as vozes Google).
    if (st.engine === 'local' && audio.src && audio.paused && !audio.ended && audio.currentTime > 0) {
      const token = st.token;
      audio.onended = () => done(token);
      audio.play().catch(() => speakCurrent());
      renderBar();
    } else speakCurrent();
  } else {
    if (st.engine === 'local') audio.pause();
    else {
      st.token++;
      synth.cancel();
    }
    renderBar();
  }
  updateMedia();
}

export function stop() {
  st.token++;
  silence();
  st.source = null;
  st.playing = false;
  st.parts = [];
  st.status = '';
  lastMark = null;
  highlight();
  updateMedia();
  renderBar();
}

/** Pula para o trecho seguinte/anterior inteiro (parágrafo ou manchete). */
function jump(dir) {
  if (!st.source) return;
  if (dir < 0 && st.part > 0) {
    st.part = 0;
  } else {
    st.block = Math.min(Math.max(0, st.block + dir), st.source.count - 1);
    st.part = 0;
    st.parts = [];
    loadBlock();
  }
  if (st.playing) speakCurrent();
  else renderBar();
}

export const playingId = () => (st.source && st.playing ? st.source.id : null);
export const activeId = () => st.source?.id || null;

let onChange = null;
/** Avisa o app quando o estado muda (para atualizar os botões "Ouvir"). */
export function onPlayerChange(fn) {
  onChange = fn;
}

/* Teclas de mídia do teclado/fone (funcionam com a voz local, que toca como áudio) */
function updateMedia() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  ms.playbackState = st.source ? (st.playing ? 'playing' : 'paused') : 'none';
  if (st.source && window.MediaMetadata) ms.metadata = new MediaMetadata({ title: st.source.title, artist: 'Feira de Notícias' });
}

/* ------------------------------ barra (PLAYER) --------------------------- */

const ICONS = {
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>',
};
const escHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function renderBar() {
  const bar = document.getElementById('player');
  if (!bar) return;
  bar.hidden = !st.source;
  document.body.classList.toggle('has-player', Boolean(st.source));
  onChange?.();
  if (!st.source) return;
  const opts = voiceOptions(st.lang);
  const cur = pickVoice(st.lang);
  const info = [
    st.playing ? 'Lendo' : 'Pausado',
    `trecho ${Math.min(st.block + 1, st.source.count)} de ${st.source.count}`,
    base(st.lang).toUpperCase(),
    st.status,
  ].filter(Boolean);
  bar.innerHTML = `
    <div class="wrap player-in">
      <div class="player-ctrl">
        <button class="btn small ghost" data-p="prev" title="Trecho anterior (Alt+←)">${ICONS.prev}<span class="sr-only">Anterior</span></button>
        <button class="btn small primary" data-p="toggle" title="${st.playing ? 'Pausar' : 'Continuar'} (Alt+P)">${st.playing ? ICONS.pause : ICONS.play}<span class="sr-only">${st.playing ? 'Pausar' : 'Continuar'}</span></button>
        <button class="btn small ghost" data-p="next" title="Próximo trecho (Alt+→)">${ICONS.next}<span class="sr-only">Próximo</span></button>
        <button class="btn small ghost" data-p="stop" title="Parar">${ICONS.stop}<span class="sr-only">Parar</span></button>
      </div>
      <div class="player-info">
        <strong>${escHtml(st.source.title)}</strong>
        <span>${escHtml(info.join(' · '))}</span>
      </div>
      <label class="field"><span class="sr-only">Velocidade</span>
        <select data-p="rate" title="Velocidade">${RATES.map((r) => `<option value="${r}" ${r === st.rate ? 'selected' : ''}>${String(r).replace('.', ',')}×</option>`).join('')}</select>
      </label>
      <label class="field player-voice"><span class="sr-only">Voz</span>
        <select data-p="voice" title="Voz para ${base(st.lang).toUpperCase()}">${
          opts.length
            ? opts.map((o) => `<option value="${escHtml(o.key)}" ${o.key === cur.key ? 'selected' : ''}>${escHtml(o.label)}</option>`).join('')
            : '<option>Voz padrão</option>'
        }</select>
      </label>
      <span class="uid">PLAYER</span>
    </div>`;
}

export function initPlayer() {
  const bar = document.getElementById('player');
  if (!bar) return;
  loadLocalVoices();
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    ({ prev: () => jump(-1), next: () => jump(1), toggle, stop })[b.dataset.p]?.();
  });
  bar.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-p]');
    if (!sel) return;
    if (sel.dataset.p === 'rate') {
      const before = nativeRate();
      st.rate = Number(sel.value);
      pref.set('velocidade', String(st.rate));
      if (st.engine === 'local' && nativeRate() === before) {
        audio.playbackRate = playerRate(); // só o tocador muda: ajusta sem repetir a frase
        prefetchNext();
        return renderBar();
      }
    } else {
      pref.set(`voz:${base(st.lang)}`, sel.value);
    }
    if (st.playing) speakCurrent(); // aplica na hora, repetindo a frase atual
  });
  // Atalhos: Alt+P pausa/continua, Alt+→/← pulam trecho
  document.addEventListener('keydown', (e) => {
    if (!st.source || !e.altKey) return;
    if (e.key === 'p' || e.key === 'P') toggle();
    else if (e.key === 'ArrowRight') jump(1);
    else if (e.key === 'ArrowLeft') jump(-1);
    else return;
    e.preventDefault();
  });
  const ms = navigator.mediaSession;
  if (ms) {
    ms.setActionHandler('play', () => !st.playing && toggle());
    ms.setActionHandler('pause', () => st.playing && toggle());
    ms.setActionHandler('nexttrack', () => jump(1));
    ms.setActionHandler('previoustrack', () => jump(-1));
    ms.setActionHandler('stop', stop);
  }
  addEventListener('beforeunload', () => hasWebVoices && synth.cancel());
}
