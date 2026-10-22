/** Rotas do hub (hash): #/noticias/<aba> e #/estudos. Puro, sem DOM. */
export const TABS = ['nacional', 'global', 'favoritos'];

const DEFAULT_TAB = 'nacional';
const validTab = (tab) => (TABS.includes(tab) ? tab : DEFAULT_TAB);

/** Cada feira sabe ler a própria rota a partir dos segmentos do hash. */
const READERS = {
  noticias: ([tab], savedTab) => ({ feira: 'noticias', tab: TABS.includes(tab) ? tab : validTab(savedTab) }),
  estudos: () => ({ feira: 'estudos' }),
};

/** Lê o hash; vazio, desconhecido ou antigo (#card-x) cai em Notícias, na aba salva. */
export function parseRoute(hash, savedTab) {
  const [feira, ...rest] = String(hash ?? '').replace(/^#\/?/, '').split('/');
  return (Object.hasOwn(READERS, feira) ? READERS[feira] : READERS.noticias)(rest, savedTab);
}

/** Inverso de parseRoute. */
export const routeHash = ({ feira, tab }) => (feira === 'noticias' ? `#/noticias/${validTab(tab)}` : `#/${feira}`);

/** Rota de uma aba de Notícias. */
export const routeForTab = (tab) => ({ feira: 'noticias', tab });

/** Rota que o estado está mostrando (o inverso de aplicar uma rota). */
export const currentRoute = ({ feira, tab }) => (feira === 'noticias' ? routeForTab(tab) : { feira });
