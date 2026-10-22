/** Cliente do container `ia` (Claude Code em modo -p). Sem URL, as lições ficam desligadas. */
const CURATE_TIMEOUT_MS = 90000; // a curadoria é barata (sem ferramentas): não espera os 300 s da lição

export function createClaudeIaClient({ url, timeoutMs = 320000 }) {
  const enabled = Boolean(url);

  async function status() {
    if (!enabled) return { pronto: false, motivo: 'IA desligada (IA_URL vazio).' };
    try {
      const res = await fetch(`${url}/status`, { signal: AbortSignal.timeout(5000) });
      return await res.json();
    } catch (err) {
      return { pronto: false, motivo: `Container da IA fora do ar (${err.message}).` };
    }
  }

  /** POST no container; erro dele vira Error com a mensagem dele. */
  async function post(route, request, ms = timeoutMs) {
    const res = await fetch(`${url}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(ms),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `IA respondeu ${res.status}`);
    return data;
  }

  return {
    enabled,
    status,
    lesson: (request) => post('/licao', request),
    curate: (itens) => post('/curar', { itens }, CURATE_TIMEOUT_MS),
    discover: (request) => post('/descobrir-fontes', request),
  };
}
