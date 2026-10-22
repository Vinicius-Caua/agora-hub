import { esc, when } from '../core/html.js';
import { fullDate, pad, plural, timeAgo } from '../core/format.js';
import { ICON } from './icons.js';
import { Lesson } from './Lesson.js';

/** Temas da Feira de Estudos, na ordem da tela, com o prefixo do ID visível. */
export const TEMAS = [
  { area: 'php', title: 'PHP', uid: 'EST-PHP' },
  { area: 'arquitetura', title: 'Arquitetura', uid: 'EST-ARQ' },
  { area: 'ia', title: 'IA & Claude', uid: 'EST-IA' },
  { area: 'azure', title: 'Azure', uid: 'EST-AZ' },
  { area: 'geral', title: 'Geral', uid: 'EST-GER' },
];

export const STUDY_PAGE = 8;

const IA_HELP = 'Para ligar: rode "claude setup-token" no seu terminal, cole o token em CLAUDE_CODE_OAUTH_TOKEN no .env e suba o container ia.';

/**
 * Intercala as fontes (o mais novo de cada uma, depois o segundo de cada…), para uma fonte
 * que publica muito (ex.: DEV) não tomar o tema inteiro. `items` já vem do mais novo ao mais antigo.
 */
export function interleaveSources(items) {
  const bySource = new Map();
  for (const item of items) bySource.set(item.sourceId, [...(bySource.get(item.sourceId) || []), item]);
  const queues = [...bySource.values()];
  const out = [];
  for (let round = 0; out.length < items.length; round++) for (const q of queues) if (q[round]) out.push(q[round]);
  return out;
}

/** Itens por tema (tema desconhecido vai para Geral), com as fontes intercaladas. */
export function groupByTema(items = []) {
  const known = new Set(TEMAS.map((t) => t.area));
  return TEMAS.map((tema) => ({ ...tema, list: interleaveSources(items.filter((i) => (known.has(i.area) ? i.area : 'geral') === tema.area)) }));
}

function StudyButton({ ia, open }) {
  if (!ia?.pronto) {
    const why = esc(`${ia?.motivo || 'IA indisponível.'} ${ia?.motivo?.includes('setup-token') ? '' : IA_HELP}`.trim());
    return `<span class="est-disabled" title="${why}"><button class="btn small primary" disabled>${ICON.read}Estudar isto</button></span>`;
  }
  return `<button class="btn small ${open ? '' : 'primary'}" data-act="est-study" aria-expanded="${open}">${open ? `${ICON.up}Fechar lição` : `${ICON.read}Estudar isto`}</button>`;
}

/**
 * Card de um item de estudo (mesmo visual do card de notícia).
 * props: item, uid, ia ({ pronto, motivo }), open, lesson (HTML do leitor), fetching
 */
export function StudyCard({ item, uid, ia, open, lesson, fetching }) {
  return `
  <article class="card est-card" id="est-${item.id}" data-id="${item.id}">
    <div class="card-top"><span class="tag">${esc(item.source)}</span><span class="uid">${uid}</span></div>
    <div class="card-main">
      <h3 class="card-title"><a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a></h3>
      ${when(item.summary, () => `<p class="card-summary">${esc(item.summary)}</p>`)}
      <div class="card-meta">
        <time datetime="${item.publishedAt}" title="${fullDate(item.publishedAt)}">${timeAgo(item.publishedAt)}</time>
        <span class="lang">${esc((item.idioma || 'en').toUpperCase())}</span>
      </div>
    </div>
    <div class="card-actions">
      ${StudyButton({ ia, open })}
      <a class="btn small ghost" href="${esc(item.link)}" target="_blank" rel="noopener">${ICON.ext}Abrir no site</a>
      <button class="btn small ghost ${fetching ? 'is-busy' : ''}" data-act="est-refresh" title="Buscar de novo todas as fontes de estudo">${ICON.refresh}Atualizar</button>
    </div>
    ${when(open, lesson)}
  </article>`;
}

function TemaSection({ tema, cards, rest }) {
  return `
  <section class="section" data-area="est-${tema.area}" id="sec-${tema.uid.toLowerCase()}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(tema.title)}</h2>
      <span class="count">${plural(tema.list.length, 'item', 'itens')}</span>
      <span class="uid">${tema.uid}</span>
    </header>
    ${cards || '<div class="empty">Nada em alta neste tema nos últimos dias.</div>'}
    ${when(rest > 0, `<div class="section-foot"><button class="btn small" data-act="est-more" data-area="${tema.area}">Mostrar mais ${Math.min(rest, STUDY_PAGE)} de ${rest}</button></div>`)}
  </section>`;
}

