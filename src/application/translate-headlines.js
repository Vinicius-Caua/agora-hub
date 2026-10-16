import { needsTranslation } from '../domain/news-item.js';

const BATCH = 10;

/** Traduz título + resumo das notícias estrangeiras ainda sem tradução, em lotes. */
export function createTranslateHeadlines({ news, translator }) {
  async function translateChunk(chunk) {
    const texts = chunk.flatMap((item) => [item.title, item.summary || '']);
    const out = await translator.translate(texts, chunk[0].idioma || 'en');
    chunk.forEach((item, k) => Object.assign(item, { titlePt: out[k * 2], summaryPt: out[k * 2 + 1] }));
  }

  /** `onChunk` é chamado a cada lote pronto. Para no primeiro erro (tenta no próximo ciclo). */
  return async function translateHeadlines(onChunk) {
    if (!translator.enabled) return 0;
    const pending = news.all().filter((item) => needsTranslation(item, translator.target));
    let done = 0;
    for (let i = 0; i < pending.length; i += BATCH) {
      const chunk = pending.slice(i, i + BATCH);
      try {
        await translateChunk(chunk);
      } catch (err) {
        translator.noteError(err.message);
        break;
      }
      done += chunk.length;
      onChunk?.(chunk);
    }
    return done;
  };
}
