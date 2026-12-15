/* Desenha a interface a partir do estado. Só lê o estado; quem muda são os hooks. */
import { Card } from '../components/Card.js';
import { AiUsageChip, alertLevel } from '../components/AiUsage.js';
import { PARTS } from '../components/Library.js';
import { Dateline } from '../components/Dateline.js';
import { ListenButton, listenLabel } from '../components/ListenButton.js';
import { LiveItem, liveSubtitle } from '../components/LiveList.js';
import { QuoteGroup, QuotesTicker } from '../components/Quotes.js';
import { Reader } from '../components/Reader.js';
import { Section } from '../components/Section.js';
import { studyCardHtml } from '../components/StudiesHot.js';
import { Sidebar } from '../components/Sidebar.js';
import { SourceOptions, SourceRow, sourcesHealth } from '../components/SourcesPanel.js';
import { TagChips } from '../components/Tag.js';
import { $, $$, sectionKeyOf, toElement } from '../core/dom.js';
import { pad, timeAgo } from '../core/format.js';
import { markText } from '../lib/search.js';
import { highlight, listenState, ttsAvailable } from '../player/player.js';
import { PAGE } from '../state/constants.js';
import { FEIRAS, sidebarCounts } from '../state/feiras.js';
import { itemLang, readerLang, sectionLang } from '../state/language.js';
import { currentRoute } from '../state/routes.js';
import {
  cardTags,
  displaySummary,
  displayTitle,
  filtersActive,
  findItem,
  isForeign,
  langTag,
  liveItems,
  readerBlocks,
  sectionLists,
  sourceNames,
  sourcesByHealth,
  unreadCount,
} from '../state/selectors.js';
import { state } from '../state/state.js';

/** Texto escapado com o termo da busca marcado. */
const highlightQuery = (text) => markText(text, state.filters.q);

function listenButton(sourceId, act, title) {
  return ttsAvailable ? ListenButton({ sourceId, act, title, state: listenState(sourceId) }) : '';
}

/* --------------------------------- cards ---------------------------------- */

function readerHtml(item, uid, key) {
  const article = state.articles.get(item.id);
  const lang = readerLang(item, key);
  return Reader({
    item,
    uid,
    key,
    article,
    lang,
    blocks: article?.blocks ? readerBlocks(article, lang) : [],
    foreign: isForeign(item),
    listenButton: listenButton(`art|${key}|${item.id}`, 'listen-article', 'Ouvir a matéria'),
    highlight: highlightQuery,
  });
}

function cardHtml(item, uid, key) {
  const lang = itemLang(item, key);
  const foreign = isForeign(item);
  const translated = foreign && lang === 'pt' && Boolean(item.titlePt);
  const pending = foreign && lang === 'pt' && !item.titlePt;
  const expanded = state.expanded.has(item.id);
  return Card({
    item,
    uid,
    key,
    title: displayTitle(item, lang),
    summary: displaySummary(item, lang),
    tags: cardTags(state.tagMap, item),
    badge: { foreign, translated, pending, tag: langTag(item) },
    expanded,
    fav: state.favIds.has(item.id),
    read: state.readIds.has(item.id),
    isNew: state.newIds.has(item.id),
    reader: expanded ? readerHtml(item, uid, key) : '',
    highlight: highlightQuery,
  });
}

function sectionHtml(section) {
  const shown = section.list.slice(0, state.limits[section.key] || PAGE);
  return Section({
    section,
    cards: shown.map((item, i) => cardHtml(item, `${section.uidPrefix}-${pad(i + 1)}`, section.key)).join(''),
    rest: section.list.length - shown.length,
    page: PAGE,
    lang: sectionLang(section.key),
    hasForeign: section.list.some(isForeign),
    listenButton: listenButton(`sec|${section.key}`, 'listen-section', 'Ouvir as manchetes desta seção'),
    unread: unreadCount(state, section.list),
    confirming: state.confirmReadSection === section.key,
  });
}

/* --------------------------------- regiões -------------------------------- */

export function renderSections() {
  $('#sections').innerHTML = sectionLists(state).map(sectionHtml).join('');
  highlight();
}

