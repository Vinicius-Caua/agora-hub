/*
 * Biblioteca (Feira de Estudos): busca única, documentação offline, leitor, Guardados e Fontes.
 * Componentes puros: recebem o estado de `state.biblioteca` (e `estudos`) e devolvem HTML.
 * As regiões com id `bib-<parte>` são redesenhadas sozinhas (ver PARTS), para a busca não perder o foco.
 */
import { esc, safeHref, when } from '../core/html.js';
import { timeAgo } from '../core/format.js';
import { IA_HELP, sourceInfo } from './StudiesHot.js';

export const KINDS = [
  { id: 'docs', nome: 'Documentação' },
  { id: 'radar', nome: 'Radar' },
  { id: 'licoes', nome: 'Lições' },
  { id: 'noticias', nome: 'Notícias' },
];
const STATUS = { downloading: 'Baixando', indexing: 'Indexando', ready: 'Pronto', error: 'Erro' };
const CATALOG_MAX = 40;

/** Endereço do leitor: #/estudos/biblioteca?doc=<slug>&p=<caminho>. */
export const libraryHref = (doc, p) => `#/estudos/biblioteca?doc=${encodeURIComponent(doc)}&p=${encodeURIComponent(p)}`;

/* --------------------------------- busca ---------------------------------- */

const Hit = (r) => {
  const title = esc(r.titulo);
  const link =
    r.kind === 'docs'
      ? `<a href="${esc(libraryHref(r.docset, r.ref))}">${title}</a>`
      : `<a href="#/estudos/radar" data-act="bib-goto" data-kind="${esc(r.kind)}" data-ref="${esc(r.ref)}">${title}</a>`;
  // `trecho` já vem do servidor com tudo escapado, menos <mark>
  return `<li class="bib-hit"><div class="bib-hit-title">${link}${when(r.docset, `<em class="bib-tag">${esc(r.docset)}</em>`)}</div><p class="bib-snippet">${r.trecho || ''}</p></li>`;
};

function Group(kind, list) {
  return `
    <section class="bib-group" data-kind="${kind.id}">
      <h3 class="bib-group-head">${kind.nome} <span class="bib-count">${list.length}</span></h3>
      <ul class="bib-hits">${list.map(Hit).join('')}</ul>
    </section>`;
}

export function SearchResults({ q = '', resultados = null, buscando = false }) {
  const body = (() => {
    if (!q.trim()) return '<p class="bib-hint">Digite para buscar na documentação, no Radar, nas lições e nas notícias de uma vez só.</p>';
    if (!resultados) return `<p class="bib-hint">${buscando ? 'Buscando…' : ''}</p>`;
    if (!resultados.length) return `<p class="bib-hint">Nada encontrado para “${esc(q)}”. Tente outro termo ou ligue mais tipos.</p>`;
    return KINDS.map((k) => [k, resultados.filter((r) => r.kind === k.id)])
      .filter(([, list]) => list.length)
      .map(([k, list]) => Group(k, list))
      .join('');
  })();
  return `<div id="bib-resultados" class="bib-resultados" aria-live="polite">${body}</div>`;
}

const KindChip = (k, on) => `<button type="button" class="chip" data-act="bib-tipo" data-kind="${k.id}" aria-pressed="${on}" style="--c: var(--t-azul)">${k.nome}</button>`;

function Busca(b) {
  return `
    <section class="panel bib-busca" id="bib-busca">
      <div class="panel-head"><h2>Busca</h2><span class="uid">EST-BIB-BUSCA</span></div>
      <div class="bib-busca-body">
        <input id="bib-q" class="bib-input" type="search" placeholder="Buscar em tudo: funções, lições, notícias…" value="${esc(b.q)}" autocomplete="off" aria-label="Buscar na Biblioteca">
        <div class="chips">${KINDS.map((k) => KindChip(k, b.tipos.includes(k.id))).join('')}</div>
        ${SearchResults(b)}
      </div>
    </section>`;
}

/* --------------------------------- leitor --------------------------------- */

export function DocReader({ reader, docs }) {
  if (!reader) return '<section class="panel bib-leitor" id="bib-leitor" hidden></section>';
  const nome = docs?.catalogo?.find((d) => d.slug === reader.doc)?.name || reader.doc;
  const body = (() => {
    if (reader.loading) return '<p class="bib-hint">Carregando a página…</p>';
    if (reader.error) return `<p class="bib-erro" role="alert">${esc(reader.error)}</p>`;
    // SEGURANÇA: único innerHTML de documentação. Vem só de /api/biblioteca/docs/:slug/pagina, já sanitizado pelo servidor.
    return `<article class="bib-doc">${reader.html}</article>`;
  })();
  return `
    <section class="panel bib-leitor" id="bib-leitor">
      <div class="panel-head">
        <h2>${esc(nome)}</h2><em class="bib-path">${esc(reader.p)}</em>
        <a class="btn small" href="#/estudos/biblioteca" data-act="bib-close">Fechar</a>
        <span class="uid">EST-BIB-LEITOR</span>
      </div>
      ${body}
    </section>`;
}

