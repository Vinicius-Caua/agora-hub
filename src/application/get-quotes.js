import { createQuote, failedQuote } from '../domain/quote.js';
import { pool } from '../shared/pool.js';

/**
 * Cotações da lista em config/cotacoes.json, guardadas por `ttlMs` para não consultar
 * o provedor a cada painel aberto. Pedidos simultâneos reaproveitam a mesma consulta.
 */
export function createGetQuotes({ configFiles, market, ttlMs, concurrency = 4, now = Date.now }) {
  let cache = null;
  let running = null;

  async function fetchAll() {
    const defs = configFiles.readQuotes();
    const results = await pool(defs, concurrency, (def) => market.quote(def.simbolo));
    const quotes = defs.map((def, i) => (results[i].error ? failedQuote(def, results[i].error.message) : createQuote(def, results[i])));
    cache = { at: now(), quotes };
    return quotes;
  }

  return async function getQuotes() {
    if (!market.enabled) return [];
    if (cache && now() - cache.at < ttlMs) return cache.quotes;
    running ??= fetchAll().finally(() => (running = null));
    return running;
  };
}