/** Re-renderiza só os cards de uma notícia, preservando o UID que cada um tinha. */
export function rerenderCard(id) {
  const item = findItem(state, id);
  for (const el of $$(`.card[data-id="${id}"]`)) {
    if (!item) continue;
    const uid = $('.card-top .uid', el)?.textContent || '';
    el.replaceWith(toElement(cardHtml(item, uid, sectionKeyOf(el))));
  }
  highlight();
}

export function renderLive() {
  const editionAt = Date.parse(state.meta?.editionAt || 0);
  $('#live-list').innerHTML = liveItems(state)
    .map((item, index) =>
      LiveItem({
        item,
        index,
        title: displayTitle(item, sectionLang(`${item.regiao}-${item.area}`)),
        isNew: state.newIds.has(item.id),
        isFresh: Boolean(editionAt) && Date.parse(item.firstSeenAt) > editionAt,
        isRead: state.readIds.has(item.id),
        highlight: highlightQuery,
      }),
    )
    .join('');
  $('#live-sub').textContent = liveSubtitle({ connected: state.connected, liveIntervalMin: state.meta?.liveIntervalMin });
}

export function renderDateline() {
  if (!state.meta) return;
  $('#dateline').innerHTML = Dateline(state.meta);
  $('#btn-refresh').classList.toggle('is-busy', Boolean(state.meta.fetching));
}

/** Redesenha a lateral; se o foco do teclado estava nela, volta para o mesmo link. */
export function renderSidebar() {
  const lateral = $('#lateral');
  const focused = lateral.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
  lateral.innerHTML = Sidebar({ feiras: FEIRAS, route: currentRoute(state), counts: sidebarCounts(state) });
  if (focused) $(`a[href="${focused}"]`, lateral)?.focus();
}

/** Container da feira (`#feira-<id>`); o de uma feira com view é criado na primeira vez. */
function feiraEl(feira) {
  const el = $(`.hub > [data-feira="${feira.id}"]`);
  if (el) return el;
  const created = toElement(`<div class="feira" id="feira-${feira.id}" data-feira="${feira.id}" hidden></div>`);
  $('.hub').append(created);
  return created;
}

/** Desenha a view da feira na primeira vez e quando o subgrupo muda; voltar para ela não redesenha. */
function drawView(feira, el, force = false) {
  const sub = state.subs[feira.id];
  if (!feira.view || (!force && el.dataset.sub === String(sub))) return;
  el.dataset.sub = String(sub);
  keepingFocus(el, () => (el.innerHTML = feira.view({ sub, estudos: estudosProps(), biblioteca: state.biblioteca, iaUso: state.iaUso })));
}

/**
 * Campo de formulário com foco dentro de `root` (ex.: a nota do "Usar no trampo"): depois do redesenho,
 * devolve o foco e o cursor ao campo de mesmo card e mesmo `name`. O texto vem do rascunho no estado.
 */
function keepingFocus(root, redraw) {
  const active = document.activeElement;
  const field = active?.name && root.contains(active) ? { card: active.closest('.est-card')?.id, name: active.name, start: active.selectionStart, end: active.selectionEnd } : null;
  redraw();
  if (!field?.card) return;
  const again = document.querySelector(`#${CSS.escape(field.card)} [name="${CSS.escape(field.name)}"]`);
  if (!again) return;
  again.focus();
  again.setSelectionRange?.(field.start, field.end);
}

/** Estado de Estudos para as views, com o idioma da seção (preferência) ligado. */
const estudosProps = () => ({ ...state.estudos, langOf: sectionLang, overrides: state.articleLang });

/** Redesenha a Feira de Estudos (dados novos). Escondida, só fica marcada para desenhar ao abrir. */
export function renderEstudos() {
  const feira = FEIRAS.find((f) => f.id === 'estudos');
  const el = feiraEl(feira);
  if (el.hidden) return void delete el.dataset.sub;
  if (el.dataset.sub === 'biblioteca') return renderBiblioteca(['bib-fontes']); // só as fontes dependem do feed: a busca não perde o foco
  drawView(feira, el, true);
}

/** Uso da IA: o selo IA-HOJE do topo sempre; o painel só se estiver aberto (escondido, desenha ao abrir). */
export function renderIaUso() {
  const chip = $('#ia-chip');
  if (chip) {
    chip.innerHTML = AiUsageChip(state.iaUso);
    chip.hidden = !chip.innerHTML;
    chip.dataset.nivel = alertLevel(state.iaUso);
  }
  const feira = FEIRAS.find((f) => f.id === 'ia');
  const el = feiraEl(feira);
  if (el.hidden) return void delete el.dataset.sub;
  drawView(feira, el, true);
}

