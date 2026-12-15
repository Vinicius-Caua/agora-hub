/*
 * Registro das feiras do hub, na ordem da barra lateral. Puro, sem DOM.
 * Feira nova = uma entrada aqui + a view dela (ver CLAUDE.md, "Feiras").
 *
 * Campos de cada feira:
 *   id, nome, uid       endereço (#/<id>), título na lateral e ID visível
 *   subgrupos           [{ id, nome, count?(state), apelidos? }]; vazio = o título da feira é o link;
 *                       apelidos = ids antigos que caem neste subgrupo (#/estudos/em-alta → radar)
 *   pref?               chave da preferência que guarda o último subgrupo aberto
 *   view?(props)        componente que desenha o conteúdo ({ sub, estudos, biblioteca, iaUso }); sem view = HTML fixo no index.html
 *   emBreve?            marca "em breve" na lateral
 */
import { AiUsage } from '../components/AiUsage.js';
import { Library } from '../components/Library.js';
import { StudiesHot } from '../components/StudiesHot.js';
import { countByRegion } from './selectors.js';

export const FEIRAS = [
  {
    id: 'noticias',
    nome: 'Feira de Notícias',
    uid: 'NOTICIAS',
    pref: 'aba', // nome antigo, mantido para não perder a aba salva
    subgrupos: [
      { id: 'nacional', nome: 'Nacional', count: (state) => countByRegion(state, 'nacional') },
      { id: 'global', nome: 'Global', count: (state) => countByRegion(state, 'global') },
      { id: 'favoritos', nome: 'Favoritos', count: (state) => state.favIds.size },
    ],
    // sem view: o conteúdo é o HTML fixo do index.html e nunca é redesenhado pela troca de feira
  },
  {
    id: 'estudos',
    nome: 'Feira de Estudos',
    uid: 'ESTUDOS',
    // sem dados ainda (carregam depois das notícias): sem número na lateral
    subgrupos: [
      { id: 'radar', nome: 'Radar', apelidos: ['em-alta'], count: (state) => state.estudos?.items?.length },
      { id: 'biblioteca', nome: 'Biblioteca' },
    ],
    // Radar: dados pelo hooks/useEstudos.js; Biblioteca: pelo hooks/useLibrary.js (a view recebe `sub`)
    view: (props) => (props.sub === 'biblioteca' ? Library(props) : StudiesHot(props)),
  },
  {
    id: 'ia',
    nome: 'Uso da IA',
    uid: 'IA-USO',
    subgrupos: [], // o título é o link; dados pelo hooks/useIaUso.js (também alimenta o selo IA-HOJE do topo)
    view: AiUsage,
  },
];

/** Último subgrupo salvo de cada feira que tem `pref`: { noticias: 'global' }. */
export const savedSubs = (get, feiras = FEIRAS) =>
  Object.fromEntries(feiras.filter((f) => f.pref).map((f) => [f.id, get(f.pref)]));

const subCounts = (state, feira) =>
  Object.fromEntries(feira.subgrupos.filter((s) => s.count).map((s) => [s.id, s.count(state)]));

/** Contagens da lateral por feira: { noticias: { nacional: 650, … }, estudos: {} }. */
export const sidebarCounts = (state, feiras = FEIRAS) => Object.fromEntries(feiras.map((f) => [f.id, subCounts(state, f)]));
