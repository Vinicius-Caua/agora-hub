import { isExpired } from '../domain/news-item.js';

const DAY = 86400000;

/**
 * Tira do painel as notícias vencidas (e as que `shouldDrop` apontar), apagando o texto
 * salvo delas e a marca de lida, exceto de favoritos. Devolve quantas saíram.
 * `onPruned(ids)` avisa quem mais guarda cópia (o índice da busca).
 */
export function createPruneNews({ news, favorites, articles, reads, retentionDays, now = Date.now, onPruned = () => {} }) {
  return function pruneNews(shouldDrop = () => false) {
    const cutoff = now() - retentionDays * DAY;
    const doomed = news.all().filter((item) => isExpired(item, cutoff) || shouldDrop(item));
    for (const item of doomed) {
      news.remove(item.id);
      if (favorites.has(item.id)) continue;
      articles.remove(item.id);
      reads.remove(item.id);
    }
    if (!doomed.length) return 0;
    news.save();
    onPruned(doomed.map((item) => item.id));
    return doomed.length;
  };
}
