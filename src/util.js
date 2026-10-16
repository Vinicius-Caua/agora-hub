import crypto from 'node:crypto';
import { config } from './config.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function hashId(input) {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 16);
}

/** Remove parâmetros de rastreamento para deduplicar links. */
export function normalizeLink(link) {
  try {
    // Redirecionadores que trazem o endereço real depois de "*" (ex.: redir.folha.com.br/.../*https://...)
    const wrapped = /\*(https?(?::|%3A)\/\/.+)$/i.exec(link.trim())?.[1];
    const u = new URL(wrapped ? decodeURIComponent(wrapped) : link.trim());
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|cmpid|ref|xtor|at_)/i.test(k)) u.searchParams.delete(k);
    }
    u.hash = '';
    return u.toString();
  } catch {
    return (link || '').trim();
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function stripHtml(html = '') {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(text, max = 450) {
  if (!text || text.length <= max) return text || '';
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).replace(/[,.;:\s]+$/, '')}…`;
}

/** Remove acentos e baixa a caixa, para casar termos. */
export function fold(text = '') {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Baixa uma URL respeitando timeout e o charset declarado (muitos feeds BR usam ISO-8859-1). */
export async function fetchText(url, { timeoutMs = config.fetchTimeoutMs, accept } = {}) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': config.userAgent,
      Accept: accept || 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const headerCharset = /charset=([^;]+)/i.exec(res.headers.get('content-type') || '')?.[1];
  const head = buf.subarray(0, 1024).toString('latin1');
  const declared =
    /<\?xml[^>]*encoding=["']([^"']+)["']/i.exec(head)?.[1] ||
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  const charset = (headerCharset || declared || 'utf-8').trim().toLowerCase();
  let text;
  try {
    text = new TextDecoder(charset).decode(buf);
  } catch {
    text = new TextDecoder('utf-8').decode(buf);
  }
  return { text, finalUrl: res.url || url };
}

/** Executa tarefas com limite de concorrência. */
export async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        results[idx] = await worker(items[idx], idx);
      } catch (err) {
        results[idx] = { error: err };
      }
    }
  });
  await Promise.all(runners);
  return results;
}

/** Data/hora "de parede" no fuso configurado. */
export function zonedParts(date = new Date(), timeZone = config.timezone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