/* ------------------------------- documentação ------------------------------ */

const nameOf = (docs, slug) => docs?.catalogo?.find((d) => d.slug === slug)?.name || slug;

const Installed = (docs) => (d) => {
  const busy = d.status === 'downloading' || d.status === 'indexing';
  return `
    <li class="bib-docset" data-slug="${esc(d.slug)}" data-status="${esc(d.status)}">
      <div><strong>${esc(nameOf(docs, d.slug))}</strong> <span class="bib-status ${esc(d.status)}">${STATUS[d.status] || esc(d.status)}</span>
        ${when(busy, '<progress aria-label="Em andamento"></progress>')}
        ${when(d.error, `<span class="bib-erro">${esc(d.error)}</span>`)}</div>
      <span class="bib-actions">
        ${when(d.status === 'error', `<button type="button" class="btn small" data-act="bib-install" data-slug="${esc(d.slug)}">Tentar de novo</button>`)}
        ${when(d.status === 'ready', `<a class="btn small" href="${esc(libraryHref(d.slug, 'index'))}">Abrir</a>`)}
        <button type="button" class="btn small ghost" data-act="bib-remove" data-slug="${esc(d.slug)}">Remover</button>
      </span>
    </li>`;
};

export function DocsInstalled({ docs }) {
  const list = docs?.instalados || [];
  const body = !docs ? '<p class="bib-hint">Carregando…</p>' : list.length ? `<ul class="bib-list">${list.map(Installed(docs)).join('')}</ul>` : '<p class="bib-hint">Nenhuma documentação baixada ainda. Escolha uma no catálogo.</p>';
  return `<div id="bib-instalados">${body}</div>`;
}

export function DocsCatalog({ docs, filtro = '' }) {
  if (!docs) return '<div id="bib-catalogo"><p class="bib-hint">Carregando o catálogo…</p></div>';
  const have = new Set(docs.instalados.map((d) => d.slug));
  const term = filtro.trim().toLowerCase();
  const all = docs.catalogo.filter((d) => !have.has(d.slug) && (!term || `${d.name} ${d.slug}`.toLowerCase().includes(term)));
  const rows = all.slice(0, CATALOG_MAX).map(
    (d) => `<li class="bib-docset"><div><strong>${esc(d.name)}</strong> <em>${esc(d.version || d.release || '')}</em></div><button type="button" class="btn small" data-act="bib-install" data-slug="${esc(d.slug)}">Baixar</button></li>`,
  );
  const note = [
    when(docs.erro, `<p class="bib-erro">Catálogo indisponível agora: ${esc(docs.erro)}</p>`),
    when(!all.length && !docs.erro, '<p class="bib-hint">Nada no catálogo com esse filtro.</p>'),
    when(all.length > CATALOG_MAX, `<p class="bib-hint">Mostrando ${CATALOG_MAX} de ${all.length}. Filtre para achar o resto.</p>`),
  ].join('');
  return `<div id="bib-catalogo">${rows.length ? `<ul class="bib-list">${rows.join('')}</ul>` : ''}${note}</div>`;
}

function Docs(b) {
  return `
    <section class="panel" id="bib-docs">
      <div class="panel-head"><h2>Documentação</h2><span class="uid">EST-BIB-DOCS</span></div>
      <div class="bib-body">
        <h3 class="bib-sub">Instaladas</h3>
        ${DocsInstalled(b)}
        <h3 class="bib-sub">Catálogo</h3>
        <input id="bib-filtro" class="bib-input" type="search" placeholder="Filtrar o catálogo…" value="${esc(b.filtro)}" autocomplete="off" aria-label="Filtrar o catálogo">
        ${DocsCatalog(b)}
      </div>
    </section>`;
}

/* ------------------------------ guardados / fontes ------------------------- */

/** Guardado aponta para o link do item (o campo do Radar é `link`); sem link http(s), volta para o Radar. */
const savedHref = (item) => (safeHref(item.link) === '#' ? '#/estudos/radar' : safeHref(item.link));

const Saved = (g) => `
  <li class="bib-guardado">
    <div>
      <a href="${esc(savedHref(g.item))}" ${when(savedHref(g.item) !== '#/estudos/radar', 'target="_blank" rel="noopener noreferrer"')}>${esc(g.item.titlePt || g.item.title)}</a>
      <p class="bib-nota">${esc(g.nota)}${when(g.projeto, ` <em class="bib-tag">${esc(g.projeto)}</em>`)}</p>
      <time class="bib-quando" datetime="${esc(g.savedAt)}">guardado ${esc(timeAgo(g.savedAt))}</time>
    </div>
    <button type="button" class="btn small ghost" data-act="bib-desguardar" data-id="${esc(g.item.id)}">Remover</button>
  </li>`;

export function Guardados({ guardados }) {
  const body = !guardados ? '<p class="bib-hint">Carregando…</p>' : guardados.length ? `<ul class="bib-list">${guardados.map(Saved).join('')}</ul>` : '<p class="bib-hint">Nada guardado ainda. No Radar, use “Usar no trampo” num item.</p>';
  return `
    <section class="panel" id="bib-guardados">
      <div class="panel-head"><h2>Guardados</h2><span class="uid">EST-BIB-GUARD</span></div>
      <div class="bib-body">${body}</div>
    </section>`;
}

