/**
 * Canal ao vivo (Server-Sent Events). `handlers` recebe os eventos do servidor:
 * open, error, status, novas, traduzidas, edicao (dados já em JSON).
 */
export function connectLive(handlers) {
  const source = new EventSource('/api/stream');
  source.onopen = () => handlers.open?.();
  source.onerror = () => handlers.error?.();
  for (const event of ['status', 'novas', 'traduzidas', 'edicao']) {
    source.addEventListener(event, (e) => handlers[event]?.(JSON.parse(e.data)));
  }
  return source;
}
