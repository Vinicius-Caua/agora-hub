/**
 * Envolve um leitor de feeds e faz fila (um por vez, com intervalo) para hosts que limitam
 * pedidos (o Reddit responde 429 com várias consultas juntas). Num 429, espera e tenta mais uma vez.
 * Os outros hosts passam direto.
 */
export function createSerialHostFeedReader({ feeds, hosts, gapMs = 1500, retryMs = 30000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let queue = Promise.resolve();
  const isSerial = (url) => hosts.some((h) => new URL(url).hostname.endsWith(h));

  async function readWithRetry(url) {
    try {
      return await feeds.read(url);
    } catch (err) {
      if (!/HTTP 429/.test(err.message)) throw err;
      await sleep(retryMs);
      return feeds.read(url);
    }
  }

  function enqueue(url) {
    const run = queue.then(() => readWithRetry(url));
    queue = run.catch(() => {}).then(() => sleep(gapMs));
    return run;
  }

  return {
    read: (url) => (isSerial(url) ? enqueue(url) : feeds.read(url)),
  };
}
