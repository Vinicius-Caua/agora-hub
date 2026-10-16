import { esc, when } from '../core/html.js';
import { plural } from '../core/format.js';
import { ICON } from './icons.js';

function TranslatorButton({ key, lang }) {
  const on = lang === 'pt';
  const title = on ? 'Mostrando traduzido. Clique para ver no idioma original.' : 'Mostrando o original. Clique para traduzir.';
  return `<button class="btn small" data-act="lang" data-key="${key}" aria-pressed="${on}" title="${title}">${ICON.lang}Tradutor</button>`;
}

const MoreButton = ({ key, rest, page }) =>
  when(rest > 0, `<div class="section-foot"><button class="btn small" data-act="more" data-key="${key}">Mostrar mais ${Math.min(rest, page)} de ${rest}</button></div>`);

/**
 * Seção de uma aba (ex.: NAC-TEC).
 * props: section ({ key, area, title, uidPrefix, list, emptyMsg }), cards (HTML), rest, page,
 *        lang, hasForeign, listenButton (HTML)
 */
export function Section({ section, cards, rest, page, lang, hasForeign, listenButton }) {
  const { key, area, title, uidPrefix, list, emptyMsg } = section;
  return `
  <section class="section" data-area="${area}" id="sec-${key}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(title)}</h2>
      <span class="count">${plural(list.length, 'notícia', 'notícias')}</span>
      <span class="uid">${uidPrefix}</span>
      ${when(list.length, listenButton)}
      ${when(hasForeign, () => TranslatorButton({ key, lang }))}
    </header>
    ${cards || `<div class="empty">${emptyMsg}</div>`}
    ${MoreButton({ key, rest, page })}
  </section>`;
}
