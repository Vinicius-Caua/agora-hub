/* =========================================================================
   Leitor em voz alta (Web Speech API do navegador, sem servidor)
   Lê uma "fonte" de trechos: { title, count, get(k) -> { text, lang, mark } }.
   get(k) é chamado na hora de ler cada trecho, então traduções que chegam
   durante a leitura já entram. `mark` é o valor de data-tts do elemento a destacar.
   ========================================================================= */

const synth = window.speechSynthesis;
export const ttsAvailable = Boolean(synth && window.SpeechSynthesisUtterance);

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
};

let voices = [];
const loadVoices = () => (voices = ttsAvailable ? synth.getVoices() : []);
if (ttsAvailable) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', () => {
    loadVoices();
    renderBar();
  });
}

const base = (lang) => (lang || 'pt').slice(0, 2).toLowerCase();
const LANG_TAG = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };

function voicesFor(lang) {
  return voices.filter((v) => base(v.lang) === base(lang));
}

function voiceFor(lang) {
  const list = voicesFor(lang);
  const saved = pref.get(`voz:${base(lang)}`, '');
  return (
    list.find((v) => v.name === saved) ||
    list.find((v) => v.lang === LANG_TAG[base(lang)]) ||
    list.find((v) => /google/i.test(v.name)) ||
    list[0] ||
    null
  );
}

/** Quebra em frases curtas: vozes do Chrome travam em falas longas (~15s). */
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

function speakCurrent() {
  const token = ++st.token;
  synth.cancel();
  if (!st.parts.length && !loadBlock()) return finish();
  const u = new SpeechSynthesisUtterance(st.parts[st.part]);
  const v = voiceFor(st.lang);
  if (v) u.voice = v;
  u.lang = v?.lang || LANG_TAG[base(st.lang)] || st.lang;
  u.rate = st.rate;
  u.onend = () => {
    if (token !== st.token || !st.playing) return;
    advance(1);
  };
  u.onerror = (e) => {
    if (token !== st.token || e.error === 'interrupted' || e.error === 'canceled') return;
    advance(1); // pula o trecho problemático em vez de travar
  };
  synth.speak(u);
  renderBar();
}

function advance(dir) {
  st.part += dir;
  if (st.part >= st.parts.length) {
    st.block++;
    st.part = 0;
    st.parts = [];
    if (!loadBlock()) return finish();
  } else if (st.part < 0) {
    st.block = Math.max(0, st.block - 1);
    st.part = 0;
    st.parts = [];
    loadBlock();
  }
  if (st.playing) speakCurrent();
  else renderBar();
}

function finish() {
  stop();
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
  speakCurrent();
  return true;
}

export function toggle() {
  if (!st.source) return;
  st.playing = !st.playing;
  if (st.playing) speakCurrent(); // retoma a frase atual (pause/resume do Chrome falha com vozes Google)
  else {
    st.token++;
    synth.cancel();
    renderBar();
  }
}

export function stop() {
  st.token++;
  synth.cancel();
  st.source = null;
  st.playing = false;
  st.parts = [];
  lastMark = null;
  highlight();
  renderBar();
  onChange?.();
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
  const vs = voicesFor(st.lang);
  const cur = voiceFor(st.lang);
  bar.innerHTML = `
    <div class="wrap player-in">
      <div class="player-ctrl">
        <button class="btn small ghost" data-p="prev" title="Trecho anterior">${ICONS.prev}<span class="sr-only">Anterior</span></button>
        <button class="btn small primary" data-p="toggle" title="${st.playing ? 'Pausar' : 'Continuar'}">${st.playing ? ICONS.pause : ICONS.play}<span class="sr-only">${st.playing ? 'Pausar' : 'Continuar'}</span></button>
        <button class="btn small ghost" data-p="next" title="Próximo trecho">${ICONS.next}<span class="sr-only">Próximo</span></button>
        <button class="btn small ghost" data-p="stop" title="Parar">${ICONS.stop}<span class="sr-only">Parar</span></button>
      </div>
      <div class="player-info">
        <strong>${escHtml(st.source.title)}</strong>
        <span>${st.playing ? 'Lendo' : 'Pausado'} · trecho ${Math.min(st.block + 1, st.source.count)} de ${st.source.count} · ${escHtml(base(st.lang).toUpperCase())}</span>
      </div>
      <label class="field"><span class="sr-only">Velocidade</span>
        <select data-p="rate" title="Velocidade">${RATES.map((r) => `<option value="${r}" ${r === st.rate ? 'selected' : ''}>${String(r).replace('.', ',')}×</option>`).join('')}</select>
      </label>
      <label class="field player-voice"><span class="sr-only">Voz</span>
        <select data-p="voice" title="Voz para ${base(st.lang).toUpperCase()}">${
          vs.length
            ? vs.map((v) => `<option value="${escHtml(v.name)}" ${v === cur ? 'selected' : ''}>${escHtml(v.name)}</option>`).join('')
            : '<option>Voz padrão</option>'
        }</select>
      </label>
      <span class="uid">PLAYER</span>
    </div>`;
}

export function initPlayer() {
  const bar = document.getElementById('player');
  if (!bar) return;
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    ({ prev: () => jump(-1), next: () => jump(1), toggle, stop })[b.dataset.p]?.();
  });
  bar.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-p]');
    if (!sel) return;
    if (sel.dataset.p === 'rate') {
      st.rate = Number(sel.value);
      pref.set('velocidade', String(st.rate));
    } else {
      pref.set(`voz:${base(st.lang)}`, sel.value);
    }
    if (st.playing) speakCurrent(); // aplica na hora, repetindo a frase atual
  });
  // Atalhos: espaço não (conflita com rolagem); Alt+P pausa/continua, Alt+→/← pulam
  document.addEventListener('keydown', (e) => {
    if (!st.source || !e.altKey) return;
    if (e.key === 'p' || e.key === 'P') toggle();
    else if (e.key === 'ArrowRight') jump(1);
    else if (e.key === 'ArrowLeft') jump(-1);
    else return;
    e.preventDefault();
  });
  addEventListener('beforeunload', () => synth?.cancel());
}
