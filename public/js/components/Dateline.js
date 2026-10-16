import { esc } from '../core/html.js';
import { hhmm, timeAgo, todayLong } from '../core/format.js';

const sep = (html) => `<span class="dot-sep"></span>${html}`;

function editionPart(meta) {
  return meta.editionAt
    ? `<span>Edição da manhã fechada às ${hhmm(meta.editionAt)}</span>`
    : `<span>Edição da manhã sai às ${esc(meta.editionTime)}</span>`;
}

const translatorStarting = ({ translator: t }) => t?.enabled && !t.ready && t.lastError;

/** Linha de data no topo: dia, edição, última atualização e tradutor. */
export function Dateline(meta) {
  const parts = [
    `<strong>${esc(todayLong())}</strong>`,
    sep(editionPart(meta)),
    meta.lastFetchAt ? sep(`<span>atualizado ${timeAgo(meta.lastFetchAt)}</span>`) : '',
    translatorStarting(meta) ? sep(`<span title="${esc(meta.translator.lastError)}">tradutor iniciando…</span>`) : '',
  ];
  return parts.filter(Boolean).join(' ');
}