/** Redesenha partes da Biblioteca (ids `bib-*`, ver PARTS) sem mexer no resto, para a busca manter o foco. */
export function renderBiblioteca(ids) {
  const props = { ...state.biblioteca, estudos: estudosProps() };
  for (const id of ids) document.getElementById(id)?.replaceWith(toElement(PARTS[id](props)));
}

/** Redesenha só o card de um item de estudo, mantendo o ID visível que ele tinha. */
export function rerenderStudyCard(id) {
  const el = document.getElementById(`est-${id}`);
  const item = state.estudos.items?.find((i) => i.id === id);
  if (!el || !item) return;
  const uid = $('.card-top .uid', el)?.textContent || '';
  keepingFocus(el, () => el.replaceWith(toElement(studyCardHtml(estudosProps(), item, uid))));
}

function showFeira(feira) {
  const el = feiraEl(feira);
  el.hidden = feira.id !== state.feira;
  if (!el.hidden) drawView(feira, el);
}

/**
 * Mostra só a feira aberta (e os botões do topo que são dela). Feira sem view (Notícias)
 * só troca `hidden`: o conteúdo nunca é redesenhado aqui, para não perder leitor, busca e player.
 */
export function renderFeira() {
  for (const feira of FEIRAS) showFeira(feira);
  for (const el of $$('[data-feira-only]')) el.hidden = el.dataset.feiraOnly !== state.feira;
}

/** Conteúdo de uma feira depois de trocar o subgrupo: a view dela, ou tudo das notícias (HTML fixo). */
export function renderContent(id) {
  const feira = FEIRAS.find((f) => f.id === id);
  if (feira?.view) return drawView(feira, feiraEl(feira));
  renderAll();
}

export function renderSources() {
  $('#src-health').textContent = sourcesHealth(state.sources);
  $('#src-list').innerHTML = sourcesByHealth(state.sources).map(SourceRow).join('');
  $('#f-source').innerHTML = SourceOptions({ names: sourceNames(state.sources), selected: state.filters.source });
}

export function renderTagChips() {
  $('#f-tags').innerHTML = TagChips({ tags: state.tags, selected: state.filters.tags });
}

/**
 * Carrossel COTACOES: some se não houver cotações (desligadas ou sem rede). Na atualização
 * troca só os números, para o carrossel não voltar ao começo.
 */
export function renderQuotes() {
  $('#quotes-bar').hidden = !state.quotes.length;
  const groups = $$('#quotes .quotes-group');
  const sameSize = groups.length && $$('.quote', groups[0]).length === state.quotes.length;
  if (!sameSize) return void ($('#quotes').innerHTML = QuotesTicker(state.quotes));
  for (const group of groups) group.innerHTML = QuoteGroup(state.quotes);
}

export function renderConnection() {
  const conn = $('#conn');
  conn.classList.toggle('on', state.connected);
  $('span', conn).textContent = state.connected ? 'ao vivo' : 'offline';
}

export function renderAll() {
  renderDateline();
  renderSidebar();
  renderSections();
  renderLive();
  renderConnection();
  $('#f-clear').hidden = !filtersActive(state.filters);
  $('#f-hide-read').setAttribute('aria-pressed', String(state.hideRead));
}

/** Campos da barra de filtros refletem o estado (ex.: depois de "Limpar filtros"). */
export function syncFilterInputs() {
  $('#f-q').value = state.filters.q;
  $('#f-hours').value = String(state.filters.hours);
  $('#f-source').value = state.filters.source;
  renderTagChips();
}

/** Botões "Ouvir" mostram Ouvir / Pausar / Continuar conforme o player. */
export function syncListenButtons() {
  for (const btn of $$('[data-listen]')) {
    const now = listenState(btn.dataset.listen);
    btn.setAttribute('aria-pressed', String(now === 'playing'));
    $('.lbl', btn).textContent = listenLabel(now);
  }
}

/** Atualiza os "há X min" sem redesenhar os cards. */
export function refreshRelativeTimes() {
  for (const t of $$('.card-meta time')) t.textContent = timeAgo(t.getAttribute('datetime'));
  renderDateline();
}
