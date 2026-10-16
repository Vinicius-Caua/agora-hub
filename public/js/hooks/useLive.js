/* Tempo real: status da coleta, notícias novas, traduções e edição da manhã. */
import { toast } from '../components/Toast.js';
import { connectLive } from '../services/live.js';
import { state } from '../state/state.js';
import { renderAll, renderConnection, renderDateline, renderLive, renderSections } from '../views/render.js';

const NEW_FLASH_MS = 3000;
const byNewest = (a, b) => b.publishedAt.localeCompare(a.publishedAt);

export function useLive({ feed, navigation }) {
  const setConnected = (connected) => {
    state.connected = connected;
    renderConnection();
    renderLive();
  };

  function onStatus(meta) {
    const finishedFetch = state.meta?.fetching && !meta.fetching;
    state.meta = { ...state.meta, ...meta };
    renderDateline();
    if (finishedFetch) feed.loadSources().catch(() => {});
  }

  function onNews(fresh) {
    const known = new Set(state.items.map((i) => i.id));
    const added = fresh.filter((i) => !known.has(i.id));
    if (!added.length) return;
    state.items = [...added, ...state.items].sort(byNewest);
    added.forEach((i) => state.newIds.add(i.id));
    renderAll();
    const label = added.length === 1 ? 'notícia nova chegou' : 'notícias novas chegaram';
    toast(`${added.length} ${label}`, { label: 'Ver', run: () => navigation.goToItem(added[0].id) });
    setTimeout(() => added.forEach((i) => state.newIds.delete(i.id)), NEW_FLASH_MS);
  }

  function onTranslations(list) {
    const byId = new Map(list.map((t) => [t.id, t]));
    const touched = state.items.filter((item) => byId.has(item.id));
    touched.forEach((item) => Object.assign(item, byId.get(item.id)));
    if (!touched.length) return;
    if (state.tab === 'global') renderSections();
    renderLive();
  }

  async function onEdition() {
    await feed.loadFeed();
    renderAll();
    toast('Edição da manhã pronta');
  }

  return {
    start: () =>
      connectLive({
        open: () => setConnected(true),
        error: () => setConnected(false),
        status: onStatus,
        novas: onNews,
        traduzidas: onTranslations,
        edicao: onEdition,
      }),
  };
}
