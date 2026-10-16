/* Botões "Ouvir": monta a fonte de trechos que o player vai ler. */
import { play } from '../player/player.js';
import { readerLang, sectionLang } from '../state/language.js';
import { displaySummary, findItem, isForeign, sectionLists, spokenLang } from '../state/selectors.js';
import { state } from '../state/state.js';

/** Trecho traduzido da matéria (completo ou já pronto na tradução em andamento). */
const translatedBlock = (article, i) => article.blocksPt?.[i] || article.blocksPtPartial?.[i];

/**
 * Matéria aberta, no idioma que está na tela. Lida trecho a trecho na hora de falar,
 * então partes traduzidas durante a leitura já saem em português.
 */
function articleSource(item, key) {
  const id = item.id;
  const translating = () => readerLang(item, key) === 'pt' && isForeign(item);
  const titlePart = () => {
    const tr = translating() && item.titlePt;
    return { text: tr || item.title, lang: spokenLang(item, tr), mark: `art|${key}|${id}|t` };
  };
  const blockPart = (i) => {
    const article = state.articles.get(id);
    const tr = translating() && translatedBlock(article, i);
    return { text: (tr || article.blocks[i]).text, lang: spokenLang(item, tr), mark: `art|${key}|${id}|${i}` };
  };
  return {
    id: `art|${key}|${id}`,
    title: translating() && item.titlePt ? item.titlePt : item.title,
    get count() {
      return 1 + (state.articles.get(id)?.blocks?.length || 0);
    },
    get: (k) => (k === 0 ? titlePart() : blockPart(k - 1)),
  };
}

/** Manchetes (título + resumo) de uma seção, na ordem da tela. */
function sectionSource(section) {
  const { key, list } = section;
  return {
    id: `sec|${key}`,
    title: `${section.title} · ${section.uidPrefix}`,
    count: list.length,
    get(k) {
      const item = list[k];
      const tr = sectionLang(key) === 'pt' && isForeign(item) && item.titlePt;
      const summary = displaySummary(item, tr ? 'pt' : 'orig');
      return { text: `${tr || item.title}. ${summary || ''}`, lang: spokenLang(item, tr), mark: `sec|${key}|${item.id}` };
    },
  };
}

export function useListen() {
  return {
    article(id, key) {
      const item = findItem(state, id);
      if (item && state.articles.get(id)?.blocks) play(articleSource(item, key));
    },
    section(key) {
      const section = sectionLists(state).find((s) => s.key === key);
      if (section?.list.length) play(sectionSource(section));
    },
  };
}
