/* =========================================================================
   Feira de Notícias Mundiais — front-end (JS puro, sem build)
   ========================================================================= */

import { activeId, highlight, initPlayer, onPlayerChange, play, playingId, ttsAvailable } from './leitor.js';

const AREAS = [
  { id: 'tecnologia', nome: 'Tecnologia & IA', sigla: 'TEC' },
  { id: 'geral', nome: 'Geral & Política', sigla: 'GER' },
  { id: 'mercado', nome: 'Mercado', sigla: 'MER' },
];
const TAB_SIGLA = { nacional: 'NAC', global: 'GLO', favoritos: 'FAV' };
const PAGE = 8;

const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(`feira:${k}`);
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`feira:${k}`, v);
    } catch {}
  },
};

const state = {
  items: [],
  meta: null,
  tags: [],
  tagMap: {},
  sources: [],
  favIds: new Set(),
  favItems: [],
  tab: store.get('aba', 'nacional'),
  filters: { q: '', hours: 24, source: '', tags: new Set() },
  limits: {},
  expanded: new Set(),
  articles: new Map(),
  articleLang: new Map(), // id -> 'pt' | 'orig' (escolha manual no leitor)
  langMode: {}, // seção -> 'pt' | 'orig'
  newIds: new Set(),
  connected: false,
};

/* ------------------------------ utilidades ------------------------------- */

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
function timeAgo(iso) {
  const diff = (Date.parse(iso) - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
const hhmm = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

function toast(msg, action) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => {
      action.run();
      el.remove();
    };
    el.append(b);
  }
  $('#toasts').append(el);
  setTimeout(() => el.remove(), action ? 9000 : 4000);
}

const ICON = {
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 15 6-6 6 6"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  speak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  lang: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 8-6 9M13 21l4-9 4 9M14.5 18h5"/></svg>',
};

/* --------------------------- dados e filtros ----------------------------- */

const isForeign = (it) => it.idioma && it.idioma !== 'pt';
const langTag = (it) => (it.idioma || 'en').toUpperCase();

/** Idioma de uma seção: traduzido por padrão, até o botão Tradutor mandar mostrar o original. */
function sectionLang(key) {
  if (!(key in state.langMode)) state.langMode[key] = store.get(`idioma:${key}`, 'pt');
  return state.langMode[key];
}
const keyOfItem = (it) => (state.tab === 'favoritos' ? 'favoritos' : `${it.regiao}-${it.area}`);
const readerLang = (it, key) => (isForeign(it) ? state.articleLang.get(it.id) || sectionLang(key) : 'orig');

const displayTitle = (it, lang = 'pt') => (lang === 'pt' && isForeign(it) && it.titlePt) || it.title;
const displaySummary = (it, lang = 'pt') => (lang === 'pt' && isForeign(it) && it.summaryPt) || it.summary;

