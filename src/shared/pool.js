/** Executa `worker` sobre os itens com no máximo `limit` ao mesmo tempo. Erros viram { error }. */
export async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function runner() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await Promise.resolve()
        .then(() => worker(items[idx], idx))
        .catch((error) => ({ error }));
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runner));
  return results;
}
