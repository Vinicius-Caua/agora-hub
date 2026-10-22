import { esc, when } from '../core/html.js';
import { routeHash } from '../state/routes.js';

const CURRENT = ' aria-current="page"';

function SubItem({ feira, sub, route, counts }) {
  const active = route.feira === feira.id && route.tab === sub.id;
  const path = `${feira.id}/${sub.id}`;
  return `<a class="side-item" href="#/${path}" data-route="${path}"${when(active, CURRENT)}>${esc(sub.nome)} <span class="count">${counts[sub.id] ?? 0}</span></a>`;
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
 * props: feiras (FEIRAS), route (rota ativa), counts ({ nacional, global, favoritos })
 */
export function Sidebar({ feiras, route, counts }) {
  return `
  <nav class="sidebar" id="lateral-nav" aria-label="Feiras">
    <span class="uid">LATERAL</span>
    ${feiras.map((feira) => FeiraGroup({ feira, route, counts })).join('')}
  </nav>`;
}
