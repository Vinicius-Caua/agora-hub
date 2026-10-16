/** Favoritos: cópia completa da notícia + texto da matéria guardado para sobreviver à limpeza. */
export function createFavorites({ favorites, news, articles, readArticle, now = Date.now }) {
  const newestFirst = (a, b) => b.savedAt.localeCompare(a.savedAt);

  return {
    list: () => favorites.list().sort(newestFirst).map((f) => ({ ...f.item, savedAt: f.savedAt })),
    ids: () => favorites.ids(),

    /** false se a notícia não existe. Baixa o texto completo em segundo plano. */
    add(id) {
      const item = news.get(id);
      if (!item && !favorites.has(id)) return false;
      if (!favorites.has(id)) favorites.add(item, new Date(now()).toISOString());
      if (item && !articles.read(id)) readArticle(item).catch(() => {});
      return true;
    },

    remove: (id) => favorites.remove(id),
  };
}
