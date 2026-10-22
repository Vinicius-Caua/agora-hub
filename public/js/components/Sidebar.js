import { esc, when } from '../core/html.js';
import { routeHash } from '../state/routes.js';

const CURRENT = ' aria-current="page"';

const Count = (n) => when(n !== undefined, ` <span class="count">${n}</span>`);

function SubItem({ feira, sub, route, counts }) {
  const active = route.feira === feira.id && route.sub === sub.id;
  const href = routeHash({ feira: feira.id, sub: sub.id });
  return `<a class="side-item" href="${href}" data-route="${feira.id}/${sub.id}"${when(active, CURRENT)}>${esc(sub.nome)}${Count(counts[feira.id]?.[sub.id])}</a>`;
}

/** Feira com subgrupos: título é só rótulo. Sem subgrupos: o próprio título é o link. */
function FeiraTitle({ feira, route }) {
  if (feira.subgrupos.length) return `<span class="side-title">${esc(feira.nome)}</span>`;
  const active = route.feira === feira.id;
  return `<a class="side-title" href="${routeHash({ feira: feira.id })}" data-route="${feira.id}"${when(active, CURRENT)}>${esc(feira.nome)}</a>`;
}

function FeiraGroup({ feira, route, counts }) {
  const subs = feira.subgrupos.map((sub) => SubItem({ feira, sub, route, counts })).join('');
  return `
    <div class="side-group" data-feira="${feira.id}">
      <div class="side-head">
        ${FeiraTitle({ feira, route })}
        <span class="uid">${feira.uid}</span>
        ${when(feira.emBreve, '<span class="badge">em breve</span>')}
      </div>
      ${subs}
    </div>`;
}

/**
 * Barra lateral com as feiras do hub.
 * props: feiras (FEIRAS), route (rota ativa { feira, sub }), counts por feira ({ noticias: { nacional: 650, … } }, ver sidebarCounts)
 */
export function Sidebar({ feiras, route, counts }) {
  return `
  <nav class="sidebar" id="lateral-nav" aria-label="Feiras">
    <span class="uid">LATERAL</span>
    ${feiras.map((feira) => FeiraGroup({ feira, route, counts })).join('')}
  </nav>`;
}
