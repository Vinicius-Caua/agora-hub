/* Barra FILTROS: busca, período, fonte, tags e "Mostrar mais". */
import { DEFAULT_FILTERS, PAGE } from '../state/constants.js';
import { state } from '../state/state.js';
import { renderAll, renderSections, renderTagChips, syncFilterInputs } from '../views/render.js';

const SEARCH_DELAY_MS = 200;

export function useFilters() {
  let searchTimer;

  /** Mudou algo que muda as listas: volta ao começo de cada seção e redesenha. */
  const apply = (patch) => {
    Object.assign(state.filters, patch);
    state.limits = {};
    renderAll();
  };

  return {
    search(text) {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => apply({ q: text.trim() }), SEARCH_DELAY_MS);
    },
    setHours: (hours) => apply({ hours: Number(hours) }),
    setSource: (source) => apply({ source }),
    toggleTag(id) {
      const tags = state.filters.tags;
      if (!tags.delete(id)) tags.add(id);
      renderTagChips();
      apply({});
    },
    clear() {
      state.filters = DEFAULT_FILTERS();
      syncFilterInputs();
      renderAll();
    },
    showMore(key) {
      state.limits[key] = (state.limits[key] || PAGE) + PAGE;
      renderSections();
    },
  };
}
