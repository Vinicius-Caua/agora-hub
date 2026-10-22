import { esc, when } from '../core/html.js';
import { plural } from '../core/format.js';
import { ICON } from './icons.js';

export function TranslatorButton({ key, lang, act = 'lang' }) {
  const on = lang === 'pt';
  const title = on ? 'Tradutor: seção traduzida. Clique para ver tudo no original.' : 'Tradutor: seção no original. Clique para traduzir tudo.';
  return `<button class="btn small lang-toggle" data-act="${act}" data-key="${key}" aria-pressed="${on}" title="${title}">${ICON.lang}${on ? 'Traduzido' : 'Original'}</button>`;
}

/** Pede um segundo clique antes de marcar a seção inteira (evita marcar dezenas sem querer). */
function ReadSectionButton({ key, unread, confirming }) {
  if (!unread) return '';
  const label = confirming ? `Confirmar: marcar ${unread} como ${unread === 1 ? 'lida' : 'lidas'}` : 'Marcar seção como lida';
  const title = confirming ? 'Clique de novo para confirmar' : `Marcar as ${unread} não lidas desta seção`;
  return `<button class="btn small ${confirming ? 'confirm' : ''}" data-act="read-section" data-key="${key}" title="${title}">${ICON.check}${label}</button>`;
}

const countText = (total, unread) => plural(total, 'notícia', 'notícias') + (unread < total ? ` · ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : '');

const MoreButton = ({ key, rest, page }) =>
  when(rest > 0, `<div class="section-foot"><button class="btn small" data-act="more" data-key="${key}">Mostrar mais ${Math.min(rest, page)} de ${rest}</button></div>`);

/**
 * Seção de uma aba (ex.: NAC-TEC).
 * props: section ({ key, area, title, uidPrefix, list, emptyMsg }), cards (HTML), rest, page,
 *        lang, hasForeign, listenButton (HTML), unread, confirming (esperando confirmar "Marcar seção como lida")
 */
export function Section({ section, cards, rest, page, lang, hasForeign, listenButton, unread = section.list.length, confirming = false }) {
  const { key, area, title, uidPrefix, list, emptyMsg } = section;
  return `
  <section class="section" data-area="${area}" id="sec-${key}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(title)}</h2>
      <span class="count">${countText(list.length, unread)}</span>
      <span class="uid">${uidPrefix}</span>
      ${when(list.length, listenButton)}
      ${ReadSectionButton({ key, unread, confirming })}
      ${when(hasForeign, () => TranslatorButton({ key, lang }))}
    </header>
    ${cards || `<div class="empty">${emptyMsg}</div>`}
    ${MoreButton({ key, rest, page })}
  </section>`;
}
