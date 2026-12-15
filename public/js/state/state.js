import { prefs } from '../core/prefs.js';
import { DEFAULT_FILTERS } from './constants.js';
import { savedSubs } from './feiras.js';
import { initialSubs } from './routes.js';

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
  subs: initialSubs(savedSubs((key) => prefs.get(key))), // feira -> subgrupo aberto (a rota acerta no início)
  /** Aba da Feira de Notícias: o nome antigo de subs.noticias, usado pelos seletores e hooks das notícias. */
  get tab() {
    return this.subs.noticias;
  },
  set tab(tab) {
    this.subs.noticias = tab;
  },
  filters: DEFAULT_FILTERS(),
  limits: {}, // seção -> quantos cards mostrar
  expanded: new Set(), // ids com o leitor aberto
  articles: new Map(), // id -> matéria (ou { loading } / { error })
  articleLang: new Map(), // id -> 'pt' | 'orig' (escolha manual no leitor)
  langMode: {}, // seção -> 'pt' | 'orig'
  newIds: new Set(), // recém-chegadas (piscam)
  connected: false,
  /** Feira de Estudos (Radar): carregada pelo hooks/useEstudos.js, sem atrasar as notícias. */
  estudos: {
    aba: prefs.get('radar-aba', 'perfil'), // 'perfil' (Para você) | 'recentes' (Mais recentes)
    items: null, // null = ainda não carregou
    meta: null,
    error: null,
    refreshing: false,
    ia: null, // { pronto, motivo }
    limits: {}, // tema -> quantos cards mostrar
    open: new Set(), // ids com a lição aberta
    lessons: new Map(), // id -> { loading, started } | { error } | lição salva
    views: new Map(), // id -> { hints, solution, answers } (estado da lição na tela)
    guardados: new Map(), // id -> { item, nota, projeto, savedAt } (Usar no trampo)
    trampo: new Set(), // ids com o formulário de "Usar no trampo" aberto
    rascunhos: new Map(), // id -> { nota, projeto } digitados e ainda não salvos (sobrevivem ao redesenho do card)
  },
  /** Biblioteca (Estudos): carregada pelo hooks/useLibrary.js ao abrir o subgrupo. */
  biblioteca: {
    q: '',
    tipos: ['docs', 'radar', 'licoes', 'noticias'], // filtros da busca
    resultados: null, // null = sem busca
    buscando: false,
    docs: null, // { catalogo, instalados, erro? }
    filtro: '', // filtro do catálogo
    reader: null, // { doc, p, html } | { doc, p, loading } | { doc, p, error }
    guardados: null,
    sugeridas: { lista: [], buscando: false, erro: null, aviso: null }, // fontes sugeridas pela IA
  },
  /** Uso da IA (feira `ia` e selo do topo): resumo de /api/ia/uso, carregado pelo hooks/useIaUso.js. null = carregando. */
  iaUso: null,
};
