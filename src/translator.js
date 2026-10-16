import { config } from './config.js';

/**
 * Tradução via LibreTranslate (container "translate" do docker-compose).
 * No primeiro start o LibreTranslate baixa os modelos e pode levar alguns minutos;
 * enquanto isso as notícias aparecem no idioma original e são traduzidas depois.
 */
export const translationEnabled = Boolean(config.ltUrl);

let lastError = null;
let ready = false;

export function translatorStatus() {
  return { enabled: translationEnabled, ready, lastError };
}

export async function translateBatch(texts, source = 'en') {
  if (!translationEnabled) throw new Error('Tradução desligada (LT_URL vazio)');
  const clean = texts.map((t) => t || '');
  const res = await fetch(`${config.ltUrl}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      q: clean,
      source,
      target: config.ltTarget,
      format: 'text',
      ...(config.ltApiKey ? { api_key: config.ltApiKey } : {}),
    }),
  });
  if (!res.ok) {
    const msg = `LibreTranslate HTTP ${res.status}`;
    lastError = msg;
    ready = false;
    throw new Error(msg);
  }
  const data = await res.json();
  const out = Array.isArray(data.translatedText) ? data.translatedText : [data.translatedText];
  ready = true;
  lastError = null;
  return out;
}

/** Traduz título + resumo das notícias globais ainda sem tradução. Retorna quantas traduziu. */
export async function translatePending(items, onDone) {
  if (!translationEnabled) return 0;
  const pending = items.filter((i) => i.idioma !== config.ltTarget && !i.titlePt && !i.translateFailed);
  let done = 0;
  for (let i = 0; i < pending.length; i += 10) {
    const chunk = pending.slice(i, i + 10);
    const texts = chunk.flatMap((it) => [it.title, it.summary || '']);
    try {
      const out = await translateBatch(texts, chunk[0].idioma || 'en');
      chunk.forEach((it, k) => {
        it.titlePt = out[k * 2];
        it.summaryPt = out[k * 2 + 1];
      });
      done += chunk.length;
      onDone?.(chunk);
    } catch (err) {
      lastError = err.message;
      break; // tenta de novo no próximo ciclo
    }
  }
  return done;
}
