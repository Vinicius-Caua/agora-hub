/** Cliente do container `voz` (Piper). Sem URL, o painel usa só as vozes do navegador. */
export function createPiperClient({ url }) {
  const enabled = Boolean(url);

  async function voices() {
    if (!enabled) return [];
    try {
      const res = await fetch(`${url}/vozes`, { signal: AbortSignal.timeout(3000) });
      return res.ok ? await res.json() : [];
    } catch {
      return [];
    }
  }

  /** Repassa o pedido e devolve status, tipo e bytes do áudio (ou do erro). */
  async function speak(request) {
    const res = await fetch(`${url}/falar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request || {}),
      signal: AbortSignal.timeout(180000), // a primeira fala de uma voz inclui o download dela
    });
    return {
      status: res.status,
      type: res.headers.get('content-type') || 'application/octet-stream',
      body: Buffer.from(await res.arrayBuffer()),
    };
  }

  return { enabled, voices, speak };
}
