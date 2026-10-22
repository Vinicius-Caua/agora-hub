/* Favoritar / desfavoritar. */
import { toast } from '../components/Toast.js';
import { api } from '../services/api.js';
import { state } from '../state/state.js';
import { renderSections, renderSidebar, rerenderCard } from '../views/render.js';

export function useFavorites({ loadFavorites }) {
  async function toggle(id) {
    const on = state.favIds.has(id);
    try {
      await api.setFavorite(id, !on);
      await loadFavorites();
      if (state.tab === 'favoritos') renderSections();
      else rerenderCard(id);
      renderSidebar();
      toast(on ? 'Removido dos favoritos' : 'Salvo nos favoritos (o texto completo fica guardado)');
    } catch (e) {
      toast(e.message);
    }
  }

  return { toggle };
}
