/**
 * API do Stack Exchange (/2.3/questions): as perguntas mais votadas de uma tag, em entradas
 * no formato do leitor de RSS. Sem `fromdate` no endereço, olha os últimos 30 dias.
 * Sem chave, o limite é de 300 pedidos por dia por IP: o catálogo usa intervalos longos.
 */
import { stripHtml } from '../../domain/text.js';

const WINDOW_DAYS = 30;
const DAY = 86400000;

function withWindow(url, now) {
  const u = new URL(url);
  if (!u.searchParams.has('fromdate')) u.searchParams.set('fromdate', String(Math.floor((now - WINDOW_DAYS * DAY) / 1000)));
  return u.toString();
}

const toEntry = (q) => ({
  title: stripHtml(q.title), // a API devolve o título com entidades HTML (&#39;, &quot;)
  link: q.link,
  summary: `${q.score} votos · ${q.answer_count ?? 0} respostas · tags: ${(q.tags || []).join(', ')}`,
  date: new Date(q.creation_date * 1000).toISOString(),
});

export function createStackExchangeReader({ fetchText, now = Date.now }) {
  return {
    async read(url) {
      const { text } = await fetchText(withWindow(url, now()), { accept: 'application/json' });
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('Stack Exchange: resposta não é JSON');
      }
      if (data.error_id) throw new Error(`Stack Exchange ${data.error_name}: ${data.error_message}`);
      if (!Array.isArray(data?.items)) throw new Error('Stack Exchange: resposta sem a lista items');
      return data.items.map(toEntry);
    },
  };
}
