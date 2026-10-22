/* Leituras derivadas do estado (funções puras: não mudam nada). */
import { matchesQuery } from '../lib/search.js';
import { AREAS, TAB_SIGLA } from './constants.js';

const HOUR = 3600000;

export const isForeign = (item) => Boolean(item.idioma) && item.idioma !== 'pt';
export const langTag = (item) => (item.idioma || 'en').toUpperCase();

/** Título/resumo no idioma pedido ('pt' = tradução, se houver). */
const translatedOr = (item, lang, translated, original) => (lang === 'pt' && isForeign(item) && translated) || original;
export const displayTitle = (item, lang = 'pt') => translatedOr(item, lang, item.titlePt, item.title);
export const displaySummary = (item, lang = 'pt') => translatedOr(item, lang, item.summaryPt, item.summary);

/** Idioma de leitura de uma notícia: o do texto traduzido, se está traduzido, senão o original. */
export const spokenLang = (item, translated) => (translated || !isForeign(item) ? 'pt' : item.idioma);

export const sectionKeyOfItem = (state, item) => (state.tab === 'favoritos' ? 'favoritos' : `${item.regiao}-${item.area}`);

export const findItem = (state, id) => state.items.find((i) => i.id === id) || state.favItems.find((i) => i.id === id);

const searchableText = (item) => `${item.title} ${item.summary} ${item.titlePt || ''} ${item.summaryPt || ''} ${item.source}`;

/** A notícia passa pelos filtros da barra (período, fonte, tags, busca)? */
export function passFilters(filters, item, now = Date.now()) {
  const checks = [
    () => Date.parse(item.publishedAt) >= now - filters.hours * HOUR,
    () => !filters.source || item.source === filters.source,
    () => !filters.tags.size || item.tags.some((t) => filters.tags.has(t)),
    () => !filters.q || matchesQuery(searchableText(item), filters.q),
  ];
  return checks.every((check) => check());
}

export const filtersActive = ({ q, source, tags, hours }) => Boolean(q || source || tags.size || hours !== 24);

/** Lida e escondida pelo "Esconder lidas" (as abertas nesta visita continuam aparecendo). */
export const isHiddenRead = (state, item) => state.hideRead && state.readIds.has(item.id) && !state.keepVisible.has(item.id);

export const unreadCount = (state, list) => list.filter((i) => !state.readIds.has(i.id)).length;

export const countByRegion = (state, regiao) =>
  state.items.filter((i) => i.regiao === regiao && passFilters(state.filters, i) && !isHiddenRead(state, i)).length;

function favoritesSection(state) {
  // Favoritos não vencem: o período não conta; com busca ativa, valem os demais filtros
  const now = new Date().toISOString();
  const list = state.favItems.filter((i) => !state.filters.q || passFilters(state.filters, { ...i, publishedAt: now }));
  return [
    {
      key: 'favoritos',
      area: 'favoritos',
      title: 'Favoritos',
      uidPrefix: 'FAV',
      list,
      emptyMsg: 'Nenhum favorito ainda. Use o botão “Favoritar” em qualquer notícia.',
    },
  ];
}

function regionSections(state) {
  const sigla = TAB_SIGLA[state.tab];
  const pool = state.items.filter((i) => i.regiao === state.tab && passFilters(state.filters, i));
  const emptyMsg = filtersActive(state.filters) ? 'Nada com esses filtros.' : 'Sem notícias nesta seção ainda. Clique em Atualizar.';
  return AREAS.map((a) => {
    const all = pool.filter((i) => i.areas.includes(a.id));
    return {
      key: `${state.tab}-${a.id}`,
      area: a.id,
      title: a.nome,
      uidPrefix: `${sigla}-${a.sigla}`,
      list: all.filter((i) => !isHiddenRead(state, i)),
      emptyMsg: all.length ? 'Tudo lido por aqui. Desligue “Esconder lidas” para ver de novo.' : emptyMsg,
    };
  });
}

/** Seções da aba atual, cada uma com sua lista já filtrada. */
export const sectionLists = (state) => (state.tab === 'favoritos' ? favoritesSection(state) : regionSections(state));

/** Últimas 30 notícias de todas as fontes (lista "Ao vivo"). */
export const liveItems = (state) => [...state.items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 30);

/** Ordena fontes com erro primeiro. */
export const sourcesByHealth = (sources) => [...sources].sort((a, b) => Number(Boolean(a.status?.ok)) - Number(Boolean(b.status?.ok)));

export const sourceNames = (sources) => [...new Set(sources.map((s) => s.nome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/** Tags do card: combinadas primeiro, no máximo 4. */
export const cardTags = (tagMap, item) =>
  item.tags
    .map((id) => tagMap[id])
    .filter(Boolean)
    .sort((a, b) => Number(Boolean(b.combinada)) - Number(Boolean(a.combinada)))
    .slice(0, 4);

/** Blocos da matéria no idioma do leitor; durante a tradução, o que falta aparece no original. */
export function readerBlocks(article, lang) {
  if (lang !== 'pt') return article.blocks;
  if (article.blocksPt) return article.blocksPt;
  const partial = article.blocksPtPartial || [];
  return [...partial, ...article.blocks.slice(partial.length)];
}