const sourceRow = (f) => {
  const s = f.status;
  const cls = s && !s.ok ? 'err' : '';
  const info = !s ? 'aguardando' : s.ok ? `${s.count} itens` : esc(s.error);
  return `<li class="${cls}"><i></i><span>${esc(f.nome)}</span><em>${info}</em></li>`;
};

function Aside({ grupos, meta }) {
  const fontes = meta?.fontes || [];
  const ok = fontes.filter((f) => f.status?.ok).length;
  const temas = grupos
    .map((g) => `<li><a href="#sec-${g.uid.toLowerCase()}" data-act="est-jump" data-target="sec-${g.uid.toLowerCase()}"><span>${esc(g.title)}</span><em>${g.list.length}</em></a></li>`)
    .join('');
  return `
  <aside class="aside est-aside">
    <section class="panel">
      <div class="panel-head"><h2>Temas</h2><span class="uid">EST-TEMAS</span></div>
      <ul class="src-list est-temas">${temas}</ul>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Fontes</h2><span class="src-health">${ok} de ${fontes.length} ok</span><span class="uid">EST-FONTES</span></div>
      <ul class="src-list">${fontes.map(sourceRow).join('')}</ul>
    </section>
  </aside>`;
}

function Header({ estudos }) {
  const { meta, ia, items } = estudos;
  const last = meta?.lastFetchAt ? `atualizado ${timeAgo(meta.lastFetchAt)}` : 'primeira coleta em andamento';
  const iaNote = ia?.pronto ? 'Claude pronto para gerar lições' : `Lições desligadas: ${esc(ia?.motivo || 'verificando a IA…')}`;
  return `
  <header class="est-head">
    <div>
      <h2>Em alta</h2>
      <p class="dateline">${plural(items?.length || 0, 'item', 'itens')} dos últimos ${meta?.retentionDays || 14} dias <span class="dot-sep"></span> ${last} <span class="dot-sep"></span> <span class="est-ia ${ia?.pronto ? 'on' : ''}" title="${esc(ia?.pronto ? '' : IA_HELP)}"><i></i>${iaNote}</span></p>
    </div>
    <button class="btn primary ${meta?.fetching || estudos.refreshing ? 'is-busy' : ''}" data-act="est-refresh">${ICON.refresh}Atualizar</button>
    <span class="uid">EST-ALTA</span>
  </header>`;
}

/** Card pronto para desenhar, com a lição se aberta. */
export function studyCardHtml(estudos, item, uid, now = Date.now()) {
  const open = estudos.open.has(item.id);
  const entry = estudos.lessons.get(item.id);
  const view = estudos.views.get(item.id) || { hints: 0, solution: false, answers: {} };
  const seconds = entry?.started ? Math.round((now - entry.started) / 1000) : 0;
  const lesson = open ? Lesson({ uid, entry, view, seconds }) : '';
  return StudyCard({ item, uid, ia: estudos.ia, open, lesson, fetching: estudos.meta?.fetching || estudos.refreshing });
}

/**
 * View da Feira de Estudos ("Em alta"): itens agrupados por tema.
 * props: sub, estudos ({ items, meta, ia, open, lessons, views, limits, error })
 */
export function StudiesHot({ estudos }) {
  if (!estudos?.items) {
    const msg = estudos?.error ? `Não foi possível carregar: ${esc(estudos.error)}` : 'Carregando o que está em alta…';
    return `<main class="wrap est"><section class="welcome"><span class="uid">EST-ALTA</span><h2>Em alta</h2><p>${msg}</p></section></main>`;
  }
  const grupos = groupByTema(estudos.items);
  const sections = grupos
    .map((tema) => {
      const shown = tema.list.slice(0, estudos.limits[tema.area] || STUDY_PAGE);
      const cards = shown.map((item, i) => studyCardHtml(estudos, item, `${tema.uid}-${pad(i + 1)}`)).join('');
      return TemaSection({ tema, cards, rest: tema.list.length - shown.length });
    })
    .join('');
  return `
  <main class="wrap est">
    ${Header({ estudos })}
    <div class="layout">
      <div class="sections">${sections}</div>
      ${Aside({ grupos, meta: estudos.meta })}
    </div>
  </main>`;
}
