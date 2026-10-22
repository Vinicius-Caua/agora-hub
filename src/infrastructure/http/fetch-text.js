const FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8';

/** Charset do cabeçalho HTTP, ou o declarado no começo do XML/HTML (muitos feeds BR usam ISO-8859-1). */
function detectCharset(contentType, buf) {
  const head = buf.subarray(0, 1024).toString('latin1');
  const charset =
    /charset=([^;]+)/i.exec(contentType || '')?.[1] ||
    /<\?xml[^>]*encoding=["']([^"']+)["']/i.exec(head)?.[1] ||
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ||
    'utf-8';
  return charset.trim().toLowerCase();
}

function decode(buf, charset) {
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

/** Baixa uma URL como texto, respeitando timeout e charset. */
export function createTextFetcher({ userAgent, timeoutMs }) {
  return async function fetchText(url, { timeoutMs: timeout = timeoutMs, accept = FEED_ACCEPT } = {}) {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': userAgent, Accept: accept, 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8' },
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.retryAfterSec = Number(res.headers.get('retry-after') ?? res.headers.get('x-ratelimit-reset')) || null; // limite de pedidos
      throw err;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { text: decode(buf, detectCharset(res.headers.get('content-type'), buf)), finalUrl: res.url || url };
  };
}
