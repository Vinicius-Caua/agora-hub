/**
 * Cliente do container `ia` (API do Gemini). Sem URL, as lições ficam desligadas.
 * `onUsage(registros)` recebe o uso de cada pedido (cabeçalho X-IA-Uso), com sucesso ou com erro.
 */
const CURATE_TIMEOUT_MS = 90000; // a curadoria é barata (sem ferramentas): não espera os 300 s da lição

/** Lista do cabeçalho X-IA-Uso; cabeçalho ausente ou quebrado vira lista vazia (o uso nunca derruba o pedido). */
export function parseUsageHeader(value) {
  try {
    const list = JSON.parse(decodeURIComponent(value || '[]'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function createIaClient({ url, timeoutMs = 320000, onUsage = () => {} }) {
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
    const usage = parseUsageHeader(res.headers.get('x-ia-uso'));
    if (usage.length) onUsage(usage);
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
