/*
 * Biblioteca (Feira de Estudos, subgrupo biblioteca): busca única, documentação offline, leitor e Guardados.
 * O leitor vive no endereço (#/estudos/biblioteca?doc=<slug>&p=<caminho>): trocar de página é só trocar o hash,
 * este hook escuta o hashchange e redesenha o leitor, sem a feira inteira (o router ignora o ?query).
 */
import { toast } from '../components/Toast.js';
import { $, onAction } from '../core/dom.js';
import { api } from '../services/api.js';
import { hashQuery, parseRoute } from '../state/routes.js';
import { state } from '../state/state.js';
import { renderBiblioteca } from '../views/render.js';

const DEBOUNCE_MS = 250;
const POLL_MS = 5000;
const ALL_KINDS = 4;

const inLibrary = () => {
  const r = parseRoute(location.hash);
  return r.feira === 'estudos' && r.sub === 'biblioteca';
};
const busy = (docs) => (docs?.instalados || []).some((d) => d.status === 'downloading' || d.status === 'indexing');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function useLibrary({ router, navigation }) {
  const lib = state.biblioteca;
  let searchToken = 0;
  let pageToken = 0;
  let timer = null;
  let polling = null;
  let loadedDocs = false;

  /* ------------------------------ documentação ------------------------------ */

  async function loadDocs() {
    try {
      lib.docs = await api.bibliotecaDocs();
    } catch (e) {
      lib.docs = { catalogo: [], instalados: lib.docs?.instalados || [], erro: e.message };
    }
    renderBiblioteca(['bib-instalados', 'bib-catalogo']);
    if (busy(lib.docs)) watch();
  }

  /** Enquanto algo baixa ou indexa, consulta o servidor de 5 em 5 s. Um laço por vez. */
  function watch() {
    polling ||= (async () => {
      while (busy(lib.docs)) {
        await wait(POLL_MS);
        try {
          lib.docs = { ...(await api.bibliotecaDocs()), erro: undefined };
        } catch {
          continue; // servidor ocupado ou reiniciando
        }
        renderBiblioteca(['bib-instalados', 'bib-catalogo']);
      }
    })()
      .catch(() => {})
      .finally(() => (polling = null));
  }

  async function install(slug) {
    try {
      const current = await api.bibliotecaInstalar(slug);
      const rest = (lib.docs?.instalados || []).filter((d) => d.slug !== slug);
      lib.docs = { ...lib.docs, instalados: [...rest, { slug, status: current.status || 'downloading' }] };
      renderBiblioteca(['bib-instalados', 'bib-catalogo']);
      watch();
    } catch (e) {
      toast(`Não foi possível baixar: ${e.message}`);
    }
  }

  async function remove(slug) {
    try {
      await api.bibliotecaRemover(slug);
      await loadDocs();
    } catch (e) {
      toast(`Não foi possível remover: ${e.message}`);
    }
  }

  /* ---------------------------------- busca --------------------------------- */

  async function search() {
    const q = lib.q.trim();
    const token = ++searchToken;
    if (!q) {
      Object.assign(lib, { resultados: null, buscando: false });
      return renderBiblioteca(['bib-resultados']);
    }
    lib.buscando = true;
    renderBiblioteca(['bib-resultados']);
    try {
      const tipos = lib.tipos.length === ALL_KINDS ? '' : lib.tipos.join(',');
      const { resultados } = await api.bibliotecaBusca(q, tipos);
      if (token === searchToken) lib.resultados = resultados;
    } catch (e) {
      if (token === searchToken) lib.resultados = null;
      toast(`Não foi possível buscar: ${e.message}`);
    }
    if (token !== searchToken) return;
    lib.buscando = false;
    renderBiblioteca(['bib-resultados']);
  }

  const typed = (value) => {
    lib.q = value;
    clearTimeout(timer);
    timer = setTimeout(search, DEBOUNCE_MS);
  };

  function toggleKind(btn) {
    const kind = btn.dataset.kind;
    const on = lib.tipos.includes(kind);
    if (on && lib.tipos.length === 1) return; // ao menos um tipo ligado
    lib.tipos = on ? lib.tipos.filter((k) => k !== kind) : [...lib.tipos, kind];
    btn.setAttribute('aria-pressed', String(!on));
    if (lib.q.trim()) search();
  }

  /** Resultado que não é de documentação: leva ao item no Radar ou na Feira de Notícias. */
  function goTo(btn) {
    const { kind, ref } = btn.dataset;
    if (kind === 'noticias') return navigation.goToItem(ref);
    router.go({ feira: 'estudos', sub: 'radar' });
    const el = document.getElementById(`est-${ref}`);
    if (!el) return toast('Este item não está na lista atual do Radar.');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------------------------------- leitor -------------------------------- */

  function scrollToReader(anchor) {
    const reader = $('#bib-leitor');
    const target = anchor && reader.querySelector(`[id="${CSS.escape(anchor)}"], a[name="${CSS.escape(anchor)}"]`);
    (target || reader).scrollIntoView({ block: 'start' });
  }

  /** Lê ?doc=&p= do endereço e abre (ou fecha) o leitor. */
  async function syncReader() {
    const q = hashQuery(location.hash);
    const [doc, p, anchor] = [q.get('doc'), q.get('p'), q.get('a')];
    const token = ++pageToken;
    if (!doc || !p) {
      if (!lib.reader) return;
      lib.reader = null;
      return renderBiblioteca(['bib-leitor']);
    }
    lib.reader = { doc, p, loading: true };
    renderBiblioteca(['bib-leitor']);
    try {
      const html = await api.bibliotecaPagina(doc, p);
      if (token === pageToken) lib.reader = { doc, p, html };
    } catch (e) {
      if (token === pageToken) lib.reader = { doc, p, error: e.message };
    }
    if (token !== pageToken) return;
    renderBiblioteca(['bib-leitor']);
    scrollToReader(anchor);
  }

  /* -------------------------------- guardados -------------------------------- */

  async function loadGuardados() {
    try {
      lib.guardados = await api.guardados();
    } catch (e) {
      lib.guardados = [];
      toast(`Não foi possível carregar os guardados: ${e.message}`);
    }
    renderBiblioteca(['bib-guardados']);
  }

  async function unsave(id) {
    try {
      await api.desguardar(id);
      state.estudos.guardados.delete(id);
      lib.guardados = (lib.guardados || []).filter((g) => g.item.id !== id);
      renderBiblioteca(['bib-guardados']);
    } catch (e) {
      toast(`Não foi possível remover: ${e.message}`);
    }
  }

  /* ----------------------------- fontes sugeridas ---------------------------- */

  const sug = lib.sugeridas;
  const drawFontes = () => renderBiblioteca(['bib-fontes']);

  async function loadSugeridas() {
    try {
      sug.lista = (await api.fontesSugeridas()).sugeridas;
    } catch {
      return; // a lista é opcional: o erro só aparece nos botões
    }
    drawFontes();
  }

  async function searchSources() {
    if (sug.buscando) return;
    Object.assign(sug, { buscando: true, erro: null, aviso: null });
    drawFontes();
    try {
      const res = await api.fontesBuscar();
      sug.lista = res.sugeridas;
      sug.aviso = res.adicionadas ? null : 'O Claude não achou fontes novas que o app conseguisse ler.';
    } catch (e) {
      sug.erro = `Não foi possível procurar fontes: ${e.message}`;
    }
    sug.buscando = false;
    drawFontes();
  }

  /** Aprovada entra no catálogo: recarrega o feed para a tabela de fontes (e o Radar) já a mostrar. */
  async function approveSource(id) {
    try {
      await api.fonteAprovar(id);
      sug.lista = sug.lista.filter((s) => s.id !== id);
      sug.erro = null;
      const data = await api.estudos();
      Object.assign(state.estudos, { items: data.items, meta: data.meta });
    } catch (e) {
      sug.erro = `Não foi possível aprovar: ${e.message}`;
    }
    drawFontes();
  }

  async function rejectSource(id) {
    try {
      await api.fonteRecusar(id);
      sug.lista = sug.lista.filter((s) => s.id !== id);
      sug.erro = null;
    } catch (e) {
      sug.erro = `Não foi possível recusar: ${e.message}`;
    }
    drawFontes();
  }

  /* ----------------------------------- rota ---------------------------------- */

  /** Ao entrar na Biblioteca (ou mudar o endereço dentro dela): carrega o que falta e acerta o leitor. */
  function sync() {
    if (!inLibrary()) return;
    syncReader();
    loadSugeridas();
    loadGuardados(); // pode ter mudado no Radar desde a última vez
    if (loadedDocs) return;
    loadedDocs = true;
    loadDocs();
  }

  function bind() {
    const hub = $('.hub');
    onAction(hub, {
      'bib-tipo': toggleKind,
      'bib-install': (btn) => install(btn.dataset.slug),
      'bib-remove': (btn) => remove(btn.dataset.slug),
      'bib-desguardar': (btn) => unsave(btn.dataset.id),
      'bib-fonte-buscar': searchSources,
      'bib-fonte-aprovar': (btn) => approveSource(btn.dataset.id),
      'bib-fonte-recusar': (btn) => rejectSource(btn.dataset.id),
      'bib-goto': (btn, event) => {
        event.preventDefault(); // o endereço é do router
        goTo(btn);
      },
    });
    hub.addEventListener('input', (e) => {
      if (e.target.id === 'bib-q') typed(e.target.value);
      if (e.target.id === 'bib-filtro') {
        lib.filtro = e.target.value;
        renderBiblioteca(['bib-catalogo']);
      }
    });
    addEventListener('hashchange', sync);
    sync();
  }

  return { bind, sync };
}
