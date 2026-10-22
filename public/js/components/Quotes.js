import { esc } from '../core/html.js';
import { hhmm } from '../core/format.js';

const ARROW = { 1: '▲', '-1': '▼', 0: '■' };
const TREND = { 1: 'up', '-1': 'down', 0: 'flat' };

const number = (value, casas) => value.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** "+0,87%" / "−1,20%" */
export const formatPct = (pct) => `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${number(Math.abs(pct), 2)}%`;

const SYMBOL = { BRL: 'R$', USD: 'US$', EUR: '€' };

/** Preço com o símbolo da moeda (índices não têm moeda de verdade: só o número). */
export function formatPrice({ price, casas, currency, simbolo }) {
  const isIndex = simbolo.startsWith('^');
  const prefix = isIndex ? '' : SYMBOL[currency] || currency;
  return `${prefix ? `${prefix} ` : ''}${number(price, casas)}`;
}

function quoteTitle(q) {
  const updated = q.time ? ` · atualizado ${hhmm(q.time)}` : '';
  return `${q.simbolo} · fechamento anterior ${number(q.previousClose, q.casas)}${updated}`;
}

/** Um ativo da faixa COTACOES. props: cotação do /api/quotes */
export function QuoteItem(q) {
  if (q.error) return `<li class="quote err" title="${esc(`${q.simbolo}: ${q.error}`)}"><span class="q-name">${esc(q.nome)}</span><span class="q-price">—</span></li>`;
  const dir = q.direction ?? 0;
  return `<li class="quote ${TREND[dir]}" title="${esc(quoteTitle(q))}"><span class="q-name">${esc(q.nome)}</span><span class="q-price">${esc(formatPrice(q))}</span><span class="q-chg">${ARROW[dir]} ${formatPct(q.changePct)}</span></li>`;
}
