/* Faixa COTACOES: carrega ao abrir e de novo a cada ciclo do "Ao vivo". */
import { api } from '../services/api.js';
import { state } from '../state/state.js';
import { renderQuotes } from '../views/render.js';

const DEFAULT_MIN = 5;

export function useQuotes() {
  /** Falhou? Mantém as últimas cotações na tela. */
  async function load() {
    try {
      state.quotes = await api.quotes();
      renderQuotes();
    } catch {
      /* sem rede: fica como está */
    }
  }

  function start() {
    load();
    const minutes = state.meta?.liveIntervalMin || DEFAULT_MIN;
    setInterval(load, minutes * 60000);
  }

  return { load, start };
}
