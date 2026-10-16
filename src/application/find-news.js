/** Notícia pelo id: entre as recentes ou nos favoritos (que sobrevivem à limpeza). */
export const createFindNews = ({ news, favorites }) => (id) => news.get(id) || favorites.item(id);
