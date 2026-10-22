const TOP = 40;
const BATCH = 20;
const NOTA_MAX = 10;

const asText = (v) => (typeof v === 'string' ? v.trim() : '');

/** Só entradas { id, resumo3, nota0a10 } inteiras e de um id pedido; o resto é ignorado. */
function validEntries(data, asked) {
  if (!Array.isArray(data?.itens)) return [];
  return data.itens.filter((e) => e && asked.has(e.id) && asText(e.resumo3) && typeof e.nota0a10 === 'number' && Number.isFinite(e.nota0a10));
}

/**
 * Curador do Radar: depois de cada coleta, o Claude resume em 3 linhas e dá nota aos melhores itens
 * ainda sem resumo (top 40 por score, em lotes de 20). Falha ou saída malformada só vai para o log:
 * o item segue utilizável sem resumo e entra de novo na próxima curadoria.
 * `items()` traz o feed com score; `repo` grava `resumo3` e `notaIa` no item guardado.
 */
export function createStudyCurator({ items, repo, ia, limit = TOP, batch = BATCH, log = console.log }) {
  let current = null;

  async function work() {
    const pending = items()
      .filter((i) => !i.resumo3)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, limit);
    let done = 0;
    for (let i = 0; i < pending.length; i += batch) {
      const lot = pending.slice(i, i + batch);
      try {
        const data = await ia.curate(lot.map((it) => ({ id: it.id, titulo: it.title, resumo: it.summary, fonte: it.source, tema: it.area })));
        const entries = validEntries(data, new Set(lot.map((it) => it.id)));
        for (const e of entries) {
          const stored = repo.get(e.id);
          if (!stored) continue;
          stored.resumo3 = asText(e.resumo3);
          stored.notaIa = Math.min(NOTA_MAX, Math.max(0, e.nota0a10));
          done++;
        }
        if (entries.length) repo.save();
        if (!entries.length) log('[estudos] curadoria: o Claude não devolveu itens válidos, ignorado');
      } catch (err) {
        log(`[estudos] curadoria falhou: ${err.message}`);
      }
    }
    if (done) log(`[estudos] curadoria: ${done} itens resumidos`);
    return done;
  }

  /** Um ciclo por vez; chamadas durante um ciclo esperam o mesmo. */
  function run() {
    if (!ia.enabled) return Promise.resolve(0);
    current ||= work().finally(() => (current = null));
    return current;
  }

  return { run };
}
