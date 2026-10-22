import fs from 'node:fs';
import path from 'node:path';

const TOP = 40;
const BATCH = 20;
const NOTA_MAX = 10;
const HOUR = 3600000;

const asText = (v) => (typeof v === 'string' ? v.trim() : '');
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

/** Só entradas { id, resumo3, nota0a10 } inteiras e de um id pedido; o resto é ignorado. */
function validEntries(data, asked) {
  if (!Array.isArray(data?.itens)) return [];
  return data.itens.filter((e) => e && asked.has(e.id) && asText(e.resumo3) && typeof e.nota0a10 === 'number' && Number.isFinite(e.nota0a10));
}

/** Cooldown e contador do dia em curadoria.json (sobrevivem ao reinício); sem arquivo, só em memória. */
function createCuratorState(file) {
  let state = { coolUntil: 0, dia: null, chamadas: 0 };
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    /* primeiro uso ou sem arquivo */
  }
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state));
  };
  return { get: () => state, set: (patch) => (Object.assign(state, patch), save()) };
}

/**
 * Curador do Radar: o Claude resume em 3 linhas e dá nota aos itens sem resumo que estão no top 40 do feed
 * (por score), em lotes de 20. Roda no próprio relógio (`start()`: uma volta logo após subir e depois a cada
 * 6 h), nunca a cada coleta. Falha ou saída malformada só vai para o log: o item segue utilizável sem resumo.
 * Para poupar a cota:
 * - lote mínimo `minBatch` (5), a menos que o pendente mais velho já tenha mais de `staleMs` (12 h);
 * - no máximo `maxPerDay` chamadas por dia (IA_CURADORIA_MAX_DIA);
 * - cada item no máximo `maxTries` vezes, com `retryMs` entre as tentativas (`curadoriaTentadaEm`/`curadoriaTentativas`);
 * - um lote que falha por inteiro liga `cooldownMs` (1 h).
 * Cooldown e contador do dia ficam em `stateFile` (data/estudos/curadoria.json). `enabled: false` desliga tudo.
 */
export function createStudyCurator({
  items,
  repo,
  ia,
  enabled = true,
  stateFile = null,
  limit = TOP,
  batch = BATCH,
  minBatch = 5,
  staleMs = 12 * HOUR,
  maxPerDay = 8,
  retryMs = 24 * HOUR,
  maxTries = 2,
  cooldownMs = HOUR,
  bootDelayMs = 30000,
  everyMs = 6 * HOUR,
  timers = globalThis,
  now = Date.now,
  log = console.log,
}) {
  let current = null;
  let handles = [];
  const state = createCuratorState(stateFile);

  const eligible = (i) => !i.resumo3 && (i.curadoriaTentativas || 0) < maxTries && !(i.curadoriaTentadaEm && now() - Date.parse(i.curadoriaTentadaEm) < retryMs);
  const ageOf = (i) => now() - Date.parse(i.firstSeenAt || i.publishedAt);
  /** Sem data conhecida conta como velho: não fica preso esperando o lote mínimo. */
  const isStale = (i) => !(ageOf(i) <= staleMs);
  const usedToday = () => (state.get().dia === dayOf(now()) ? state.get().chamadas : 0);
  const countCall = () => state.set({ dia: dayOf(now()), chamadas: usedToday() + 1 });
  const coolDown = () => state.set({ coolUntil: now() + cooldownMs });

  async function work() {
    let done = 0;
    try {
      done = await curate();
    } catch (err) {
      log(`[estudos] curadoria falhou: ${err.message}`);
    }
    return done;
  }

  function pendingItems() {
    const top = items()
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, limit);
    const pending = top.filter(eligible);
    if (pending.length >= minBatch || pending.some(isStale)) return pending;
    return [];
  }

  function markTried(lot) {
    for (const it of lot) {
      const stored = repo.get(it.id);
      if (!stored) continue;
      stored.curadoriaTentadaEm = new Date(now()).toISOString();
      stored.curadoriaTentativas = (stored.curadoriaTentativas || 0) + 1;
    }
    repo.save();
  }

  function store(entries) {
    for (const e of entries) {
      const stored = repo.get(e.id);
      if (!stored) continue;
      stored.resumo3 = asText(e.resumo3);
      stored.notaIa = Math.min(NOTA_MAX, Math.max(0, e.nota0a10));
    }
    if (entries.length) repo.save();
    return entries.length;
  }

  /** Um lote: devolve quantos itens ganharam resumo, ou null se o Claude falhou (liga o cooldown). */
  async function curateLot(lot) {
    markTried(lot);
    countCall();
    try {
      const data = await ia.curate(lot.map((it) => ({ id: it.id, titulo: it.title, resumo: it.summary, fonte: it.source, tema: it.area })));
      const done = store(validEntries(data, new Set(lot.map((it) => it.id))));
      if (done) return done;
      log('[estudos] curadoria: o Claude não devolveu itens válidos, ignorado');
    } catch (err) {
      log(`[estudos] curadoria falhou: ${err.message}`);
    }
    coolDown();
    return null;
  }

  async function curate() {
    if (now() < state.get().coolUntil) return 0;
    const pending = pendingItems();
    let done = 0;
    for (let i = 0; i < pending.length && usedToday() < maxPerDay; i += batch) {
      const got = await curateLot(pending.slice(i, i + batch));
      if (got === null) break;
      done += got;
    }
    if (done) log(`[estudos] curadoria: ${done} itens resumidos`);
    return done;
  }

  /** Um ciclo por vez; chamadas durante um ciclo esperam o mesmo. Nunca rejeita. */
  function run() {
    if (!enabled || !ia.enabled) return Promise.resolve(0);
    current ||= work().finally(() => (current = null));
    return current;
  }

  /** Relógio próprio: uma volta logo após subir e depois a cada `everyMs`. */
  function start() {
    handles = [timers.setTimeout(run, bootDelayMs), timers.setInterval(run, everyMs)];
  }

  function stop() {
    timers.clearTimeout(handles[0]);
    timers.clearInterval(handles[1]);
  }

  return { run, start, stop };
}
