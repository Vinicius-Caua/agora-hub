/** Estado que o painel mostra no topo (edição, última coleta, tradutor). */
export function createPanelStatus({ news, collect, translator, editionTime, liveIntervalMin, now = Date.now }) {
  return function panelStatus() {
    const meta = news.meta();
    return {
      editionAt: meta.editionAt,
      editionDate: meta.editionDate,
      editionTime,
      lastFetchAt: meta.lastFetchAt,
      fetching: collect.isRunning(),
      liveIntervalMin,
      translator: translator.status(),
      now: new Date(now()).toISOString(),
    };
  };
}
