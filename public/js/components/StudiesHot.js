import { esc, when } from '../core/html.js';
import { fullDate, pad, plural, timeAgo } from '../core/format.js';
import { ICON } from './icons.js';
import { isForeign, langTag, displayTitle, displaySummary } from '../state/selectors.js';
import { LangPill } from './Card.js';
import { Lesson } from './Lesson.js';
import { TranslatorButton } from './Section.js';

/**
 * Temas do Radar (o `tema` do catálogo, que chega no item como `area`), na ordem da tela,
 * com o prefixo do ID visível. Os IDs dos cinco primeiros temas vêm do MVP e não mudam.
 */
export const TEMAS = [
  { area: 'php', title: 'PHP', uid: 'EST-PHP' },
  { area: 'arquitetura', title: 'Arquitetura', uid: 'EST-ARQ' },
  { area: 'ia', title: 'IA & Claude', uid: 'EST-IA' },
  { area: 'azure', title: 'Azure', uid: 'EST-AZ' },
  { area: 'seguranca', title: 'Segurança', uid: 'EST-SEG' },
  { area: 'web', title: 'Web', uid: 'EST-WEB' },
  { area: 'dados', title: 'Dados', uid: 'EST-DADOS' },
  { area: 'devops', title: 'DevOps', uid: 'EST-DEVOPS' },
  { area: 'carreira', title: 'Carreira', uid: 'EST-CAR' },
  { area: 'geral', title: 'Geral', uid: 'EST-GER' },
];

export const STUDY_PAGE = 8;

