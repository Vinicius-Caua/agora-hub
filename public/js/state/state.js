import { prefs } from '../core/prefs.js';
import { DEFAULT_FILTERS } from './constants.js';

/** Estado único da interface. Os hooks mudam; views/render.js desenha a partir dele. */
export const state = {
  items: [],
  meta: null,
  tags: [],
  tagMap: {},
  sources: [],
  favIds: new Set(),
  favItems: [],
  readIds: new Set(), // marcadas como lidas (servidor)
  keepVisible: new Set(), // lidas agora (ao abrir): continuam na tela mesmo com "Esconder lidas"
  hideRead: prefs.get('esconder-lidas', 'off') === 'on',
  quotes: [],
  confirmReadSection: null, // seção esperando o segundo clique de "Marcar seção como lida"
  feira: 'noticias', // feira aberta no hub (a rota manda; ver hooks/useRouter.js)
  tab: prefs.get('aba', 'nacional'),
  filters: DEFAULT_FILTERS(),
  limits: {}, // seção -> quantos cards mostrar
  expanded: new Set(), // ids com o leitor aberto
  articles: new Map(), // id -> matéria (ou { loading } / { error })
  articleLang: new Map(), // id -> 'pt' | 'orig' (escolha manual no leitor)
  langMode: {}, // seção -> 'pt' | 'orig'
  newIds: new Set(), // recém-chegadas (piscam)
  connected: false,
};
