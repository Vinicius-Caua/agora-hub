import { nativeRate, playerRate } from '../speed.js';

const CACHE_MAX = 40;

/**
 * Motor da voz local (Piper): pede o áudio de cada frase ao servidor e toca num <audio>.
 * Guarda as últimas falas em cache e permite pausar/continuar do ponto exato.
 */
export function createLocalEngine() {
  const audio = new Audio();
  audio.preservesPitch = true; // acelera sem deixar a voz fina
  const cache = new Map(); // chave -> Promise<objectURL>

  function evictOldest() {
    const [key, url] = cache.entries().next().value;
    cache.delete(key);
    url.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  }

  async function synthesize(text, voiceId, speed) {
    const res = await fetch('/api/voz/falar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: text, voz: voiceId, velocidade: speed }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
    return URL.createObjectURL(await res.blob());
  }

  function audioUrl(text, voiceId, rate) {
    const speed = nativeRate(rate);
    const key = `${voiceId}|${speed}|${text}`;
    if (!cache.has(key)) {
      const job = synthesize(text, voiceId, speed);
      job.catch(() => cache.delete(key));
      cache.set(key, job);
      if (cache.size > CACHE_MAX) evictOldest();
    }
    return cache.get(key);
  }

  /** Carrega a frase; toca se `shouldPlay()` ainda for verdade quando o áudio chegar. */
  async function speak({ text, voiceId, rate, onEnd, isCurrent, shouldPlay }) {
    const url = await audioUrl(text, voiceId, rate);
    if (!isCurrent()) return;
    audio.src = url;
    audio.defaultPlaybackRate = audio.playbackRate = playerRate(rate);
    audio.onended = onEnd;
    if (shouldPlay()) await audio.play();
  }

  return {
    speak,
    prefetch: (text, voiceId, rate) => audioUrl(text, voiceId, rate).catch(() => {}),
    canResume: () => Boolean(audio.src) && audio.paused && !audio.ended && audio.currentTime > 0,
    resume(onEnd) {
      audio.onended = onEnd;
      return audio.play();
    },
    pause: () => audio.pause(),
    setRate: (rate) => (audio.playbackRate = playerRate(rate)),
    stop() {
      audio.onended = null;
      audio.pause();
    },
  };
}
