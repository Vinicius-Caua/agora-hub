/*
 * Feira de Estudos (Radar): carrega os itens e o status da IA sem atrasar as notícias,
 * e cuida das ações dos cards (Estudar isto, Atualizar, Mostrar mais) e da lição (dicas, solução, quiz).
 */
import { toast } from '../components/Toast.js';
import { STUDY_PAGE, abaOf, itemLangOf, langKeyOf } from '../components/StudiesHot.js';
import { $, onAction } from '../core/dom.js';
import { prefs } from '../core/prefs.js';
import { api } from '../services/api.js';
import { sectionLang, setSectionLang } from '../state/language.js';
import { state } from '../state/state.js';
import { renderEstudos, renderSidebar, rerenderStudyCard } from '../views/render.js';

const TICK_MS = 1000;
const POLL_MS = 5000;
const POLL_CAP_MS = 6 * 60 * 1000; // depois disso, desiste de acompanhar (a coleta segue no servidor)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
    est.guardados = new Map((data.guardados || []).map((g) => [g.item.id, g]));
    est.error = null;
  }

  /** Muda quando algo visível muda (itens, traduções, andamento da coleta): evita redesenhar à toa. */
  const signature = () => {
    const m = est.meta || {};
    const translated = (est.items || []).filter((i) => i.titlePt).length;
    const done = (m.fontes || []).filter((f) => f.status?.lastFetchAt).map((f) => f.status.lastFetchAt).join();
    return [est.items?.length, translated, m.fetching, m.translating, m.pendingTranslation, m.lastFetchAt, done].join('|');
  };

  const active = (meta) => Boolean(meta?.fetching || meta?.translating);

  /**
   * Acompanha a coleta pelo feed, de 5 em 5 s, até ela (e a tradução) acabar ou estourar o teto.
   * Só existe um laço por vez: `polling` guarda o laço em andamento.
   */
  let polling = null;
  async function pollLoop() {
    const before = new Set((est.items || []).map((i) => i.id));
    const started = Date.now();
    let announced = false;
    est.gaveUp = false;
    while (active(est.meta)) {
      if (Date.now() - started > POLL_CAP_MS) {
        est.gaveUp = true;
        return redraw();
      }
      await wait(POLL_MS);
      const sig = signature();
      try {
        const data = await api.estudos();
        Object.assign(est, { items: data.items, meta: data.meta });
      } catch {
        continue; // servidor ocupado ou reiniciando: tenta de novo no próximo ciclo
      }
      if (!est.meta.fetching && !announced) {
        announced = true;
        const novos = est.items.filter((i) => !before.has(i.id)).length;
        toast(novos ? `${novos} ${novos === 1 ? 'novo item' : 'novos itens'} de estudo` : 'Nada novo nas fontes de estudo');
      }
      if (signature() !== sig) redraw();
    }
    redraw();
  }

  function watch() {
    polling ||= pollLoop()
      .catch(() => {})
      .finally(() => (polling = null));
  }

  /** Carrega uma vez (as chamadas seguintes reaproveitam). Se a coleta está rodando, passa a acompanhá-la. */
  function load() {
    loading ||= loadFeed()
      .catch((e) => (est.error = e.message))
      .finally(() => {
        redraw();
        if (active(est.meta)) watch();
      });
    return loading;
  }

  async function refresh() {
    if (est.refreshing || polling) return;
    est.refreshing = true;
    redraw();
    try {
      const data = await api.estudosRefresh();
      est.meta = data.meta;
      await loadIa();
    } catch (e) {
      toast(`Não foi possível atualizar: ${e.message}`);
    }
    est.refreshing = false;
    redraw();
    if (active(est.meta)) watch();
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

  /** Lições na fila: consulta o servidor de 5 em 5 s até cada uma ficar pronta ou falhar. Um laço por vez. */
  let lessonPolling = null;
  const queuedIds = () => [...est.lessons].filter(([, l]) => l.queued).map(([id]) => id);

  async function pollQueued(id) {
    const before = est.lessons.get(id);
    try {
      const data = await api.licaoStatus(id);
      if (data.licao) est.lessons.set(id, data);
      else if (data.status === 'failed') est.lessons.set(id, { error: data.error || 'A geração da lição falhou.' });
      else est.lessons.set(id, { ...before, status: data.status, posicao: data.posicao });
    } catch (e) {
      if (e.message === 'Lição ainda não gerada') est.lessons.set(id, { error: 'A lição saiu da fila. Tente de novo.' });
      return; // servidor ocupado ou reiniciando: tenta de novo no próximo ciclo
    }
    const after = est.lessons.get(id);
    if (after.posicao !== before.posicao || after.status !== before.status || !after.queued) rerenderStudyCard(id);
  }

  async function lessonLoop() {
    while (queuedIds().length) {
      await wait(POLL_MS);
      await Promise.all(queuedIds().map(pollQueued));
    }
  }

  function watchQueue() {
    lessonPolling ||= lessonLoop()
      .catch(() => {})
      .finally(() => (lessonPolling = null));
  }

  async function generate(id, refazer = false) {
    est.lessons.set(id, { loading: true, started: Date.now() });
    est.views.delete(id); // respostas do quiz anterior não valem para o novo
    ticker ||= setInterval(tick, TICK_MS);
    rerenderStudyCard(id);
    try {
      const data = await api.licao(id, refazer);
      est.lessons.set(id, data.licao ? data : { loading: true, queued: true, started: Date.now(), status: data.status, posicao: data.posicao });
    } catch (e) {
      est.lessons.set(id, { error: e.message });
    }
    rerenderStudyCard(id);
    if (queuedIds().length) watchQueue();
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

  /** O tema volta a mandar em todos os seus itens: some a escolha individual de cada um. */
  function clearOverrides(key) {
    est.items?.filter((item) => langKeyOf(item) === key).forEach((item) => state.articleLang.delete(item.id));
  }

  /** Botão ao lado do título: troca o idioma só deste item (título e resumo; a lição já é em português). */
  function toggleCardLang(id) {
    const item = est.items?.find((i) => i.id === id);
    if (!item) return;
    const props = { overrides: state.articleLang, langOf: sectionLang };
    state.articleLang.set(id, itemLangOf(props, item) === 'pt' ? 'orig' : 'pt');
    rerenderStudyCard(id);
  }

  /** "Usar no trampo": abre/fecha o formulário, guarda a nota e remove. */
  function toggleTrampo(id) {
    est.trampo.has(id) ? est.trampo.delete(id) : est.trampo.add(id);
    est.rascunhos.delete(id); // abrir começa do que está guardado; Cancelar descarta o rascunho
    rerenderStudyCard(id);
  }

  /** Cada tecla no formulário vai para o rascunho do card: o poll e a fila redesenham sem perder o texto. */
  function keepDraft(event) {
    const form = event.target.closest?.('.est-trampo-form');
    if (!form) return;
    const id = cardId(form);
    est.rascunhos.set(id, { nota: form.querySelector('[name="nota"]').value, projeto: form.querySelector('[name="projeto"]').value });
  }

  async function saveTrampo(btn) {
    const id = cardId(btn);
    const form = btn.closest('.est-trampo-form');
    const nota = form.querySelector('[name="nota"]').value;
    const projeto = form.querySelector('[name="projeto"]').value;
    if (!nota.trim()) return toast('Escreva uma nota curta: onde isto serve no trabalho?');
    try {
      est.guardados.set(id, await api.guardar(id, { nota, projeto }));
      est.trampo.delete(id);
      est.rascunhos.delete(id);
    } catch (e) {
      toast(`Não foi possível guardar: ${e.message}`);
    }
    rerenderStudyCard(id);
  }

  async function removeTrampo(btn) {
    const id = cardId(btn);
    try {
      await api.desguardar(id);
      est.guardados.delete(id);
    } catch (e) {
      toast(`Não foi possível remover: ${e.message}`);
    }
    rerenderStudyCard(id);
  }

  function bind() {
    $('.hub').addEventListener('input', keepDraft);
    onAction($('.hub'), {
      'est-refresh': refresh,
      'est-lang': (btn) => {
        const key = btn.dataset.key;
        setSectionLang(key, sectionLang(key) === 'pt' ? 'orig' : 'pt');
        clearOverrides(key);
        renderEstudos();
      },
      'est-aba': (btn) => setAba(btn.dataset.aba),
      'est-card-lang': (btn) => toggleCardLang(cardId(btn)),
      'est-study': (btn) => study(cardId(btn)),
      'est-trampo': (btn) => toggleTrampo(cardId(btn)),
      'est-trampo-cancel': (btn) => toggleTrampo(cardId(btn)),
      'est-trampo-save': saveTrampo,
      'est-trampo-remove': removeTrampo,
      'est-study-retry': (btn) => generate(cardId(btn)),
      'est-study-redo': (btn) => generate(cardId(btn), true),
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
        showTemas();
        document.getElementById(btn.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });
  }

  function setAba(aba) {
    est.aba = abaOf({ aba });
    prefs.set('radar-aba', est.aba);
    renderEstudos();
  }

  /** As seções por tema só existem em "Mais recentes": o pulo de EST-TEMAS troca de aba antes de rolar. */
  function showTemas() {
    if (est.aba !== 'recentes') setAba('recentes');
  }

  return { bind, load, refresh };
}
