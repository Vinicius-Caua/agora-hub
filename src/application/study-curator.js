const TOP = 40;
const BATCH = 20;
const NOTA_MAX = 10;
const HOUR = 3600000;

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
 * Para poupar a cota: cada item é tentado no máximo `maxTries` vezes, com `retryMs` entre as tentativas
 * (`curadoriaTentadaEm`/`curadoriaTentativas` no item), e um lote que falha por inteiro liga um
 * `cooldownMs` global (uma pane custa cerca de 1 chamada por hora). `enabled: false` desliga tudo.
 */
export function createStudyCurator({ items, repo, ia, enabled = true, limit = TOP, batch = BATCH, retryMs = 24 * HOUR, maxTries = 2, cooldownMs = HOUR, now = Date.now, log = console.log }) {
  let current = null;
  let coolUntil = 0;

  const eligible = (i) => !i.resumo3 && (i.curadoriaTentativas || 0) < maxTries && !(i.curadoriaTentadaEm && now() - Date.parse(i.curadoriaTentadaEm) < retryMs);

  async function work() {
    let done = 0;
    try {
      done = await curate();
    } catch (err) {
      log(`[estudos] curadoria falhou: ${err.message}`);
    }
    return done;
  }

  async function curate() {
    if (now() < coolUntil) return 0;
    const pending = items()
      .filter(eligible)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, limit);
    let done = 0;
    for (let i = 0; i < pending.length; i += batch) {
      const lot = pending.slice(i, i + batch);
      for (const it of lot) {
        const stored = repo.get(it.id);
        if (!stored) continue;
        stored.curadoriaTentadaEm = new Date(now()).toISOString();
        stored.curadoriaTentativas = (stored.curadoriaTentativas || 0) + 1;
      }
      repo.save();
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
        if (!entries.length) {
          log('[estudos] curadoria: o Claude não devolveu itens válidos, ignorado');
          coolUntil = now() + cooldownMs;
          break;
        }
      } catch (err) {
        log(`[estudos] curadoria falhou: ${err.message}`);
        coolUntil = now() + cooldownMs;
        break;
      }
    }
    if (done) log(`[estudos] curadoria: ${done} itens resumidos`);
    return done;
  }

  /** Um ciclo por vez; chamadas durante um ciclo esperam o mesmo. */
  function run() {
    if (!enabled || !ia.enabled) return Promise.resolve(0);
    current ||= work().finally(() => (current = null));
    return current;
  }

  return { run };
}
