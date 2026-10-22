/**
 * Cotações pelo endpoint público de gráficos do Yahoo Finance (sem chave).
 * Devolve preço atual e fechamento anterior; a variação é calculada no domínio.
 */

/** Data (AAAA-MM-DD) no fuso da bolsa. */
const dayOf = (seconds, offset) => new Date((seconds + offset) * 1000).toISOString().slice(0, 10);

/**
 * Fechamento da sessão anterior à do último preço. O `chartPreviousClose` não serve sozinho:
 * antes da abertura o Yahoo o iguala ao último preço e a variação do dia sairia 0%.
 */
function previousSessionClose({ meta, timestamp = [], indicators }) {
  const closes = indicators?.quote?.[0]?.close || [];
  const offset = meta.gmtoffset || 0;
  const today = dayOf(meta.regularMarketTime || 0, offset);
  const before = timestamp.map((t, i) => ({ day: dayOf(t, offset), close: closes[i] })).filter((b) => b.day < today && typeof b.close === 'number');
  return before.at(-1)?.close ?? meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice;
}

export function createYahooQuotes({ url, userAgent, timeoutMs }) {
  const enabled = Boolean(url);

  async function quote(symbol) {
    if (!enabled) throw new Error('Cotações desligadas (COTACOES_URL vazio)');
    const res = await fetch(`${url}/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = (await res.json()).chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') throw new Error('Sem dados para o símbolo');
    return {
      price: meta.regularMarketPrice,
      previousClose: previousSessionClose(result),
      currency: meta.currency,
      time: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    };
  }

  return { enabled, quote };
}
