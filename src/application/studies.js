/**
 * Feira de Estudos, "Em alta": lista o que a coleta de estudos guardou (store próprio,
 * separado das notícias) e limpa os resumos que só têm o rodapé do agregador.
 */
import { needsTranslation } from '../domain/news-item.js';

const HOUR = 3600000;

/** Rodapés sem conteúdo: Reddit ("submitted by /u/x [link] [comments]") e Hacker News ("Comments"). */
const NOISE = [/\s*submitted by\s+\/u\/\S+\s*(\[link\])?\s*(\[(comments|comentários)\])?\s*$/i, /^\s*(article url:.*)?\s*comments( url:.*)?\s*$/i];

export const cleanSummary = (summary = '') => NOISE.reduce((s, re) => s.replace(re, ''), summary).trim();

export function createStudies({ repo, collect, translateHeadlines = async () => 0, translator = { enabled: false }, onStart = () => {}, intervalMin = 30, readSources = () => [], retentionDays, now = Date.now, log = console.log }) {
  let current = null; // coleta (e disparo da tradução) em andamento
  let startedAt = null;
  let translating = false;

  function list() {
    const since = now() - retentionDays * 24 * HOUR;
    return repo
      .all()
      .filter((item) => Date.parse(item.publishedAt) >= since)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((item) => ({ ...item, summary: cleanSummary(item.summary) }));
  }

  /** Fontes com o status da última coleta (para o painel de fontes da feira). */
  const sources = () => readSources().map(({ id, nome, area, url }) => ({ id, nome, area, url, status: repo.sourceStatus(id), kept: repo.all().filter((i) => i.sourceId === id).length }));

  const pendingTranslation = () => (translator.enabled ? repo.all().filter((item) => needsTranslation(item, translator.target)).length : 0);

  const meta = () => ({
    lastFetchAt: repo.meta().lastFetchAt,
    fetching: Boolean(current) || collect.isRunning(),
    startedAt,
    translating,
    pendingTranslation: pendingTranslation(),
    retentionDays,
    intervalMin,
    fontes: sources(),
  });

  /** Traduz em lotes, em segundo plano; cada lote pronto é salvo e aparece no próximo feed. Um ciclo por vez. */
  async function translatePending() {
    if (translating || !translator.enabled) return 0;
    translating = true;
    try {
      const done = await translateHeadlines(() => repo.save());
      if (done) log(`[estudos] ${done} itens traduzidos`);
      return done;
    } catch (err) {
      log(`[estudos] tradução falhou: ${err.message}`);
      return 0;
    } finally {
      translating = false;
    }
  }

  async function collectAndTranslate(reason) {
    onStart(reason);
    startedAt = new Date(now()).toISOString();
    try {
      const fresh = await collect.run();
      log(`[estudos] coleta (${reason}): ${fresh.length} novos`);
      return fresh;
    } catch (err) {
      log(`[estudos] coleta (${reason}) falhou: ${err.message}`);
      return [];
    } finally {
      translatePending(); // sem await: o feed não espera a tradução
    }
  }

  /** Coleta e espera. Chamadas simultâneas reaproveitam a mesma execução. */
  function refresh(reason) {
    current ||= collectAndTranslate(reason).finally(() => (current = null));
    return current;
  }

  /** Dispara a coleta em segundo plano (nunca uma segunda) e devolve o estado na hora. */
  function start(reason) {
    refresh(reason);
    return meta();
  }

  function find(id) {
    const item = repo.get(id);
    return item && { ...item, summary: cleanSummary(item.summary) };
  }

  return { feed: () => ({ items: list(), meta: meta() }), refresh, start, translatePending, find };
}
