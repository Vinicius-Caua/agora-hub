import { addTranslatedBlocks, translatedCount } from '../domain/article.js';

const BATCH = 10;

/**
 * Traduz a matéria em partes: `upto` diz até qual bloco traduzir agora, assim o leitor
 * mostra os primeiros parágrafos em poucos segundos. Uma tradução por vez para cada matéria.
 */
export function createTranslateArticle({ readArticle, articles, translator }) {
  const queues = new Map(); // id -> última tradução pedida

  async function translateUpTo(item, upto) {
    let article = await readArticle(item);
    if (article.blocksPt) return article;
    const end = Math.min(upto, article.blocks.length);
    for (let start = translatedCount(article); start < end; start += BATCH) {
      const slice = article.blocks.slice(start, Math.min(start + BATCH, end));
      const out = await translator.translate(slice.map((b) => b.text), item.idioma || 'en');
      article = addTranslatedBlocks(article, slice.map((b, k) => ({ ...b, text: out[k] })), item.titlePt);
    }
    if (end >= article.blocks.length && !article.blocksPt) article = addTranslatedBlocks(article, [], item.titlePt);
    articles.write(article);
    return article;
  }

  return function translateArticle(item, { upto = Infinity } = {}) {
    const previous = queues.get(item.id) || Promise.resolve();
    const job = previous.catch(() => {}).then(() => translateUpTo(item, upto));
    queues.set(item.id, job);
    job.finally(() => queues.get(item.id) === job && queues.delete(item.id)).catch(() => {});
    return job;
  };
}
