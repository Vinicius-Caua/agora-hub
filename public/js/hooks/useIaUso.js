/*
 * Uso da IA: carrega o resumo de /api/ia/uso para o selo do topo (IA-HOJE) e o painel da feira `ia`.
 * Atualiza a cada minuto e logo ao abrir o painel; o endpoint só lê um JSON local (não chama o Gemini).
 */
import { api } from '../services/api.js';
import { state } from '../state/state.js';
import { renderIaUso } from '../views/render.js';

const POLL_MS = 60000;

export function useIaUso() {
  let loading = null;

  function load() {
    loading ||= api
      .iaUso()
      .then((data) => (state.iaUso = data))
      .catch((e) => (state.iaUso = state.iaUso && !state.iaUso.erro ? state.iaUso : { erro: e.message })) // falha passageira mantém o último resumo
      .then(renderIaUso)
      .finally(() => (loading = null));
    return loading;
  }

  return {
    load,
    start() {
      load();
      setInterval(load, POLL_MS);
      window.addEventListener('hashchange', () => location.hash.startsWith('#/ia') && load());
    },
  };
}
