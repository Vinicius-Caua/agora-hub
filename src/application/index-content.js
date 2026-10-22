/**
 * Alimenta a busca única com Radar, lições e notícias (upsert por ref).
 * Efeito colateral: nunca lança, para não atrapalhar a coleta nem a geração da lição.
 */
export function createIndexContent({ index, log = console.log }) {
  const safely = (what, work) => {
    try {
      work();
    } catch (err) {
      log(`[biblioteca] indexação de ${what} falhou: ${err.message}`);
    }
  };

  const fromItem = (item) => ({
    ref: item.id,
    titulo: [item.titlePt, item.title].filter(Boolean).join(' · '),
    texto: [item.summaryPt, item.summary, item.source].filter(Boolean).join(' '),
  });

  const items = (kind) => (list) => list?.length && safely(kind, () => index.indexItems(kind, list.map(fromItem)));

  const licao = (saved) =>
    saved &&
    safely('lição', () => {
      const l = saved.licao || {};
      const texto = [l.conceito, l.porQueImporta, ...(l.passos || []), saved.item?.source].filter((t) => typeof t === 'string').join(' ');
      index.indexItems('licoes', [{ ref: saved.id, titulo: l.titulo || saved.item?.title || '', texto }]);
    });

  return { radar: items('radar'), noticias: items('noticias'), licao };
}
