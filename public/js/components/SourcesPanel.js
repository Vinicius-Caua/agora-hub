import { esc } from '../core/html.js';

function statusText(status) {
  if (!status) return 'aguardando';
  if (!status.ok) return esc(status.error || 'erro');
  return `${status.count} itens${status.blocked ? ` · ${status.blocked} filtradas` : ''}`;
}

const isBroken = (s) => Boolean(s.status) && !s.status.ok;

/** "38/41 ok · 3 com erro" */
export function sourcesHealth(sources) {
  const ok = sources.filter((s) => s.status?.ok).length;
  const broken = sources.filter(isBroken).length;
  return `${ok}/${sources.length} ok${broken ? ` · ${broken} com erro` : ''}`;
}

export const SourceRow = (s) =>
  `<li class="${isBroken(s) ? 'err' : ''}"><i></i><span>${esc(s.nome)} <em>${esc(s.id)}</em></span><em>${statusText(s.status)}</em></li>`;

export const SourceOptions = ({ names, selected }) =>
  '<option value="">Todas as fontes</option>' + names.map((n) => `<option ${n === selected ? 'selected' : ''}>${esc(n)}</option>`).join('');