const KNOWN_AREAS = new Set(TEMAS.map((t) => t.area));
/** Chave da seção (tema) de um item, para o idioma (`idioma:estudos-<tema>` nas preferências). */
export const langKeyOf = (item) => `estudos-${KNOWN_AREAS.has(item.area) ? item.area : 'geral'}`;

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
export function StudyCard({ item, uid, ia, open, lesson, fetching, lang = 'pt' }) {
  const summary = displaySummary(item, lang);
  const foreign = isForeign(item);
  const badge = { foreign, translated: foreign && lang === 'pt' && Boolean(item.titlePt), pending: foreign && lang === 'pt' && !item.titlePt, tag: langTag(item), act: 'est-card-lang' };
  return `
  <article class="card est-card" id="est-${item.id}" data-id="${item.id}">
    <div class="card-top"><span class="tag">${esc(item.source)}</span><span class="uid">${uid}</span></div>
    <div class="card-main">
      <h3 class="card-title"><a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(displayTitle(item, lang))}</a>${LangPill(badge)}</h3>
      ${when(summary, () => `<p class="card-summary">${esc(summary)}</p>`)}
      <div class="card-meta">
        <time datetime="${item.publishedAt}" title="${fullDate(item.publishedAt)}">${timeAgo(item.publishedAt)}</time>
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

/** O idioma vem de fora (`estudos.langOf`, ligado em views/render.js): o componente fica puro. */
const langOf = (estudos) => estudos?.langOf || (() => 'pt');

/** Idioma de um item: a escolha dele (`estudos.overrides`, id -> 'pt'|'orig'), senão a do tema. */
export const itemLangOf = (estudos, item) => estudos?.overrides?.get(item.id) || langOf(estudos)(langKeyOf(item));

function TemaSection({ tema, cards, rest, estudos }) {
  return `
  <section class="section" data-area="est-${tema.area}" id="sec-${tema.uid.toLowerCase()}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(tema.title)}</h2>
      <span class="count">${plural(tema.list.length, 'item', 'itens')}</span>
      ${TranslatorButton({ key: `estudos-${tema.area}`, lang: langOf(estudos)(`estudos-${tema.area}`), act: 'est-lang' })}
      <span class="uid">${tema.uid}</span>
    </header>
    ${cards || '<div class="empty">Nada no Radar neste tema nos últimos dias.</div>'}
    ${when(rest > 0, `<div class="section-foot"><button class="btn small" data-act="est-more" data-area="${tema.area}">Mostrar mais ${Math.min(rest, STUDY_PAGE)} de ${rest}</button></div>`)}
  </section>`;
}

const hhmm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Quando a fonte limitada tenta de novo: a hora que o servidor deu, senão a próxima volta do ritmo dela. */
const retryAt = (f) => (f.status.retryAt ? Date.parse(f.status.retryAt) : Date.parse(f.status.lastFetchAt) + (f.intervalMin || 60) * 60000);

/** Texto do status de uma fonte. Limitada (429): mantém a última contagem boa e diz quando tenta de novo. */
export function sourceInfo(f) {
  const s = f.status;
  if (!s) return 'aguardando';
  if (s.ok) return `${s.count} itens`;
  if (!/HTTP 429/.test(s.error || '')) return esc(s.error);
  return `${f.kept ? `${f.kept} itens · ` : ''}limitou, tenta de novo às ${hhmm(retryAt(f))}`;
}

const sourceRow = (f) => {
  const s = f.status;
  const limited = s && !s.ok && /HTTP 429/.test(s.error || '');
  const cls = s && !s.ok ? (limited && f.kept ? 'warn' : 'err') : '';
  return `<li class="${cls}"><i></i><span>${esc(f.nome)}</span><em>${sourceInfo(f)}</em></li>`;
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

/** Texto honesto do que está acontecendo agora (coleta lenta, tradução em lotes). */
export function progressNote(estudos) {
  const meta = estudos.meta;
  if (estudos.gaveUp) return 'A coleta está demorando; os itens aparecem quando terminar.';
  if (meta?.fetching) {
    const fontes = meta.fontes || [];
    const since = Date.parse(meta.startedAt);
    const total = meta.collecting || fontes.length; // o ritmo por fonte coleta só as devidas
    const done = fontes.filter((f) => Date.parse(f.status?.lastFetchAt) >= since).length;
    const count = since && total ? ` · ${Math.min(done, total)} de ${total} fontes` : '';
    return `Coletando fontes de estudo… (o Reddit vai devagar para não ser bloqueado)${count}`;
  }
  if (meta?.translating && meta.pendingTranslation) return `Traduzindo títulos… ${plural(meta.pendingTranslation, 'item restante', 'itens restantes')}`;
  return '';
}

const busy = (estudos) => (estudos.meta?.fetching && !estudos.gaveUp) || estudos.refreshing;

function Header({ estudos }) {
  const { meta, ia, items } = estudos;
  const note = progressNote(estudos);
  const last = meta?.lastFetchAt ? `atualizado ${timeAgo(meta.lastFetchAt)}` : 'primeira coleta em andamento';
  const iaNote = ia?.pronto ? 'Claude pronto para gerar lições' : `Lições desligadas: ${esc(ia?.motivo || 'verificando a IA…')}`;
  return `
  <header class="est-head">
    <div>
      <h2>Radar</h2>
      <p class="dateline">${plural(items?.length || 0, 'item', 'itens')} dos últimos ${meta?.retentionDays || 14} dias <span class="dot-sep"></span> ${last} <span class="dot-sep"></span> <span class="est-ia ${ia?.pronto ? 'on' : ''}" title="${esc(ia?.pronto ? '' : IA_HELP)}"><i></i>${iaNote}</span></p>
    </div>
    <button class="btn primary ${busy(estudos) ? 'is-busy' : ''}" data-act="est-refresh">${ICON.refresh}Atualizar</button>
    <span class="uid">EST-RADAR</span>
    ${when(note, () => `<p class="est-progress" role="status">${esc(note)}</p>`)}
  </header>`;
}

/** Card pronto para desenhar, com a lição se aberta. */
export function studyCardHtml(estudos, item, uid, now = Date.now()) {
  const open = estudos.open.has(item.id);
  const entry = estudos.lessons.get(item.id);
  const view = estudos.views.get(item.id) || { hints: 0, solution: false, answers: {} };
  const seconds = entry?.started ? Math.round((now - entry.started) / 1000) : 0;
  const lesson = open ? Lesson({ uid, entry, view, seconds }) : '';
  return StudyCard({ item, uid, ia: estudos.ia, open, lesson, fetching: busy(estudos), lang: itemLangOf(estudos, item) });
}

/**
 * View da Feira de Estudos (Radar): itens agrupados por tema.
 * props: sub, estudos ({ items, meta, ia, open, lessons, views, limits, error })
 */
export function StudiesHot({ estudos }) {
  if (!estudos?.items) {
    const msg = estudos?.error ? `Não foi possível carregar: ${esc(estudos.error)}` : 'Carregando o Radar…';
    return `<main class="wrap est"><section class="welcome"><span class="uid">EST-RADAR</span><h2>Radar</h2><p>${msg}</p></section></main>`;
  }
  const grupos = groupByTema(estudos.items);
  const sections = grupos
    .map((tema) => {
      const shown = tema.list.slice(0, estudos.limits[tema.area] || STUDY_PAGE);
      const cards = shown.map((item, i) => studyCardHtml(estudos, item, `${tema.uid}-${pad(i + 1)}`)).join('');
      return TemaSection({ tema, cards, rest: tema.list.length - shown.length, estudos });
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
