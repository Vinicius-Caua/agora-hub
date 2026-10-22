/* Desenha a interface a partir do estado. Só lê o estado; quem muda são os hooks. */
import { Card } from '../components/Card.js';
import { Dateline } from '../components/Dateline.js';
import { ListenButton, listenLabel } from '../components/ListenButton.js';
import { LiveItem, liveSubtitle } from '../components/LiveList.js';
import { QuoteGroup, QuotesTicker } from '../components/Quotes.js';
import { Reader } from '../components/Reader.js';
import { Section } from '../components/Section.js';
import { Sidebar } from '../components/Sidebar.js';
import { SourceOptions, SourceRow, sourcesHealth } from '../components/SourcesPanel.js';
import { StudiesWelcome } from '../components/StudiesWelcome.js';
import { TagChips } from '../components/Tag.js';
import { $, $$, sectionKeyOf, toElement } from '../core/dom.js';
import { pad, timeAgo } from '../core/format.js';
import { markText } from '../lib/search.js';
import { highlight, listenState, ttsAvailable } from '../player/player.js';
import { PAGE } from '../state/constants.js';
import { FEIRAS } from '../state/feiras.js';
import { readerLang, sectionLang } from '../state/language.js';
import { currentRoute } from '../state/routes.js';
import {
  cardTags,
  countByRegion,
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
  const lang = sectionLang(key);
  const foreign = isForeign(item);
  const translated = foreign && lang === 'pt' && Boolean(item.titlePt);
  const expanded = state.expanded.has(item.id);
  return Card({
    item,
    uid,
    key,
    title: displayTitle(item, lang),
    summary: displaySummary(item, lang),
    tags: cardTags(state.tagMap, item),
    badge: { foreign, translated, lang, tag: langTag(item) },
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
  const counts = { nacional: countByRegion(state, 'nacional'), global: countByRegion(state, 'global'), favoritos: state.favIds.size };
  lateral.innerHTML = Sidebar({ feiras: FEIRAS, route: currentRoute(state), counts });
  if (focused) $(`a[href="${focused}"]`, lateral)?.focus();
}

/**
 * Mostra só a feira aberta (e os botões do topo que são dela). Só troca `hidden`:
 * o conteúdo das notícias nunca é redesenhado aqui, para não perder leitor, busca e player.
 */
export function renderFeira() {
  for (const el of $$('.hub > [data-feira]')) el.hidden = el.dataset.feira !== state.feira;
  for (const el of $$('[data-feira-only]')) el.hidden = el.dataset.feiraOnly !== state.feira;
  const studies = $('#feira-estudos');
  if (!studies.childElementCount) studies.innerHTML = StudiesWelcome();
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
