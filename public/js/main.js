/* =========================================================================
   Feira de Notícias Mundiais — front-end (JS puro, sem build)
     components/  pedaços de tela: recebem dados, devolvem HTML
     hooks/       ações do usuário e efeitos (mudam o estado e redesenham)
     state/       estado único, seletores puros e idioma
     views/       desenha o estado na tela
     services/    API e canal ao vivo
     player/      leitor em voz alta
   ========================================================================= */
import { toast } from './components/Toast.js';
import { $, onAction, sectionKeyOf } from './core/dom.js';
import { useArticle } from './hooks/useArticle.js';
import { useFavorites } from './hooks/useFavorites.js';
import { useFeed } from './hooks/useFeed.js';
import { useFilters } from './hooks/useFilters.js';
import { useListen } from './hooks/useListen.js';
import { useLive } from './hooks/useLive.js';
import { useNavigation } from './hooks/useNavigation.js';
import { useIds, useTheme } from './hooks/usePreferences.js';
import { useSectionLang } from './hooks/useSectionLang.js';
import { initPlayer, onPlayerChange } from './player/player.js';
import { refreshRelativeTimes, renderAll, syncListenButtons } from './views/render.js';

const CLOCK_MS = 60000;

const feed = useFeed();
const article = useArticle();
const favorites = useFavorites(feed);
const filters = useFilters();
const listen = useListen();
const sectionLang = useSectionLang();
const navigation = useNavigation({ article });
const live = useLive({ feed, navigation });

/** Card e seção de onde veio o clique. */
const target = (btn) => ({ id: btn.closest('.card')?.dataset.id, key: sectionKeyOf(btn) });

function bindSections() {
  onAction($('#sections'), {
    toggle: (btn) => article.toggle(target(btn).id, target(btn).key),
    fav: (btn) => favorites.toggle(target(btn).id),
    lang: (btn) => sectionLang.toggle(btn.dataset.key),
    'listen-article': (btn) => listen.article(target(btn).id, target(btn).key),
    'listen-section': (btn) => listen.section(target(btn).key),
    'translate-article': (btn) => article.toggleLang(target(btn).id, target(btn).key),
    more: (btn) => filters.showMore(btn.dataset.key),
  });
}

function bindLiveList() {
  const list = $('#live-list');
  const open = (e) => {
    const li = e.target.closest('.live-item');
    if (li) navigation.goToItem(li.dataset.id);
    return li;
  };
  list.addEventListener('click', open);
  list.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && open(e)) e.preventDefault();
  });
}

function bindFilters() {
  $('#f-q').addEventListener('input', (e) => filters.search(e.target.value));
  $('#f-hours').addEventListener('change', (e) => filters.setHours(e.target.value));
  $('#f-source').addEventListener('change', (e) => filters.setSource(e.target.value));
  $('#f-tags').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) filters.toggleTag(chip.dataset.tag);
  });
  $('#f-clear').addEventListener('click', filters.clear);
}

function bindToolbar() {
  const ids = useIds();
  const theme = useTheme();
  $('#tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) navigation.setTab(tab.dataset.tab);
  });
  $('#btn-refresh').addEventListener('click', feed.refresh);
  $('#btn-ids').addEventListener('click', ids.toggle);
  $('#btn-theme').addEventListener('click', theme.next);
}

async function init() {
  bindToolbar();
  bindFilters();
  bindSections();
  bindLiveList();
  initPlayer();
  onPlayerChange(syncListenButtons);
  await feed.loadAll().catch((e) => toast(`Não foi possível carregar: ${e.message}`));
  renderAll();
  live.start();
  setInterval(refreshRelativeTimes, CLOCK_MS);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

init();
