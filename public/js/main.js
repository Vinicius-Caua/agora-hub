/* =========================================================================
   Ágora — front-end (JS puro, sem build)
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
import { useEstudos } from './hooks/useEstudos.js';
import { useFavorites } from './hooks/useFavorites.js';
import { useFeed } from './hooks/useFeed.js';
import { useFilters } from './hooks/useFilters.js';
import { useIaUso } from './hooks/useIaUso.js';
import { useLibrary } from './hooks/useLibrary.js';
import { useListen } from './hooks/useListen.js';
import { useLive } from './hooks/useLive.js';
import { useNavigation } from './hooks/useNavigation.js';
import { useIds, useTheme } from './hooks/usePreferences.js';
import { useQuotes } from './hooks/useQuotes.js';
import { useReads } from './hooks/useReads.js';
import { useMenu } from './hooks/useMenu.js';
import { useRouter } from './hooks/useRouter.js';
import { useSectionLang } from './hooks/useSectionLang.js';
import { initPlayer, onPlayerChange } from './player/player.js';
import { state } from './state/state.js';
import { refreshRelativeTimes, renderAll, syncListenButtons } from './views/render.js';

const CLOCK_MS = 60000;

const feed = useFeed();
const article = useArticle();
const favorites = useFavorites(feed);
const filters = useFilters();
const listen = useListen();
const sectionLang = useSectionLang();
const navigation = useNavigation({ article });
const router = useRouter({ navigation });
navigation.connectRouter(router);
const live = useLive({ feed, navigation });
const reads = useReads();
const quotes = useQuotes();
const estudos = useEstudos();
const library = useLibrary({ router, navigation });
const iaUso = useIaUso();

/** Card e seção de onde veio o clique. */
const target = (btn) => ({ id: btn.closest('.card')?.dataset.id, key: sectionKeyOf(btn) });

function bindSections() {
  onAction($('#sections'), {
    toggle(btn) {
      const { id, key } = target(btn);
      if (!state.expanded.has(id)) reads.opened(id);
      article.toggle(id, key);
    },
    read: (btn) => reads.toggle(target(btn).id),
    'read-section': (btn) => reads.section(btn.dataset.key),
    site: (btn) => reads.opened(target(btn).id),
    fav: (btn) => favorites.toggle(target(btn).id),
    lang: (btn) => sectionLang.toggle(btn.dataset.key),
    'listen-article': (btn) => listen.article(target(btn).id, target(btn).key),
    'listen-section': (btn) => listen.section(target(btn).key),
    'card-lang': (btn) => article.toggleCardLang(target(btn).id, target(btn).key),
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
  $('#f-hide-read').addEventListener('click', reads.toggleHide);
}

function bindToolbar() {
  const ids = useIds();
  const theme = useTheme();
  useMenu().bind();
  $('#btn-refresh').addEventListener('click', () => {
    feed.refresh();
    quotes.load();
  });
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
  router.start();
  estudos.bind();
  library.bind();
  estudos.load(); // sem await: a Feira de Estudos carrega em paralelo e nunca atrasa as notícias
  iaUso.start(); // selo IA-HOJE e painel Uso da IA, sem atrasar as notícias
  await feed.loadAll().catch((e) => toast(`Não foi possível carregar: ${e.message}`));
  renderAll();
  live.start();
  quotes.start();
  setInterval(refreshRelativeTimes, CLOCK_MS);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

init();
