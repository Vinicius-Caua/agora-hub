const CHUNK = 200;
const tick = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Alimenta a busca única com Radar, lições e notícias (upsert por ref).
 * Radar e notícias entram em lotes, sempre depois do tique atual: a coleta publica as novas antes.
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

  async function inChunks(kind, list) {
    for (let i = 0; i < list.length; i += CHUNK) {
      await tick();
      const chunk = list.slice(i, i + CHUNK);
      safely(kind, () => index.indexItems(kind, chunk.map(fromItem)));
    }
  }

  const items = (kind) => async (list) => {
    if (!list?.length) return;
    await inChunks(kind, list);
  };

  /** Tira do índice o que a retenção apagou. */
  const remove = (kind) => (ids) => ids?.length && safely(kind, () => index.removeItems(kind, ids));

  /** No início: tira o que saiu do repositório e indexa só o que ainda não está no índice. */
  async function sync(kind, all) {
    await tick();
    let indexed = new Set();
    safely(kind, () => {
      indexed = new Set(index.refs(kind));
    });
    const ids = new Set(all.map((it) => it.id));
    const gone = [...indexed].filter((ref) => !ids.has(ref));
    if (gone.length) safely(kind, () => index.removeItems(kind, gone));
    await inChunks(kind, all.filter((it) => !indexed.has(it.id)));
  }

  const licao = (saved) =>
    saved &&
    safely('lição', () => {
      const l = saved.licao || {};
      const texto = [l.conceito, l.porQueImporta, ...(l.passos || []), saved.item?.source].filter((t) => typeof t === 'string').join(' ');
      index.indexItems('licoes', [{ ref: saved.id, titulo: l.titulo || saved.item?.title || '', texto }]);
    });

  return { radar: items('radar'), noticias: items('noticias'), licao, sync, removeRadar: remove('radar'), removeNoticias: remove('noticias') };
}
