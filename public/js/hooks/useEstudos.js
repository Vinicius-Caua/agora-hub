/*
 * Feira de Estudos ("Em alta"): carrega os itens e o status da IA sem atrasar as notícias,
 * e cuida das ações dos cards (Estudar isto, Atualizar, Mostrar mais) e da lição (dicas, solução, quiz).
 */
import { toast } from '../components/Toast.js';
import { STUDY_PAGE } from '../components/StudiesHot.js';
import { $, onAction } from '../core/dom.js';
import { api } from '../services/api.js';
import { state } from '../state/state.js';
import { renderEstudos, renderSidebar, rerenderStudyCard } from '../views/render.js';

const TICK_MS = 1000;

export function useEstudos() {
  const est = state.estudos;
  let loading = null;
  let ticker = null;

  const viewOf = (id) => {
    if (!est.views.has(id)) est.views.set(id, { hints: 0, solution: false, answers: {} });
    return est.views.get(id);
  };

  const redraw = () => {
    renderEstudos();
    renderSidebar();
  };

  async function loadIa() {
    est.ia = await api.estudosIa().catch((e) => ({ pronto: false, motivo: e.message }));
  }

  async function loadFeed() {
    const [data] = await Promise.all([api.estudos(), loadIa()]);
    est.items = data.items;
    est.meta = data.meta;
    est.error = null;
  }

  /** Carrega uma vez (as chamadas seguintes reaproveitam). */
  function load() {
    loading ||= loadFeed()
      .catch((e) => (est.error = e.message))
      .finally(redraw);
    return loading;
  }

  async function refresh() {
    if (est.refreshing) return;
    est.refreshing = true;
    redraw();
    try {
      const data = await api.estudosRefresh();
      Object.assign(est, { items: data.items, meta: data.meta });
      await loadIa();
      toast(data.novos ? `${data.novos} novos itens de estudo` : 'Nada novo nas fontes de estudo');
    } catch (e) {
      toast(`Não foi possível atualizar: ${e.message}`);
    }
    est.refreshing = false;
    redraw();
  }

  /** Atualiza o "há X s" das lições sendo geradas. */
  function tick() {
    const pending = [...est.lessons].filter(([, l]) => l.loading);
    for (const [id, l] of pending) {
      const el = $(`#est-${id} .est-elapsed`);
      if (el) el.textContent = `${Math.round((Date.now() - l.started) / 1000)} s`;
    }
    if (!pending.length) ticker = clearInterval(ticker);
  }

  async function generate(id) {
    est.lessons.set(id, { loading: true, started: Date.now() });
    ticker ||= setInterval(tick, TICK_MS);
    rerenderStudyCard(id);
    try {
      est.lessons.set(id, await api.licao(id));
    } catch (e) {
      est.lessons.set(id, { error: e.message });
    }
    rerenderStudyCard(id);
  }

  function study(id) {
    if (est.open.has(id)) {
      est.open.delete(id);
      return rerenderStudyCard(id);
    }
    est.open.add(id);
    const entry = est.lessons.get(id);
    if (!entry || entry.error) return generate(id);
    rerenderStudyCard(id);
  }

  function changeView(id, fn) {
    fn(viewOf(id));
    rerenderStudyCard(id);
  }

  const cardId = (btn) => btn.closest('.est-card')?.dataset.id;

  function bind() {
    onAction($('.hub'), {
      'est-refresh': refresh,
      'est-study': (btn) => study(cardId(btn)),
      'est-study-retry': (btn) => generate(cardId(btn)),
      'est-hint': (btn) => changeView(cardId(btn), (v) => v.hints++),
      'est-solution': (btn) => changeView(cardId(btn), (v) => (v.solution = !v.solution)),
      'est-answer': (btn) => changeView(cardId(btn), (v) => (v.answers[btn.dataset.q] ??= Number(btn.dataset.o))),
      'est-more': (btn) => {
        const area = btn.dataset.area;
        est.limits[area] = (est.limits[area] || STUDY_PAGE) + STUDY_PAGE;
        renderEstudos();
      },
      'est-jump': (btn, event) => {
        event.preventDefault(); // o hash é das rotas: rola sem trocar o endereço
        document.getElementById(btn.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });
  }

  return { bind, load, refresh };
}
