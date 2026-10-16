import { countWords } from './text.js';

/** Abaixo disso o texto costuma ser só o trecho que o paywall libera. */
const PARTIAL_WORDS = 120;

/** Matéria pronta para o leitor a partir dos blocos extraídos da página. */
export function createArticle({ item, page, blocks, now }) {
  const words = countWords(blocks);
  return {
    id: item.id,
    url: page.url,
    title: page.title || item.title,
    byline: page.byline || null,
    siteName: page.siteName || item.source,
    blocks,
    words,
    fetchedAt: new Date(now).toISOString(),
    partial: words < PARTIAL_WORDS,
  };
}

/** Quantos blocos já estão traduzidos (completa ou em andamento). */
export const translatedCount = (article) => article.blocksPt?.length ?? article.blocksPtPartial?.length ?? 0;

/** Junta novos blocos traduzidos; quando cobre a matéria toda, vira blocksPt. */
export function addTranslatedBlocks(article, translated, titlePt) {
  const done = [...(article.blocksPtPartial || []), ...translated];
  const { blocksPtPartial: _previous, ...rest } = article;
  if (done.length < article.blocks.length) return { ...rest, blocksPtPartial: done };
  return { ...rest, blocksPt: done, titlePt: titlePt || null };
}
