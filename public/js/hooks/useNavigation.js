/* Subgrupo de cada feira e "ir até a notícia" (clique no Ao vivo ou no aviso de novas). Quem troca é o router. */
import { $ } from '../core/dom.js';
import { prefs } from '../core/prefs.js';
import { DEFAULT_FILTERS, PAGE } from '../state/constants.js';
import { FEIRAS } from '../state/feiras.js';
import { routeForTab } from '../state/routes.js';
import { findItem, passFilters } from '../state/selectors.js';
import { state } from '../state/state.js';
import { renderAll, renderContent, syncFilterInputs } from '../views/render.js';

export function useNavigation({ article }) {
  let router = null;

  /** Abre o subgrupo de uma feira e guarda a escolha na preferência dela (Notícias: `aba`). */
  function select(feira, sub, render = true) {
    state.subs[feira] = sub;
    const pref = FEIRAS.find((f) => f.id === feira)?.pref;
    if (pref) prefs.set(pref, sub);
    if (render) renderContent(feira);
  }

  /** Aba da Feira de Notícias. */
  const setTab = (tab, render = true) => select('noticias', tab, render);

  /** Garante que o card apareça: tira filtros que o escondem e aumenta o "Mostrar mais". */
  function makeVisible(item) {
    state.keepVisible.add(item.id);
    if (!passFilters(state.filters, item)) {
      state.filters = { ...DEFAULT_FILTERS(), hours: 72 };
      syncFilterInputs();
    }
    const key = `${item.regiao}-${item.area}`;
    const list = state.items.filter((i) => i.regiao === item.regiao && passFilters(state.filters, i) && i.areas.includes(item.area));
    const idx = list.findIndex((i) => i.id === item.id);
    if (idx >= (state.limits[key] || PAGE)) state.limits[key] = idx + 1;
    return key;
  }

  function goToItem(id) {
    const item = findItem(state, id);
    if (!item) return;
    router?.go(routeForTab(item.regiao)); // vindo de outra feira ou aba, o endereço acompanha
    const key = makeVisible(item);
    setTab(item.regiao, false);
    state.expanded.add(id);
    renderAll();
    const el = $(`#sec-${key} .card[data-id="${id}"]`) || document.getElementById(`card-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (state.articles.has(id)) return;
    state.expanded.delete(id); // toggle abre e baixa a matéria
    article.toggle(id);
  }

  /** O router depende da navegação e vice-versa: main.js liga os dois. */
  const connectRouter = (r) => void (router = r);

  return { select, setTab, goToItem, connectRouter };
}
