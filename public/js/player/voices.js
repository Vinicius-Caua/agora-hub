import { prefs } from '../core/prefs.js';

const synth = window.speechSynthesis;
export const hasWebVoices = Boolean(synth && window.SpeechSynthesisUtterance);

export const baseLang = (lang) => (lang || 'pt').slice(0, 2).toLowerCase();
export const LANG_TAG = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };

const localOption = (v) => ({ key: `local:${v.id}`, engine: 'local', id: v.id, label: `${v.nome} · local${v.pronta ? '' : ' (baixa no 1º uso)'}` });
const webOption = (v) => ({ key: `web:${v.name}`, engine: 'web', voice: v, label: `${v.name} · ${v.localService ? 'navegador' : 'online'}` });
const FALLBACK = { key: 'web:', engine: 'web', voice: null };

/**
 * Catálogo de vozes: locais (Piper, via /api/voz) primeiro, depois as do navegador.
 * A escolha por idioma fica salva em "feira:leitor:voz:<idioma>".
 */
export function createVoices({ onChange }) {
  let web = [];
  let local = [];

  const loadWeb = () => (web = hasWebVoices ? synth.getVoices() : []);
  loadWeb();
  synth?.addEventListener?.('voiceschanged', () => {
    loadWeb();
    onChange();
  });

  async function loadLocal() {
    local = await fetch('/api/voz/vozes')
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []);
    onChange();
  }

  const sameLang = (lang) => (v) => baseLang(v.lang) === baseLang(lang);

  function options(lang) {
    return [...local.filter(sameLang(lang)).map(localOption), ...web.filter(sameLang(lang)).map(webOption)];
  }

  function pick(lang) {
    const opts = options(lang);
    const saved = prefs.get(`leitor:voz:${baseLang(lang)}`, '');
    return (
      opts.find((o) => o.key === saved) ||
      opts.find((o) => o.engine === 'local') ||
      opts.find((o) => o.engine === 'web' && o.voice.lang === LANG_TAG[baseLang(lang)]) ||
      opts[0] ||
      FALLBACK
    );
  }

  return {
    loadLocal,
    options,
    pick,
    webFallback: (lang) => options(lang).find((o) => o.engine === 'web')?.voice || null,
    isReady: (id) => Boolean(local.find((v) => v.id === id)?.pronta),
    save: (lang, key) => prefs.set(`leitor:voz:${baseLang(lang)}`, key),
  };
}
