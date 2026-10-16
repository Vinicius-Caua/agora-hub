import { compileTerms, matchTerms } from './term-matcher.js';

/**
 * Filtro de conteúdo a partir de config/filtros.json: corta entretenimento, guias de compra
 * e publicidade por trecho da URL ou por termo no título/resumo.
 */
export function createContentFilter({ urlContem = [], termos = [] } = {}) {
  const urls = urlContem.map((u) => u.toLowerCase());
  const terms = compileTerms(termos);

  /** Motivo do bloqueio (para log), ou null se a notícia passa. */
  function blockReason({ link = '', title = '', summary = '' }) {
    const url = link.toLowerCase();
    const hit = urls.find((u) => url.includes(u));
    if (hit) return `url ${hit}`;
    const term = matchTerms(terms, `${title} ${summary}`);
    return term ? `termo "${term}"` : null;
  }

  return { blockReason };
}
