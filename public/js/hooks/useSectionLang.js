/* Botão Tradutor do cabeçalho da seção. */
import { $$ } from '../core/dom.js';
import { sectionLang, setSectionLang } from '../state/language.js';
import { state } from '../state/state.js';
import { renderLive, renderSections } from '../views/render.js';
import { ensureTranslation } from './useArticle.js';

export function useSectionLang() {
  function toggle(key) {
    const next = sectionLang(key) === 'pt' ? 'orig' : 'pt';
    setSectionLang(key, next);
    state.articleLang.clear(); // matérias abertas voltam a seguir a seção
    renderSections();
    renderLive();
    if (next !== 'pt') return;
    const openIds = $$(`#sec-${key} .card`).map((el) => el.dataset.id).filter((id) => state.expanded.has(id));
    openIds.forEach(ensureTranslation);
  }

  return { toggle };
}