function passFilters(it) {
  const f = state.filters;
  if (Date.parse(it.publishedAt) < Date.now() - f.hours * 3600000) return false;
  if (f.source && it.source !== f.source) return false;
  if (f.tags.size && !it.tags.some((t) => f.tags.has(t))) return false;
  if (f.q) {
    const hay = fold(`${it.title} ${it.summary} ${it.titlePt || ''} ${it.summaryPt || ''} ${it.source}`);
    if (!fold(f.q).split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

const filtersActive = () => {
  const f = state.filters;
  return Boolean(f.q || f.source || f.tags.size || f.hours !== 24);
};

/* ------------------------------ renderização ----------------------------- */

function renderDateline() {
  const m = state.meta;
  if (!m) return;
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const parts = [`<strong>${esc(hoje.charAt(0).toUpperCase() + hoje.slice(1))}</strong>`];
  parts.push(
    m.editionAt
      ? `<span class="dot-sep"></span><span>Edição da manhã fechada às ${hhmm(m.editionAt)}</span>`
      : `<span class="dot-sep"></span><span>Edição da manhã sai às ${esc(m.editionTime)}</span>`,
  );
  if (m.lastFetchAt) parts.push(`<span class="dot-sep"></span><span>atualizado ${timeAgo(m.lastFetchAt)}</span>`);
  if (m.translator?.enabled && !m.translator.ready && m.translator.lastError)
    parts.push(`<span class="dot-sep"></span><span title="${esc(m.translator.lastError)}">tradutor iniciando…</span>`);
  $('#dateline').innerHTML = parts.join(' ');
  $('#btn-refresh').classList.toggle('is-busy', Boolean(m.fetching));
}

function renderTabs() {
  for (const b of document.querySelectorAll('.tab')) b.setAttribute('aria-selected', String(b.dataset.tab === state.tab));
  const count = (r) => state.items.filter((i) => i.regiao === r && passFilters(i)).length;
  $('[data-count="nacional"]').textContent = count('nacional');
  $('[data-count="global"]').textContent = count('global');
  $('[data-count="favoritos"]').textContent = state.favIds.size;
}

function renderTagChips() {
  const box = $('#f-tags');
  box.innerHTML =
    '<span class="chip-label">Tags:</span>' +
    state.tags
      .map(
        (t) =>
          `<button class="chip" data-tag="${esc(t.id)}" data-cor="${esc(t.cor || '')}" style="--c: var(--t-${esc(t.cor || 'cinza')})" aria-pressed="${state.filters.tags.has(t.id)}">${esc(t.nome)}</button>`,
      )
      .join('');
}

function renderSourceSelect() {
  const sel = $('#f-source');
  const names = [...new Set(state.sources.map((s) => s.nome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  sel.innerHTML =
    '<option value="">Todas as fontes</option>' +
    names.map((n) => `<option ${n === state.filters.source ? 'selected' : ''}>${esc(n)}</option>`).join('');
}

function tagHtml(it) {
  return it.tags
    .map((id) => state.tagMap[id])
    .filter(Boolean)
    .sort((a, b) => Number(Boolean(b.combinada)) - Number(Boolean(a.combinada)))
    .slice(0, 4)
    .map((t) => `<span class="tag" data-cor="${esc(t.cor || '')}" style="--c: var(--t-${esc(t.cor || 'cinza')})">${esc(t.nome)}</span>`)
    .join('');
}

function readerHtml(it, uid, key) {
  const art = state.articles.get(it.id);
  const head = (extra = '') =>
    `<div class="reader-head">${extra}<span class="uid">${uid}-LEITOR</span></div>`;
  if (!art || art.loading)
    return `<div class="reader">${head('Abrindo a matéria…')}<div class="skeleton"></div><div class="skeleton" style="width:92%"></div><div class="skeleton" style="width:80%"></div></div>`;
  if (art.error)
    return `<div class="reader">${head()}<div class="notice">${esc(art.error)}. <a href="${esc(it.link)}" target="_blank" rel="noopener">Abrir no site</a></div></div>`;

  const lang = readerLang(it, key);
  const partial = art.blocksPtPartial || [];
  const blocks =
    lang !== 'pt' ? art.blocks : art.blocksPt || [...partial, ...art.blocks.slice(partial.length)];
  const body = blocks
    .map((b, k) => {
      const tts = `data-tts="art|${key}|${it.id}|${k}"`;
      return b.type === 'h'
        ? `<h4 ${tts}>${esc(b.text)}</h4>`
        : b.type === 'quote'
          ? `<blockquote ${tts}>${esc(b.text)}</blockquote>`
          : b.type === 'li'
            ? `<li ${tts}>${esc(b.text)}</li>`
            : `<p ${tts}>${esc(b.text)}</p>`;
    })
    .join('');
  const meta = [art.byline, art.siteName, `${art.words} palavras`].filter(Boolean).map(esc).join(' · ');
  const translateBtn = isForeign(it)
    ? `<button class="btn small" data-act="translate-article">${ICON.lang}${lang === 'pt' ? 'Ver no original' : 'Ver tradução'}</button>`
    : '';
  let notice = art.partial
    ? `<div class="notice">O site liberou só parte do texto (provável paywall ou bloqueio de leitura). A matéria completa está no <a href="${esc(it.link)}" target="_blank" rel="noopener">site original</a>.</div>`
    : '';
  if (lang === 'pt' && !art.blocksPt) {
    notice += art.translateError
      ? `<div class="notice">Não deu para traduzir agora (${esc(art.translateError)}). Mostrando o original.</div>`
      : `<div class="notice">Traduzindo a matéria… ${partial.length} de ${art.blocks.length} trechos prontos; o resto aparece no original até chegar.</div>`;
  }
  const listenBtn = listenButton(`art|${key}|${it.id}`, 'listen-article', 'Ouvir a matéria');
  return `<div class="reader">${head(`<span>${meta}</span>${listenBtn}${translateBtn}`)}${notice}<div class="reader-body">${body || '<p><em>Sem texto extraído.</em></p>'}</div></div>`;
}

/* --------------------------- leitor em voz alta --------------------------- */

function listenButton(sourceId, act, title) {
  if (!ttsAvailable) return '';
  const on = playingId() === sourceId;
  return `<button class="btn small" data-act="${act}" data-listen="${sourceId}" aria-pressed="${on}" title="${title}">${ICON.speak}<span class="lbl">${on ? 'Pausar' : 'Ouvir'}</span></button>`;
}

function syncListenButtons() {
  const on = playingId();
  for (const b of document.querySelectorAll('[data-listen]')) {
    const pressed = b.dataset.listen === on;
    b.setAttribute('aria-pressed', String(pressed));
    b.querySelector('.lbl').textContent = pressed ? 'Pausar' : activeId() === b.dataset.listen ? 'Continuar' : 'Ouvir';
  }
}

const textLang = (it, translated) => (translated || !isForeign(it) ? 'pt' : it.idioma);

/** Lê a matéria aberta no idioma que está na tela (trechos já traduzidos saem em português). */
function listenArticle(id, key) {
  const it = findItem(id);
  if (!it || !state.articles.get(id)?.blocks) return;
  play({
    id: `art|${key}|${id}`,
    title: displayTitle(it, readerLang(it, key)),
    get count() {
      return 1 + (state.articles.get(id)?.blocks?.length || 0);
    },
    get(k) {
      const art = state.articles.get(id);
      const lang = readerLang(it, key);
      if (k === 0) {
        const tr = lang === 'pt' && isForeign(it) && it.titlePt;
        return { text: tr || it.title, lang: textLang(it, tr), mark: `art|${key}|${id}|t` };
      }
      const i = k - 1;
      const tr = lang === 'pt' && isForeign(it) && (art.blocksPt?.[i] || art.blocksPtPartial?.[i]);
      return { text: (tr || art.blocks[i]).text, lang: textLang(it, tr), mark: `art|${key}|${id}|${i}` };
    },
  });
}

/** Lê as manchetes (título + resumo) de uma seção, na ordem da tela. */
function listenSection(key) {
  const sec = sectionLists().find((s) => s.key === key);
  if (!sec?.list.length) return;
  const list = sec.list;
  play({
    id: `sec|${key}`,
    title: `${sec.title} · ${sec.uidPrefix}`,
    count: list.length,
    get(k) {
      const it = list[k];
      const lang = sectionLang(key);
      const tr = lang === 'pt' && isForeign(it) && it.titlePt;
      const summary = displaySummary(it, tr ? 'pt' : 'orig');
      return {
        text: `${tr || it.title}. ${summary || ''}`,
        lang: textLang(it, tr),
        mark: `sec|${key}|${it.id}`,
      };
    },
  });
}

function cardHtml(it, uid, key) {
  const expanded = state.expanded.has(it.id);
  const fav = state.favIds.has(it.id);
  const foreign = isForeign(it);
  const lang = sectionLang(key);
  const translated = foreign && lang === 'pt' && it.titlePt;
  const summary = displaySummary(it, lang);
  const langTitle = translated ? 'Traduzido automaticamente' : lang === 'pt' ? 'Tradução pendente' : 'Texto original';
  return `
  <article class="card ${state.newIds.has(it.id) ? 'is-new' : ''}" id="card-${it.id}" data-id="${it.id}" data-tts="sec|${key}|${it.id}">
    <div class="card-top">${tagHtml(it)}<span class="uid">${uid}</span></div>
    <div class="card-main">
      <h3 class="card-title" data-tts="art|${key}|${it.id}|t"><button data-act="toggle" aria-expanded="${expanded}">${esc(displayTitle(it, lang))}</button></h3>
      ${summary ? `<p class="card-summary">${esc(summary)}</p>` : ''}
      <div class="card-meta">
        <span class="src">${esc(it.source)}</span><span>·</span><time datetime="${it.publishedAt}" title="${new Date(it.publishedAt).toLocaleString('pt-BR')}">${timeAgo(it.publishedAt)}</time>
        ${foreign ? `<span class="lang" title="${langTitle}">${translated ? `${langTag(it)}→PT` : langTag(it)}</span>` : ''}
      </div>
    </div>
    ${it.image ? `<img class="thumb" src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    <div class="card-actions">
      <button class="btn small" data-act="toggle">${expanded ? ICON.up + 'Recolher' : ICON.read + 'Ler matéria'}</button>
      <button class="btn small fav" data-act="fav" aria-pressed="${fav}">${ICON.star}${fav ? 'Favoritado' : 'Favoritar'}</button>
      <a class="btn small ghost" href="${esc(it.link)}" target="_blank" rel="noopener">${ICON.ext}Abrir no site</a>
    </div>
    ${expanded ? readerHtml(it, uid, key) : ''}
  </article>`;
}

function sectionHtml({ key, area, title, list, uidPrefix, emptyMsg }) {
  const limit = state.limits[key] || PAGE;
  const shown = list.slice(0, limit);
  const rest = list.length - shown.length;
  const lang = sectionLang(key);
  const langBtn = list.some(isForeign)
    ? `<button class="btn small" data-act="lang" data-key="${key}" aria-pressed="${lang === 'pt'}" title="${
        lang === 'pt' ? 'Mostrando traduzido. Clique para ver no idioma original.' : 'Mostrando o original. Clique para traduzir.'
      }">${ICON.lang}Tradutor</button>`
    : '';
  return `
  <section class="section" data-area="${area}" id="sec-${key}">
    <header class="section-head">
      <span class="rule"></span>
      <h2>${esc(title)}</h2>
      <span class="count">${list.length} ${list.length === 1 ? 'notícia' : 'notícias'}</span>
      <span class="uid">${uidPrefix}</span>
      ${list.length ? listenButton(`sec|${key}`, 'listen-section', 'Ouvir as manchetes desta seção') : ''}
      ${langBtn}
    </header>
    ${shown.length ? shown.map((it, i) => cardHtml(it, `${uidPrefix}-${pad(i + 1)}`, key)).join('') : `<div class="empty">${emptyMsg}</div>`}
    ${rest > 0 ? `<div class="section-foot"><button class="btn small" data-act="more" data-key="${key}">Mostrar mais ${Math.min(rest, PAGE)} de ${rest}</button></div>` : ''}
  </section>`;
}

function sectionLists() {
  if (state.tab === 'favoritos') {
    return [
      {
        key: 'favoritos',
        area: 'favoritos',
        title: 'Favoritos',
        uidPrefix: 'FAV',
        list: state.favItems.filter((i) => !state.filters.q || passFilters({ ...i, publishedAt: new Date().toISOString() })),
        emptyMsg: 'Nenhum favorito ainda. Use o botão “Favoritar” em qualquer notícia.',
      },
    ];
  }
  const sig = TAB_SIGLA[state.tab];
  const pool = state.items.filter((i) => i.regiao === state.tab && passFilters(i));
  return AREAS.map((a) => ({
    key: `${state.tab}-${a.id}`,
    area: a.id,
    title: a.nome,
    uidPrefix: `${sig}-${a.sigla}`,
    list: pool.filter((i) => i.areas.includes(a.id)),
    emptyMsg: filtersActive() ? 'Nada com esses filtros.' : 'Sem notícias nesta seção ainda. Clique em Atualizar.',
  }));
}

function renderSections() {
  $('#sections').innerHTML = sectionLists().map(sectionHtml).join('');
  highlight();
}

function renderLive() {
  const editionAt = Date.parse(state.meta?.editionAt || 0);
  const list = [...state.items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 30);
  $('#live-list').innerHTML = list
    .map((it, i) => {
      const fresh = editionAt && Date.parse(it.firstSeenAt) > editionAt;
      return `<li class="live-item ${state.newIds.has(it.id) ? 'is-new' : ''}" data-id="${it.id}" tabindex="0">
        <time datetime="${it.publishedAt}">${hhmm(it.publishedAt)}</time>
        <span class="t">${esc(displayTitle(it, sectionLang(`${it.regiao}-${it.area}`)))}</span>
        <span class="s">${fresh ? '<span class="badge-new">NOVO</span>' : ''}${esc(it.source)} · ${it.regiao === 'global' ? 'Global' : 'Nacional'}<span class="uid">LIVE-${pad(i + 1)}</span></span>
      </li>`;
    })
    .join('');
  const m = state.meta;
  $('#live-sub').textContent = state.connected
    ? `Conectado · checando as fontes a cada ${m?.liveIntervalMin ?? 5} min`
    : 'Desconectado · tentando reconectar…';
}

function renderSources() {
  const ok = state.sources.filter((s) => s.status?.ok).length;
  const err = state.sources.filter((s) => s.status && !s.status.ok);
  $('#src-health').textContent = `${ok}/${state.sources.length} ok${err.length ? ` · ${err.length} com erro` : ''}`;
  const sorted = [...state.sources].sort((a, b) => Number(Boolean(a.status?.ok)) - Number(Boolean(b.status?.ok)));
  $('#src-list').innerHTML = sorted
    .map(
      (s) => `<li class="${s.status && !s.status.ok ? 'err' : ''}"><i></i><span>${esc(s.nome)} <em>${esc(s.id)}</em></span><em>${
        s.status ? (s.status.ok ? `${s.status.count} itens${s.status.blocked ? ` · ${s.status.blocked} filtradas` : ''}` : esc(s.status.error || 'erro')) : 'aguardando'
      }</em></li>`,
    )
    .join('');
}

function renderConn() {
  const c = $('#conn');
  c.classList.toggle('on', state.connected);
  c.querySelector('span').textContent = state.connected ? 'ao vivo' : 'offline';
}

function renderAll() {
  renderDateline();
  renderTabs();
  renderSections();
  renderLive();
  renderConn();
  $('#f-clear').hidden = !filtersActive();
}

/* -------------------------------- ações ---------------------------------- */

const findItem = (id) => state.items.find((i) => i.id === id) || state.favItems.find((i) => i.id === id);

async function loadFeed() {
  const data = await api('/api/feed?hours=72');
  state.items = data.items;
  state.meta = data.meta;
  state.favIds = new Set(data.favoritos);
}

async function loadFavorites() {
  state.favItems = await api('/api/favorites');
  state.favIds = new Set(state.favItems.map((i) => i.id));
}

async function loadSources() {
  state.sources = await api('/api/sources');
  renderSources();
  renderSourceSelect();
}

async function refresh() {
  const btn = $('#btn-refresh');
  if (btn.classList.contains('is-busy')) return;
  btn.classList.add('is-busy');
  try {
    const r = await api('/api/refresh', { method: 'POST' });
    await Promise.all([loadFeed(), loadSources()]);
    renderAll();
    toast(r.novas ? `${r.novas} novas notícias` : 'Tudo em dia, nenhuma notícia nova');
  } catch (e) {
    toast(`Falha ao atualizar: ${e.message}`);
  } finally {
    btn.classList.remove('is-busy');
  }
}

async function toggleExpand(id, key) {
  const it = findItem(id);
  if (!it) return;
  key ||= keyOfItem(it);
  if (state.expanded.has(id)) {
    state.expanded.delete(id);
    rerenderCard(id);
    return;
  }
  state.expanded.add(id);
  if (!state.articles.has(id) || state.articles.get(id).error) {
    state.articles.set(id, { loading: true });
    rerenderCard(id);
    try {
      state.articles.set(id, await api(`/api/article/${id}`));
    } catch (e) {
      state.articles.set(id, { error: e.message });
    }
  }
  rerenderCard(id);
  if (state.expanded.has(id) && readerLang(it, key) === 'pt') ensureArticleTranslation(id);
}

/** Algum leitor aberto desta matéria está pedindo a versão traduzida? */
function wantsTranslation(id) {
  const it = findItem(id);
  if (!it || !state.expanded.has(id)) return false;
  return [...document.querySelectorAll(`.card[data-id="${id}"]`)].some(
    (el) => readerLang(it, el.closest('.section')?.id.replace(/^sec-/, '')) === 'pt',
  );
}

/**
 * Traduz a matéria aberta em etapas (primeiro um trecho curto, depois o resto em lotes),
 * mostrando cada parte assim que chega. Para se o leitor for fechado ou voltar ao original.
 */
async function ensureArticleTranslation(id) {
  const art = state.articles.get(id);
  if (!art || art.loading || art.error || art.blocksPt || art.translating) return;
  art.translating = true;
  art.translateError = null;
  rerenderCard(id);
  let current = art;
  try {
    while (!current.blocksPt) {
      const done = current.blocksPtPartial?.length || 0;
      const next = await api(`/api/article/${id}/translate?ate=${done + (done ? 20 : 6)}`, { method: 'POST' });
      const stillWanted = wantsTranslation(id);
      next.translating = !next.blocksPt && stillWanted;
      state.articles.set(id, next);
      current = next;
      rerenderCard(id);
      if (!stillWanted) break;
    }
  } catch (e) {
    current.translating = false;
    current.translateError = e.message;
    rerenderCard(id);
  }
}

function toggleArticleLang(id, key) {
  const it = findItem(id);
  const art = state.articles.get(id);
  if (!it || !art || art.loading) return;
  const next = readerLang(it, key) === 'pt' ? 'orig' : 'pt';
  state.articleLang.set(id, next);
  rerenderCard(id);
  if (next === 'pt') ensureArticleTranslation(id);
}

function toggleSectionLang(key) {
  const next = sectionLang(key) === 'pt' ? 'orig' : 'pt';
  state.langMode[key] = next;
  store.set(`idioma:${key}`, next);
  state.articleLang.clear(); // matérias abertas voltam a seguir a seção
  renderSections();
  renderLive();
  if (next === 'pt') {
    for (const el of document.querySelectorAll(`#sec-${key} .card`)) {
      if (state.expanded.has(el.dataset.id)) ensureArticleTranslation(el.dataset.id);
    }
  }
}

async function toggleFav(id) {
  const on = state.favIds.has(id);
  try {
    await api(`/api/favorites/${id}`, { method: on ? 'DELETE' : 'PUT' });
    if (on) state.favIds.delete(id);
    else state.favIds.add(id);
    await loadFavorites();
    if (state.tab === 'favoritos') renderSections();
    else rerenderCard(id);
    renderTabs();
    toast(on ? 'Removido dos favoritos' : 'Salvo nos favoritos (o texto completo fica guardado)');
  } catch (e) {
    toast(e.message);
  }
}

/** Re-renderiza só um card, preservando o UID que ele tinha. */
function rerenderCard(id) {
  for (const el of document.querySelectorAll(`.card[data-id="${id}"]`)) {
    const uid = el.querySelector('.card-top .uid')?.textContent || '';
    const key = el.closest('.section')?.id.replace(/^sec-/, '') || '';
    const it = findItem(id);
    if (!it) continue;
    const tpl = document.createElement('template');
    tpl.innerHTML = cardHtml(it, uid, key).trim();
    el.replaceWith(tpl.content.firstChild);
  }
  highlight();
}

function goToItem(id) {
  const it = findItem(id);
  if (!it) return;
  if (!passFilters(it)) {
    state.filters = { q: '', hours: 72, source: '', tags: new Set() };
    syncFilterInputs();
  }
  setTab(it.regiao, false);
  const key = `${it.regiao}-${it.area}`;
  const list = state.items.filter((i) => i.regiao === it.regiao && passFilters(i) && i.areas.includes(it.area));
  const idx = list.findIndex((i) => i.id === id);
  if (idx >= (state.limits[key] || PAGE)) state.limits[key] = idx + 1;
  if (!state.expanded.has(id)) state.expanded.add(id);
  renderAll();
  const el = document.querySelector(`#sec-${key} .card[data-id="${id}"]`) || document.getElementById(`card-${id}`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!state.articles.has(id)) {
    state.expanded.delete(id);
    toggleExpand(id);
  }
}

function setTab(tab, render = true) {
  state.tab = tab;
  store.set('aba', tab);
  if (render) renderAll();
}

function syncFilterInputs() {
  $('#f-q').value = state.filters.q;
  $('#f-hours').value = String(state.filters.hours);
  $('#f-source').value = state.filters.source;
  renderTagChips();
}

/* ------------------------------ tempo real ------------------------------- */

function connect() {
  const es = new EventSource('/api/stream');
  es.onopen = () => {
    state.connected = true;
    renderConn();
    renderLive();
  };
  es.onerror = () => {
    state.connected = false;
    renderConn();
    renderLive();
  };
  es.addEventListener('status', (e) => {
    const wasFetching = state.meta?.fetching;
    state.meta = { ...state.meta, ...JSON.parse(e.data) };
    renderDateline();
    if (wasFetching && !state.meta.fetching) loadSources().catch(() => {});
  });
  es.addEventListener('novas', (e) => {
    const fresh = JSON.parse(e.data);
    const known = new Set(state.items.map((i) => i.id));
    const add = fresh.filter((i) => !known.has(i.id));
    if (!add.length) return;
    state.items = [...add, ...state.items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    add.forEach((i) => state.newIds.add(i.id));
    renderAll();
    toast(`${add.length} ${add.length === 1 ? 'notícia nova chegou' : 'notícias novas chegaram'}`, {
      label: 'Ver',
      run: () => goToItem(add[0].id),
    });
    setTimeout(() => add.forEach((i) => state.newIds.delete(i.id)), 3000);
  });
  es.addEventListener('traduzidas', (e) => {
    const map = new Map(JSON.parse(e.data).map((t) => [t.id, t]));
    let touched = false;
    for (const it of state.items) {
      const t = map.get(it.id);
      if (t) {
        Object.assign(it, t);
        touched = true;
      }
    }
    if (touched) {
      if (state.tab === 'global') renderSections();
      renderLive();
    }
  });
  es.addEventListener('edicao', async () => {
    await loadFeed();
    renderAll();
    toast('Edição da manhã pronta');
  });
}

/* -------------------------------- eventos -------------------------------- */

function bind() {
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b) setTab(b.dataset.tab);
  });

  $('#sections').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.card');
    const id = card?.dataset.id;
    const key = btn.closest('.section')?.id.replace(/^sec-/, '');
    switch (btn.dataset.act) {
      case 'toggle':
        return toggleExpand(id, key);
      case 'fav':
        return toggleFav(id);
      case 'lang':
        return toggleSectionLang(btn.dataset.key);
      case 'listen-article':
        return listenArticle(id, key);
      case 'listen-section':
        return listenSection(key);
      case 'translate-article':
        return toggleArticleLang(id, key);
      case 'more':
        state.limits[btn.dataset.key] = (state.limits[btn.dataset.key] || PAGE) + PAGE;
        return renderSections();
    }
  });

  const live = $('#live-list');
  live.addEventListener('click', (e) => {
    const li = e.target.closest('.live-item');
    if (li) goToItem(li.dataset.id);
  });
  live.addEventListener('keydown', (e) => {
    const li = e.target.closest('.live-item');
    if (li && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      goToItem(li.dataset.id);
    }
  });

  let qTimer;
  $('#f-q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      state.filters.q = e.target.value.trim();
      state.limits = {};
      renderAll();
    }, 200);
  });
  $('#f-hours').addEventListener('change', (e) => {
    state.filters.hours = Number(e.target.value);
    renderAll();
  });
  $('#f-source').addEventListener('change', (e) => {
    state.filters.source = e.target.value;
    renderAll();
  });
  $('#f-tags').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const id = c.dataset.tag;
    state.filters.tags.has(id) ? state.filters.tags.delete(id) : state.filters.tags.add(id);
    c.setAttribute('aria-pressed', String(state.filters.tags.has(id)));
    state.limits = {};
    renderAll();
  });
  $('#f-clear').addEventListener('click', () => {
    state.filters = { q: '', hours: 24, source: '', tags: new Set() };
    syncFilterInputs();
    renderAll();
  });

  $('#btn-refresh').addEventListener('click', refresh);

  const idsBtn = $('#btn-ids');
  const applyIds = (on) => {
    document.body.classList.toggle('no-ids', !on);
    document.documentElement.classList.remove('pre-no-ids');
    idsBtn.setAttribute('aria-pressed', String(on));
  };
  applyIds(store.get('ids', 'on') === 'on');
  idsBtn.addEventListener('click', () => {
    const on = document.body.classList.contains('no-ids');
    store.set('ids', on ? 'on' : 'off');
    applyIds(on);
  });

  const themes = ['auto', 'light', 'dark'];
  const themeNames = { auto: 'Auto', light: 'Claro', dark: 'Escuro' };
  const applyTheme = (t) => {
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    $('#theme-label').textContent = themeNames[t];
  };
  let theme = themes.includes(store.get('tema', '')) ? store.get('tema', '') : 'auto';
  applyTheme(theme);
  $('#btn-theme').addEventListener('click', () => {
    theme = themes[(themes.indexOf(theme) + 1) % themes.length];
    if (theme === 'auto') {
      try {
        localStorage.removeItem('feira:tema');
      } catch {}
    } else store.set('tema', theme);
    applyTheme(theme);
  });

  // Atualiza os "há X min" sem recarregar
  setInterval(() => {
    for (const t of document.querySelectorAll('.card-meta time')) t.textContent = timeAgo(t.getAttribute('datetime'));
    renderDateline();
  }, 60000);
}

/* -------------------------------- início --------------------------------- */

async function init() {
  bind();
  initPlayer();
  onPlayerChange(syncListenButtons);
  try {
    const [tags] = await Promise.all([api('/api/tags'), loadFeed(), loadFavorites(), loadSources()]);
    state.tags = tags;
    state.tagMap = Object.fromEntries(tags.map((t) => [t.id, t]));
    renderTagChips();
  } catch (e) {
    toast(`Não foi possível carregar: ${e.message}`);
  }
  renderAll();
  connect();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

init();
