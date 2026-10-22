/** Marcar como lida: só vale para notícias que existem no painel ou nos favoritos. */
export function createReads({ reads, news, favorites, now = Date.now }) {
  const known = (id) => Boolean(news.get(id)) || favorites.has(id);

  return {
    ids: () => reads.ids(),

    /** Marca as conhecidas e devolve quantas foram aceitas. */
    mark(ids) {
      const valid = [...new Set(ids)].filter(known);
      if (valid.length) reads.add(valid, new Date(now()).toISOString());
      return valid.length;
    },

    unmark: (id) => reads.remove(id),
  };
}
