import { createContentFilter } from '../domain/content-filter.js';
import { createNewsItem, findDuplicateIds, hasStaleLink, isExpired, mergeNewsItem, titleKey } from '../domain/news-item.js';
import { createTagger } from '../domain/tagger.js';
import { pool } from '../shared/pool.js';

const DAY = 86400000;
const errorMessage = (err) => (err.name === 'TimeoutError' ? 'Tempo esgotado' : err.message);

/**
 * Coleta todas as fontes. Chamadas simultâneas reaproveitam a mesma execução.
 * As regras (tags e filtros) são relidas a cada coleta, então editar config/ vale na hora.
 */
export function createCollectNews({ news, feeds, configFiles, pruneNews, retentionDays, concurrency, now = Date.now, log = console.log }) {
  let running = null;

  const loadRules = () => ({
    tagger: createTagger(configFiles.readTags()),
    filter: createContentFilter(configFiles.readFilters()),
  });

  /** Remove o que passou a ser filtrado, duplicado ou salvo com link antigo (volta com o link certo). */
  function cleanup({ filter }) {
    const dups = findDuplicateIds(news.all());
    const removed = pruneNews((item) => dups.has(item.id) || Boolean(filter.blockReason(item)) || hasStaleLink(item));
    if (removed) log(`[limpeza] ${removed} notícias removidas (antigas ou filtradas)`);
  }

  /** O que fazer com cada item do feed. */
  function outcomeOf(item, rules, index, cutoff) {
    if (!item) return 'invalid';
    if (rules.filter.blockReason(item)) return 'blocked';
    if (news.get(item.id)) return 'known';
    if (isExpired(item, cutoff)) return 'old';
    if (index.has(titleKey(item))) return 'duplicate';
    return 'new';
  }

  function ingest(entries, fonte, rules, index) {
    const at = now();
    const cutoff = at - retentionDays * DAY;
    const fresh = [];
    let blocked = 0;
    for (const entry of entries) {
      const item = createNewsItem(entry, fonte, { now: at, classify: rules.tagger.classify });
      const outcome = outcomeOf(item, rules, index, cutoff);
      if (outcome === 'blocked') blocked++;
      if (outcome === 'known') news.put(mergeNewsItem(news.get(item.id), item));
      if (outcome === 'new') {
        index.set(titleKey(item), item.id);
        news.put(item);
        fresh.push(item);
      }
    }
    return { fresh, blocked };
  }

  /** Lê o feed da fonte; se falhar, tenta os endereços de `alternativas` na ordem (o último erro vale). */
  async function readWithFallback(fonte) {
    const [first, ...rest] = [fonte.url, ...(fonte.alternativas || [])];
    return rest.reduce((attempt, url) => attempt.catch(() => feeds.read(url, fonte)), feeds.read(first, fonte));
  }

  /**
   * Limite de pedidos (429) com espera conhecida: guarda a hora em que a fonte libera
   * (o ritmo por fonte do Radar só tenta depois dela). Sem limite, apaga a de antes
   * (undefined some no JSON); quem nunca foi limitado não ganha o campo.
   */
  function retryPatch(id, err) {
    if (err?.retryAfterSec) return { retryAt: new Date(now() + err.retryAfterSec * 1000).toISOString() };
    return news.sourceStatus(id)?.retryAt ? { retryAt: undefined } : {};
  }

  async function collectSource(fonte, rules, index) {
    const started = now();
    const timing = () => ({ lastFetchAt: new Date().toISOString(), ms: now() - started });
    try {
      const entries = await readWithFallback(fonte);
      const { fresh, blocked } = ingest(entries, fonte, rules, index);
      news.setSourceStatus(fonte.id, { ok: true, error: null, count: entries.length, blocked, ...retryPatch(fonte.id), ...timing() });
      return fresh;
    } catch (err) {
      news.setSourceStatus(fonte.id, { ok: false, error: errorMessage(err), ...retryPatch(fonte.id, err), ...timing() });
      return [];
    }
  }

  /** `selected`: só estas fontes (ritmo por fonte do Radar); sem ela, todas. */
  async function collect(selected) {
    const rules = loadRules();
    cleanup(rules);
    const fontes = configFiles.readSources();
    news.forgetSourcesExcept(fontes.map((f) => f.id));
    const index = new Map(news.all().map((item) => [titleKey(item), item.id]));
    const results = await pool(selected ?? fontes, concurrency, (fonte) => collectSource(fonte, rules, index));
    news.updateMeta({ lastFetchAt: new Date(now()).toISOString() });
    news.save();
    return results.flat().filter((r) => r?.id);
  }

  return {
    run(selected) {
      running ||= collect(selected).finally(() => (running = null));
      return running;
    },
    isRunning: () => Boolean(running),
    tagList: () => loadRules().tagger.list(),
  };
}
