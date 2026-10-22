/**
 * Envolve um leitor de feeds e faz fila (um por vez, com intervalo) para hosts que limitam
 * pedidos (o Reddit responde 429 com várias consultas juntas). Num 429, espera o tempo que o
 * servidor pediu (Retry-After / x-ratelimit-reset, mais uma folga) e tenta mais uma vez.
 * Quem leu com sucesso há menos de `freshMs()` recebe o resultado guardado, sem novo pedido.
 * Os outros hosts passam direto.
 */
export function createSerialHostFeedReader({
  feeds,
  hosts,
  gapMs = 1500,
  retryMs = 30000, // espera quando o servidor não diz quanto
  marginMs = 2000,
  freshMs = () => 0,
  now = Date.now,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  let queue = Promise.resolve();
  const cache = new Map(); // url -> { at, entries }
  const isSerial = (url) => hosts.some((h) => new URL(url).hostname.endsWith(h));

  const waitMs = (err) => (err.retryAfterSec ? err.retryAfterSec * 1000 + marginMs : retryMs);

  async function readWithRetry(url) {
    try {
      return await feeds.read(url);
    } catch (err) {
      if (!/HTTP 429/.test(err.message)) throw err;
      await sleep(waitMs(err));
      return feeds.read(url);
    }
  }

  async function readAndRemember(url) {
    const hit = cache.get(url);
    if (hit && now() - hit.at < freshMs()) return hit.entries;
    const entries = await readWithRetry(url);
    cache.set(url, { at: now(), entries });
    return entries;
  }

  function enqueue(url) {
    const hit = cache.get(url);
    if (hit && now() - hit.at < freshMs()) return Promise.resolve(hit.entries); // não gasta a vez na fila
    const run = queue.then(() => readAndRemember(url));
    queue = run.catch(() => {}).then(() => sleep(gapMs));
    return run;
  }

  return {
    read: (url) => (isSerial(url) ? enqueue(url) : feeds.read(url)),
  };
}
