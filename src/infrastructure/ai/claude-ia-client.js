/** Cliente do container `ia` (Claude Code em modo -p). Sem URL, as lições ficam desligadas. */
export function createClaudeIaClient({ url, timeoutMs = 200000 }) {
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

  /** Pede a lição; erro do container vira Error com a mensagem dele. */
  async function lesson(request) {
    const res = await fetch(`${url}/licao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `IA respondeu ${res.status}`);
    return data;
  }

  return { enabled, status, lesson };
}
