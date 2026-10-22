/* Botão Tradutor do cabeçalho da seção. */
import { $$ } from '../core/dom.js';
import { sectionLang, setSectionLang } from '../state/language.js';
import { sectionLists } from '../state/selectors.js';
import { state } from '../state/state.js';
import { renderLive, renderSections } from '../views/render.js';
import { ensureTranslation } from './useArticle.js';

/** A seção volta a mandar em todas as suas matérias: some a escolha individual de cada uma. */
function clearOverrides(key) {
  const section = sectionLists(state).find((s) => s.key === key);
  section?.list.forEach((item) => state.articleLang.delete(item.id));
}

export function useSectionLang() {
  function toggle(key) {
    const next = sectionLang(key) === 'pt' ? 'orig' : 'pt';
    setSectionLang(key, next);
    clearOverrides(key);
    renderSections();
    renderLive();
    if (next !== 'pt') return;
    const openIds = $$(`#sec-${key} .card`).map((el) => el.dataset.id).filter((id) => state.expanded.has(id));
    openIds.forEach(ensureTranslation);
  }

  return { toggle };
}
