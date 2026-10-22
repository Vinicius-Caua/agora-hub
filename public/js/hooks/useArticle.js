/* Leitor dentro do card: abrir/fechar, tradução progressiva e idioma da matéria. */
import { $$, sectionKeyOf } from '../core/dom.js';
import { api } from '../services/api.js';
import { itemLang, readerLang } from '../state/language.js';
import { findItem, isForeign, sectionKeyOfItem } from '../state/selectors.js';
import { state } from '../state/state.js';
import { rerenderCard } from '../views/render.js';

/** Primeiro um trecho curto (aparece rápido), depois lotes maiores. */
const FIRST_STEP = 6;
const NEXT_STEP = 20;
const nextStep = (done) => done + (done ? NEXT_STEP : FIRST_STEP);

/** Algum leitor aberto desta matéria está pedindo a versão traduzida? */
function wantsTranslation(id) {
  const item = findItem(state, id);
  if (!item || !state.expanded.has(id)) return false;
  return $$(`.card[data-id="${id}"]`).some((el) => readerLang(item, sectionKeyOf(el)) === 'pt');
}

const canTranslate = (article) => article && !article.loading && !article.error && !article.blocksPt && !article.translating;

/**
 * Traduz a matéria aberta em etapas, mostrando cada parte assim que chega.
 * Para se o leitor for fechado ou voltar ao original.
 */
export async function ensureTranslation(id) {
  let article = state.articles.get(id);
  if (!canTranslate(article)) return;
  Object.assign(article, { translating: true, translateError: null });
  rerenderCard(id);
  try {
    let wanted = true;
    while (!article.blocksPt && wanted) {
      const next = await api.translateArticle(id, nextStep(article.blocksPtPartial?.length || 0));
      wanted = wantsTranslation(id);
      next.translating = !next.blocksPt && wanted;
      state.articles.set(id, next);
      article = next;
      rerenderCard(id);
    }
  } catch (e) {
    Object.assign(article, { translating: false, translateError: e.message });
    rerenderCard(id);
  }
}

async function loadArticle(id) {
  const cached = state.articles.get(id);
  if (cached && !cached.error) return;
  state.articles.set(id, { loading: true });
  rerenderCard(id);
  const article = await api.article(id).catch((e) => ({ error: e.message }));
  state.articles.set(id, article);
}

export function useArticle() {
  /** "Ler matéria" / "Recolher". Ao abrir, baixa a matéria e traduz se a seção estiver traduzida. */
  async function toggle(id, key) {
    const item = findItem(state, id);
    if (!item) return;
    if (state.expanded.delete(id)) return rerenderCard(id);
    state.expanded.add(id);
    await loadArticle(id);
    rerenderCard(id);
    const sectionKey = key || sectionKeyOfItem(state, item);
    if (state.expanded.has(id) && readerLang(item, sectionKey) === 'pt') ensureTranslation(id);
  }

  /** "Ver no original" / "Ver tradução" dentro do leitor. */
  function toggleLang(id, key) {
    const item = findItem(state, id);
    const article = state.articles.get(id);
    if (!item || !article || article.loading) return;
    const next = readerLang(item, key) === 'pt' ? 'orig' : 'pt';
    state.articleLang.set(id, next);
    rerenderCard(id);
    if (next === 'pt') ensureTranslation(id);
  }

  /** Botão ao lado do título: troca o idioma só desta matéria (card e leitor seguem juntos). */
  function toggleCardLang(id, key) {
    const item = findItem(state, id);
    if (!item || !isForeign(item)) return;
    const next = itemLang(item, key) === 'pt' ? 'orig' : 'pt';
    state.articleLang.set(id, next);
    rerenderCard(id);
    if (next === 'pt' && state.expanded.has(id)) ensureTranslation(id);
  }

  return { toggle, toggleLang, toggleCardLang, ensureTranslation };
}
