import { esc, safeHref, when } from '../core/html.js';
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

export const IA_HELP = 'Para ligar: crie uma chave em aistudio.google.com/apikey, cole em GEMINI_API_KEY no .env e rode "docker compose up -d --build ia app".';

export const ABAS = [
  { id: 'perfil', nome: 'Para você' },
  { id: 'recentes', nome: 'Mais recentes' },
];
export const abaOf = (estudos) => (ABAS.some((a) => a.id === estudos?.aba) ? estudos.aba : ABAS[0].id);

const byDate = (a, b) => b.publishedAt.localeCompare(a.publishedAt);
const byScore = (a, b) => (b.score || 0) - (a.score || 0) || byDate(a, b);

/** A mesma história vem de várias fontes: um card (o líder) e os outros viram "também em". */
export function groupedCards(items = []) {
  const others = new Map();
  for (const item of items) if (item.grupoId && item.grupoId !== item.id) others.set(item.grupoId, [...(others.get(item.grupoId) || []), item]);
  const leads = items.filter((i) => !i.grupoId || i.grupoId === i.id);
  return leads.map((lead) => ({ lead, also: others.get(lead.id) || [] }));
}

/** Líderes por tema (tema desconhecido vai para Geral), do mais novo ao mais antigo. */
export function groupByTema(cards = []) {
  const known = new Set(TEMAS.map((t) => t.area));
  return TEMAS.map((tema) => ({ ...tema, list: cards.filter((c) => (known.has(c.lead.area) ? c.lead.area : 'geral') === tema.area).sort((a, b) => byDate(a.lead, b.lead)) }));
}

function StudyButton({ ia, open }) {
  if (!ia?.pronto) {
    const why = esc(`${ia?.motivo || 'IA indisponível.'} ${ia?.motivo?.includes('GEMINI_API_KEY') ? '' : IA_HELP}`.trim());
    return `<span class="est-disabled" title="${why}"><button class="btn small primary" disabled>${ICON.read}Estudar isto</button></span>`;
  }
  return `<button class="btn small ${open ? '' : 'primary'}" data-act="est-study" aria-expanded="${open}">${open ? `${ICON.up}Fechar lição` : `${ICON.read}Estudar isto`}</button>`;
}

/** "Usar no trampo": botão (marcado quando guardado), formulário inline e a nota guardada. */
function TrampoButton(guardado) {
  return `<button class="btn small ghost ${guardado ? 'is-on' : ''}" data-act="est-trampo" aria-pressed="${Boolean(guardado)}" title="Guardar com uma nota para aplicar no trabalho">${ICON.star}${guardado ? 'Guardado' : 'Usar no trampo'}</button>`;
}

/** O rascunho (o que já foi digitado) vence o que estava guardado: o redesenho do card não apaga o texto. */
function TrampoForm(guardado, draft) {
  const nota = draft?.nota ?? guardado?.nota ?? '';
  const projeto = draft?.projeto ?? guardado?.projeto ?? '';
  return `<div class="est-trampo-form">
    <label>Nota <textarea name="nota" rows="2" maxlength="1000" placeholder="Onde e como aplicar isto no trabalho?">${esc(nota)}</textarea></label>
    <label>Projeto (opcional) <input name="projeto" type="text" maxlength="100" value="${esc(projeto)}"></label>
    <div class="les-row"><button class="btn small primary" data-act="est-trampo-save">Salvar</button><button class="btn small ghost" data-act="est-trampo-cancel">Cancelar</button></div>
  </div>`;
}

function TrampoNota(guardado) {
  return `<div class="est-trampo-nota"><span><strong>No trampo${guardado.projeto ? ` · ${esc(guardado.projeto)}` : ''}:</strong> ${esc(guardado.nota)}</span><button class="btn small ghost" data-act="est-trampo-remove">Remover</button></div>`;
}

const Trampo = ({ guardado, formOpen, draft }) => (formOpen ? TrampoForm(guardado, draft) : guardado ? TrampoNota(guardado) : '');

/**
 * Card de um item de estudo (mesmo visual do card de notícia).
 * props: item, uid, ia ({ pronto, motivo }), open, lesson (HTML do leitor), fetching, also (os outros itens da mesma história),
 * guardado, formOpen e draft ({ nota, projeto } digitados no formulário "Usar no trampo")
 */
export function StudyCard({ item, uid, ia, open, lesson, fetching, lang = 'pt', also = [], guardado, formOpen = false, draft }) {
  const summary = displaySummary(item, lang);
  const foreign = isForeign(item);
  const badge = { foreign, translated: foreign && lang === 'pt' && Boolean(item.titlePt), pending: foreign && lang === 'pt' && !item.titlePt, tag: langTag(item), act: 'est-card-lang' };
  return `
  <article class="card est-card" id="est-${item.id}" data-id="${item.id}">
    <div class="card-top"><span class="tag">${esc(item.source)}</span><span class="uid">${uid}</span></div>
    <div class="card-main">
      <h3 class="card-title"><a href="${esc(safeHref(item.link))}" target="_blank" rel="noopener">${esc(displayTitle(item, lang))}</a>${LangPill(badge)}</h3>
      ${when(summary, () => `<p class="card-summary">${esc(summary)}</p>`)}
      ${when(item.resumo3, () => `<p class="est-resumo3"><span class="est-claude">Resumo da IA</span>${esc(item.resumo3)}</p>`)}
      <div class="card-meta">
        <time datetime="${item.publishedAt}" title="${fullDate(item.publishedAt)}">${timeAgo(item.publishedAt)}</time>
      </div>
      ${when(also.length, () => `<p class="est-also">também em: ${also.map((o) => `<a href="${esc(safeHref(o.link))}" target="_blank" rel="noopener">${esc(o.source)}</a>`).join(', ')}</p>`)}
    </div>
    <div class="card-actions">
      ${StudyButton({ ia, open })}
      ${TrampoButton(guardado)}
      <a class="btn small ghost" href="${esc(safeHref(item.link))}" target="_blank" rel="noopener">${ICON.ext}Abrir no site</a>
      <button class="btn small ghost ${fetching ? 'is-busy' : ''}" data-act="est-refresh" title="Buscar de novo todas as fontes de estudo">${ICON.refresh}Atualizar</button>
    </div>
    ${Trampo({ guardado, formOpen, draft })}
    ${when(open, lesson)}
  </article>`;
}