const FonteRow = (f) => {
  const bad = f.status && !f.status.ok;
  const last = f.status?.lastFetchAt ? timeAgo(f.status.lastFetchAt) : '—';
  return `<tr class="${bad ? 'err' : ''}"><td>${esc(f.nome)}</td><td>${esc(f.familia || f.tipo || '')}</td><td>${sourceInfo(f)}</td><td>${esc(last)}</td><td>${f.intervalMin ? `${f.intervalMin} min` : '—'}</td></tr>`;
};

/* Sugeridas pelo Claude: tudo que vem dele é texto remoto, escapado com esc. */
const Sugerida = (s) => `
  <li class="bib-sugerida" data-id="${esc(s.id)}">
    <div>
      <strong>${esc(s.nome)}</strong> <em class="bib-tag">${esc(s.tema)}</em> <em class="bib-tag">${esc(s.familia)}</em>
      <p class="bib-nota">${esc(s.motivo)}</p>
      <a class="bib-url" href="${esc(safeHref(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a>
    </div>
    <span class="bib-actions">
      <button type="button" class="btn small primary" data-act="bib-fonte-aprovar" data-id="${esc(s.id)}">Aprovar</button>
      <button type="button" class="btn small ghost" data-act="bib-fonte-recusar" data-id="${esc(s.id)}">Recusar</button>
    </span>
  </li>`;

function BuscarFontes({ ia, buscando }) {
  if (!ia?.pronto) {
    const why = esc(`${ia?.motivo || 'IA indisponível.'} ${ia?.motivo?.includes('setup-token') ? '' : IA_HELP}`.trim());
    return `<span class="est-disabled" title="${why}"><button type="button" class="btn small primary" disabled>Procurar fontes novas</button></span>`;
  }
  return `<button type="button" class="btn small primary ${buscando ? 'is-busy' : ''}" data-act="bib-fonte-buscar" ${buscando ? 'disabled' : ''}>${buscando ? 'Procurando…' : 'Procurar fontes novas'}</button>`;
}

export function Sugeridas({ ia, sugeridas }) {
  const { lista = [], buscando = false, erro = null, aviso = null } = sugeridas || {};
  return `
  <div class="bib-sugeridas bib-body">
    <div class="bib-sugeridas-head"><h3 class="bib-sub">Sugeridas pelo Claude</h3>${BuscarFontes({ ia, buscando })}</div>
    ${when(erro, () => `<p class="bib-erro" role="alert">${esc(erro)}</p>`)}
    ${when(aviso && !erro, () => `<p class="bib-hint">${esc(aviso)}</p>`)}
    ${lista.length ? `<ul class="bib-list">${lista.map(Sugerida).join('')}</ul>` : `<p class="bib-hint">${buscando ? 'O Claude está procurando e o app confere cada feed. Pode levar alguns minutos.' : 'Nenhuma sugestão pendente. A busca roda sozinha uma vez por semana.'}</p>`}
  </div>`;
}

export function Fontes({ meta, ia, sugeridas }) {
  const fontes = meta?.fontes;
  const body = !fontes
    ? '<p class="bib-hint bib-body">Carregando…</p>'
    : `<div class="bib-table"><table><thead><tr><th>Fonte</th><th>Família</th><th>Status</th><th>Última coleta</th><th>Intervalo</th></tr></thead><tbody>${fontes.map(FonteRow).join('')}</tbody></table></div>`;
  return `
    <section class="panel" id="bib-fontes">
      <div class="panel-head"><h2>Fontes</h2><span class="uid">EST-BIB-FONTES</span></div>
      ${Sugeridas({ ia, sugeridas })}
      ${body}
    </section>`;
}

/* ---------------------------------- tela ----------------------------------- */

/** Partes redesenháveis sozinhas: id do elemento -> componente. */
export const PARTS = {
  'bib-resultados': SearchResults,
  'bib-leitor': DocReader,
  'bib-instalados': DocsInstalled,
  'bib-catalogo': DocsCatalog,
  'bib-guardados': Guardados,
  'bib-fontes': ({ estudos, sugeridas }) => Fontes({ ...(estudos || {}), sugeridas }),
};

export function Library({ estudos, biblioteca }) {
  const b = biblioteca;
  return `
  <main class="wrap est bib" id="bib">
    <header class="est-head"><div><h2>Biblioteca</h2><p class="bib-hint">Documentação offline, o que você guardou e as fontes que alimentam o Radar.</p></div><span class="uid">EST-BIB</span></header>
    ${Busca(b)}
    ${DocReader(b)}
    <div class="bib-grid">
      <div class="sections">${Guardados(b)}${Fontes({ ...(estudos || {}), sugeridas: b.sugeridas })}</div>
      <div class="bib-side">${Docs(b)}</div>
    </div>
  </main>`;
}
