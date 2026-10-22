/* Carregar dados do servidor e o botão Atualizar. */
import { toast } from '../components/Toast.js';
import { $ } from '../core/dom.js';
import { api } from '../services/api.js';
import { state } from '../state/state.js';
import { renderAll, renderSources, renderTagChips } from '../views/render.js';

export function useFeed() {
  async function loadFeed() {
    const data = await api.feed();
    Object.assign(state, { items: data.items, meta: data.meta, favIds: new Set(data.favoritos), readIds: new Set(data.lidas || []) });
  }

  async function loadFavorites() {
    state.favItems = await api.favorites();
    state.favIds = new Set(state.favItems.map((i) => i.id));
  }

  async function loadSources() {
    state.sources = await api.sources();
    renderSources();
  }

  async function loadTags() {
    state.tags = await api.tags();
    state.tagMap = Object.fromEntries(state.tags.map((t) => [t.id, t]));
    renderTagChips();
  }

  const loadAll = () => Promise.all([loadTags(), loadFeed(), loadFavorites(), loadSources()]);

  /** Botão Atualizar: coleta agora e avisa quantas chegaram. */
  async function refresh() {
    const btn = $('#btn-refresh');
    if (btn.classList.contains('is-busy')) return;
    btn.classList.add('is-busy');
    try {
      const { novas } = await api.refresh();
      await Promise.all([loadFeed(), loadSources()]);
      renderAll();
      toast(novas ? `${novas} novas notícias` : 'Tudo em dia, nenhuma notícia nova');
    } catch (e) {
      toast(`Falha ao atualizar: ${e.message}`);
    } finally {
      btn.classList.remove('is-busy');
    }
  }

  return { loadAll, loadFeed, loadFavorites, loadSources, refresh };
}