/** O idioma vem de fora (`estudos.langOf`, ligado em views/render.js): o componente fica puro. */
const langOf = (estudos) => estudos?.langOf || (() => 'pt');

/** Idioma de um item: a escolha dele (`estudos.overrides`, id -> 'pt'|'orig'), senão a do tema. */
export const itemLangOf = (estudos, item) => estudos?.overrides?.get(item.id) || langOf(estudos)(langKeyOf(item));

/** Abas do Radar: ordem pelo seu perfil ou pela data. */
function Tabs({ aba }) {
  const tabs = ABAS.map((a) => `<button class="est-tab" role="tab" data-act="est-aba" data-aba="${a.id}" aria-selected="${a.id === aba}">${a.nome}</button>`).join('');
  return `<div class="est-tabs" role="tablist" aria-label="Ordem do Radar">${tabs}</div>`;
}

/** "Para você": uma lista só, do que mais importa para o perfil (config/perfil.json). */
function PerfilSection({ cards, rest, estudos }) {
  return `
  <section class="section" data-area="est-perfil" id="sec-est-radar">
    <header class="section-head">
      <span class="rule"></span>
      <h2>Para você</h2>
      <span class="count">${plural(cards.length + rest, 'história', 'histórias')}</span>
      <span class="uid">EST-RADAR-LISTA</span>
    </header>
    ${cards.join('') || '<div class="empty">Nada no Radar nos últimos dias.</div>'}
    ${when(rest > 0, `<div class="section-foot"><button class="btn small" data-act="est-more" data-area="perfil">Mostrar mais ${Math.min(rest, STUDY_PAGE)} de ${rest}</button></div>`)}
  </section>`;
}

function TemaSection({ tema, cards, rest, estudos }) {
  return `
  <section class="section" data-area="est-${tema.area}" id="sec-${tema.uid.toLowerCase()}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(tema.title)}</h2>
      <span class="count">${plural(tema.list.length, 'história', 'histórias')}</span>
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
    .map((g) => {
      const inner = `<span>${esc(g.title)}</span><em>${g.list.length}</em>`;
      const id = `sec-${g.uid.toLowerCase()}`;
      return `<li><a href="#${id}" data-act="est-jump" data-target="${id}" title="Ver ${esc(g.title)} em Mais recentes">${inner}</a></li>`; // na aba Para você, o pulo troca para Mais recentes (a que tem seções por tema)
    })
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
  const iaNote = ia?.pronto ? 'IA pronta para gerar lições' : `Lições desligadas: ${esc(ia?.motivo || 'verificando a IA…')}`;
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
export function studyCardHtml(estudos, item, uid, now = Date.now(), also = groupedCards(estudos.items).find((c) => c.lead.id === item.id)?.also || []) {
  const open = estudos.open.has(item.id);
  const entry = estudos.lessons.get(item.id);
  const view = estudos.views.get(item.id) || { hints: 0, solution: false, answers: {} };
  const seconds = entry?.started ? Math.round((now - entry.started) / 1000) : 0;
  const lesson = open ? Lesson({ uid, entry, view, seconds }) : '';
  return StudyCard({ item, uid, ia: estudos.ia, open, lesson, fetching: busy(estudos), lang: itemLangOf(estudos, item), also, guardado: estudos.guardados?.get(item.id), formOpen: Boolean(estudos.trampo?.has(item.id)), draft: estudos.rascunhos?.get(item.id) });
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
  const aba = abaOf(estudos);
  const cards = groupedCards(estudos.items);
  const grupos = groupByTema(cards);
  const body = aba === 'perfil' ? perfilBody(estudos, cards) : temasBody(estudos, grupos);
  return `
  <main class="wrap est">
    ${Header({ estudos })}
    ${Tabs({ aba })}
    <div class="layout">
      <div class="sections">${body}</div>
      ${Aside({ grupos, meta: estudos.meta })}
    </div>
  </main>`;
}

const cardOf = (estudos, { lead, also }, uid) => studyCardHtml(estudos, lead, uid, Date.now(), also);

function perfilBody(estudos, cards) {
  const ranked = [...cards].sort((a, b) => byScore(a.lead, b.lead));
  const shown = ranked.slice(0, estudos.limits?.perfil || STUDY_PAGE);
  const html = shown.map((c, i) => cardOf(estudos, c, `EST-RADAR-${pad(i + 1)}`));
  return PerfilSection({ cards: html, rest: ranked.length - shown.length, estudos });
}

function temasBody(estudos, grupos) {
  return grupos
    .map((tema) => {
      const shown = tema.list.slice(0, estudos.limits?.[tema.area] || STUDY_PAGE);
      const cards = shown.map((c, i) => cardOf(estudos, c, `${tema.uid}-${pad(i + 1)}`)).join('');
      return TemaSection({ tema, cards, rest: tema.list.length - shown.length, estudos });
    })
    .join('');
}
