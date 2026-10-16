import { createArticle } from '../domain/article.js';

/** Matéria completa: do cache em disco ou extraída da página na hora (e guardada). */
export function createReadArticle({ articles, extractor, now = Date.now }) {
  return async function readArticle(item, { force = false } = {}) {
    const cached = force ? null : articles.read(item.id);
    if (cached) return cached;
    const { page, blocks } = await extractor.extract(item.link);
    const article = createArticle({ item, page, blocks, now: now() });
    articles.write(article);
    return article;
  };
}
