/*
 * Rotas do hub (hash): #/<feira> e #/<feira>/<subgrupo>, lidas a partir do registro FEIRAS.
 * Uma rota é { feira, sub }; sub só existe em feira com subgrupos. Puro, sem DOM.
 */
import { FEIRAS } from './feiras.js';

const NOTICIAS = 'noticias';

/** Abas da Feira de Notícias (o `sub` dela). */
export const TABS = FEIRAS.find((f) => f.id === NOTICIAS).subgrupos.map((s) => s.id);

const hasSub = (feira, sub) => feira.subgrupos.some((s) => s.id === sub);
/** Subgrupo que tem `sub` como apelido (id antigo), se houver. */
const aliasOf = (feira, sub) => feira.subgrupos.find((s) => s.apelidos?.includes(sub))?.id;

/** Subgrupo pedido (ou o dono do apelido), senão o salvo, senão o primeiro. */
function pickSub(feira, sub, saved) {
  if (hasSub(feira, sub)) return sub;
  if (aliasOf(feira, sub)) return aliasOf(feira, sub);
  return hasSub(feira, saved) ? saved : feira.subgrupos[0].id;
}

function readRoute(feira, [sub], saved) {
  if (!feira.subgrupos.length) return { feira: feira.id };
  return { feira: feira.id, sub: pickSub(feira, sub, saved[feira.id]) };
}

/**
 * Lê o hash. Vazio, desconhecido ou antigo (#card-x) cai na primeira feira (Notícias), no subgrupo salvo.
 * saved: último subgrupo de cada feira ({ noticias: 'global' }, ver savedSubs).
 */
export function parseRoute(hash, saved = {}, feiras = FEIRAS) {
  const [id, ...rest] = String(hash ?? '').replace(/\?.*$/, '').replace(/^#\/?/, '').split('/'); // ?query é do leitor da Biblioteca, não da rota
  const feira = feiras.find((f) => f.id === id) ?? feiras[0];
  return readRoute(feira, feira.id === id ? rest : [], saved);
}

/** Parâmetros depois do `?` do hash (#/estudos/biblioteca?doc=php&p=x). */
export const hashQuery = (hash) => new URLSearchParams(String(hash ?? '').split('?').slice(1).join('?'));

/** Subgrupo de partida de cada feira com subgrupos: o salvo, senão o primeiro. */
export const initialSubs = (saved = {}, feiras = FEIRAS) =>
  Object.fromEntries(feiras.filter((f) => f.subgrupos.length).map((f) => [f.id, pickSub(f, undefined, saved[f.id])]));

/** Inverso de parseRoute. */
export const routeHash = ({ feira, sub }) => (sub ? `#/${feira}/${sub}` : `#/${feira}`);

/** Rota de uma aba de Notícias. */
export const routeForTab = (tab) => ({ feira: NOTICIAS, sub: tab });

/** Rota que o estado está mostrando (o inverso de aplicar uma rota). state.subs guarda o subgrupo de cada feira. */
export function currentRoute({ feira, subs }, feiras = FEIRAS) {
  const entry = feiras.find((f) => f.id === feira);
  return entry?.subgrupos.length ? { feira, sub: subs[feira] } : { feira };
}
