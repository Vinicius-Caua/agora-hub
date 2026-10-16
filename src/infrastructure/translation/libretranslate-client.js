/**
 * Tradução via LibreTranslate (container "translate" do docker-compose).
 * No primeiro start ele baixa os modelos; até lá as notícias ficam no original
 * e são traduzidas depois. Guarda o último estado para o painel mostrar.
 */
export function createLibreTranslate({ url, apiKey, target }) {
  const enabled = Boolean(url);
  const state = { ready: false, lastError: null };

  const fail = (message) => {
    Object.assign(state, { ready: false, lastError: message });
    throw new Error(message);
  };

  async function translate(texts, source = 'en') {
    if (!enabled) throw new Error('Tradução desligada (LT_URL vazio)');
    const res = await fetch(`${url}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(120000),
      body: JSON.stringify({ q: texts.map((t) => t || ''), source, target, format: 'text', ...(apiKey ? { api_key: apiKey } : {}) }),
    });
    if (!res.ok) fail(`LibreTranslate HTTP ${res.status}`);
    const { translatedText } = await res.json();
    Object.assign(state, { ready: true, lastError: null });
    return Array.isArray(translatedText) ? translatedText : [translatedText];
  }

  return {
    enabled,
    target,
    translate,
    status: () => ({ enabled, ...state }),
    noteError: (message) => (state.lastError = message),
  };
}
