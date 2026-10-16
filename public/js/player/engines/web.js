import { baseLang, hasWebVoices, LANG_TAG } from '../voices.js';

const IGNORED_ERRORS = new Set(['interrupted', 'canceled']);

/** Motor das vozes do navegador (Web Speech API). Pause/resume não é confiável: pausar cancela. */
export function createWebEngine() {
  const synth = window.speechSynthesis;

  function speak({ text, voice, lang, rate, onEnd }) {
    if (!hasWebVoices) return onEnd();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || LANG_TAG[baseLang(lang)] || lang;
    u.rate = rate;
    u.onend = onEnd;
    u.onerror = (e) => !IGNORED_ERRORS.has(e.error) && onEnd(); // pula o trecho problemático
    synth.speak(u);
  }

  return { speak, stop: () => hasWebVoices && synth.cancel() };
}
