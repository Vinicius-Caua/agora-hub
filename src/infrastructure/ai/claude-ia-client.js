/** Cliente do container `ia` (Claude Code em modo -p). Sem URL, as lições ficam desligadas. */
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
  async function post(route, request) {
    const res = await fetch(`${url}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `IA respondeu ${res.status}`);
    return data;
  }

  return {
    enabled,
    status,
    lesson: (request) => post('/licao', request),
    curate: (itens) => post('/curar', { itens }),
    discover: (request) => post('/descobrir-fontes', request),
  };
}
