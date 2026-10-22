/* Rotas do hub pelo endereço (#/<feira>/<subgrupo>, #/<feira>): lateral, voltar/avançar e F5. */
import { prefs } from '../core/prefs.js';
import { savedSubs } from '../state/feiras.js';
import { currentRoute, parseRoute, routeHash } from '../state/routes.js';
import { state } from '../state/state.js';
import { renderFeira, renderSidebar } from '../views/render.js';

const sameRoute = (a, b) => routeHash(a) === routeHash(b);
const fromAddress = () => parseRoute(location.hash, savedSubs((key) => prefs.get(key)));

/** Endereço vazio, antigo ou desconhecido vira o canônico, sem criar entrada no histórico. */
function canonicalize(route) {
  const query = location.hash.match(/\?.*$/)?.[0] ?? ''; // o ?doc=&p= do leitor passa intacto
  const hash = routeHash(route) + query;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

export function useRouter({ navigation }) {
  const scrolls = {}; // feira -> rolagem ao sair dela

  /**
   * Esconder uma feira encurta a página e zera a rolagem; ao voltar, ela é devolvida.
   * Síncrono: o scrollIntoView do goToItem, que vem depois, ainda manda.
   */
  function switchFeira(feira) {
    if (feira === state.feira) return renderFeira();
    scrolls[state.feira] = scrollY;
    state.feira = feira;
    renderFeira();
    scrollTo(0, scrolls[feira] ?? 0);
  }

  /** Troca de feira só esconde/mostra: o conteúdo só é redesenhado se o subgrupo mudar. */
  function apply(route, render = true) {
    const subChanged = route.sub !== state.subs[route.feira];
    if (route.sub) navigation.select(route.feira, route.sub, render && subChanged);
    switchFeira(route.feira);
    renderSidebar();
  }

  function onHashChange() {
    const route = fromAddress();
    canonicalize(route);
    if (!sameRoute(route, currentRoute(state))) apply(route);
  }

  /** Aplica já (quem chamou pode depender da feira aberta) e grava no endereço. */
  function go(route) {
    if (sameRoute(route, currentRoute(state))) return;
    apply(route);
    location.hash = routeHash(route);
  }

  function start() {
    history.scrollRestoration = 'manual'; // a rolagem de cada feira é devolvida por switchFeira
    const route = fromAddress();
    canonicalize(route);
    apply(route, false); // os dados ainda não chegaram; init() desenha depois
    addEventListener('hashchange', onHashChange);
  }

  return { start, go };
}
