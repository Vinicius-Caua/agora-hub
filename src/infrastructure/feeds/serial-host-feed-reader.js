/**
 * Envolve um leitor de fontes e faz fila (um por vez, com intervalo) para hosts que limitam
 * pedidos (o Reddit responde 429 com várias consultas juntas). Num 429 com espera curta
 * (Retry-After / x-ratelimit-reset, mais uma folga), espera e tenta mais uma vez. Com espera
 * longa, falha na hora, sem segurar a fila: o erro leva `retryAfterSec`, a coleta guarda a hora
 * de liberação e o ritmo por fonte (domain/source-pacing.js) só tenta de novo depois dela.
 * Os outros hosts passam direto.
 */
export function createSerialHostFeedReader({
  feeds,
  hosts,
  gapMs = 1500,
  retryMs = 30000, // espera quando o servidor não diz quanto
  marginMs = 2000,
  maxWaitMs = 60000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  let queue = Promise.resolve();
  const isSerial = (url) => hosts.some((h) => new URL(url).hostname.endsWith(h));

  const waitMs = (err) => (err.retryAfterSec ? err.retryAfterSec * 1000 + marginMs : retryMs);

  async function readWithRetry(url, fonte) {
    try {
      return await feeds.read(url, fonte);
    } catch (err) {
      if (!/HTTP 429/.test(err.message) || waitMs(err) > maxWaitMs) throw err;
      await sleep(waitMs(err));
      return feeds.read(url, fonte);
    }
  }

  function enqueue(url, fonte) {
    const run = queue.then(() => readWithRetry(url, fonte));
    queue = run.catch(() => {}).then(() => sleep(gapMs));
    return run;
  }

  return {
    read: (url, fonte) => (isSerial(url) ? enqueue(url, fonte) : feeds.read(url, fonte)),
  };
}
