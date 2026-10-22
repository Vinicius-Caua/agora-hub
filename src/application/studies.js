/**
 * Feira de Estudos, "Em alta": lista o que a coleta de estudos guardou (store próprio,
 * separado das notícias) e limpa os resumos que só têm o rodapé do agregador.
 */
const HOUR = 3600000;

/** Rodapés sem conteúdo: Reddit ("submitted by /u/x [link] [comments]") e Hacker News ("Comments"). */
const NOISE = [/\s*submitted by\s+\/u\/\S+\s*(\[link\])?\s*(\[(comments|comentários)\])?\s*$/i, /^\s*(article url:.*)?\s*comments( url:.*)?\s*$/i];

export const cleanSummary = (summary = '') => NOISE.reduce((s, re) => s.replace(re, ''), summary).trim();

export function createStudies({ repo, collect, readSources = () => [], retentionDays, now = Date.now, log = console.log }) {
  function list() {
    const since = now() - retentionDays * 24 * HOUR;
    return repo
      .all()
      .filter((item) => Date.parse(item.publishedAt) >= since)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((item) => ({ ...item, summary: cleanSummary(item.summary) }));
  }

  /** Fontes com o status da última coleta (para o painel de fontes da feira). */
  const sources = () => readSources().map(({ id, nome, area, url }) => ({ id, nome, area, url, status: repo.sourceStatus(id) }));

  const meta = () => ({ lastFetchAt: repo.meta().lastFetchAt, fetching: collect.isRunning(), retentionDays, fontes: sources() });

  async function refresh(reason) {
    try {
      const fresh = await collect.run();
      log(`[estudos] coleta (${reason}): ${fresh.length} novos`);
      return fresh;
    } catch (err) {
      log(`[estudos] coleta (${reason}) falhou: ${err.message}`);
      return [];
    }
  }

  function find(id) {
    const item = repo.get(id);
    return item && { ...item, summary: cleanSummary(item.summary) };
  }

  return { feed: () => ({ items: list(), meta: meta() }), refresh, find };
}
