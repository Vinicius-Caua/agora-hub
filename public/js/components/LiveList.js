import { esc, when } from '../core/html.js';
import { hhmm, pad } from '../core/format.js';

const regionName = (regiao) => (regiao === 'global' ? 'Global' : 'Nacional');

/** Um item da lista "Ao vivo". props: item, index, title, isNew, isFresh, isRead, highlight */
export const LiveItem = ({ item, index, title, isNew, isFresh, isRead = false, highlight }) => `
      <li class="live-item ${isNew ? 'is-new' : ''} ${isRead ? 'is-read' : ''}" data-id="${item.id}" tabindex="0">
        <time datetime="${item.publishedAt}">${hhmm(item.publishedAt)}</time>
        <span class="t">${highlight(title)}</span>
        <span class="s">${when(isFresh, '<span class="badge-new">NOVO</span>')}${esc(item.source)} · ${regionName(item.regiao)}<span class="uid">LIVE-${pad(index + 1)}</span></span>
      </li>`;

export const liveSubtitle = ({ connected, liveIntervalMin }) =>
  connected ? `Conectado · checando as fontes a cada ${liveIntervalMin ?? 5} min` : 'Desconectado · tentando reconectar…';
