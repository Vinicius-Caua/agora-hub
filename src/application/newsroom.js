/**
 * Redação: orquestra coleta, limpeza, tradução das manchetes e a edição da manhã,
 * avisando o painel em tempo real por `events.publish(evento, dados)`.
 */
export function createNewsroom({ collect, pruneNews, translateHeadlines, news, events, status, onCollected = () => {}, now = Date.now, log = console.log }) {
  const publishTranslations = (chunk) => {
    news.save();
    events.publish('traduzidas', chunk.map(({ id, titlePt, summaryPt }) => ({ id, titlePt, summaryPt })));
  };

  const translatePending = () => translateHeadlines(publishTranslations).catch(() => {});

  /** Coleta agora. Se já havia uma coleta rodando, só espera por ela (quem começou avisa o painel). */
  async function refresh(reason) {
    const joined = collect.isRunning();
    const pending = collect.run();
    if (joined) return pending;
    events.publish('status', { ...status(), fetching: true });
    const fresh = await pending;
    pruneNews();
    onCollected(fresh);
    log(`[coleta:${reason}] ${fresh.length} novas notícias`);
    if (fresh.length) events.publish('novas', fresh);
    events.publish('status', status());
    translatePending();
    return fresh;
  }

  async function publishEdition(today) {
    log(`[edição] montando edição de ${today}`);
    news.updateMeta({ editionDate: today }); // marca antes para não disparar duas vezes
    await refresh('edição');
    news.updateMeta({ editionAt: new Date(now()).toISOString() });
    news.save();
    events.publish('edicao', status());
  }

  return { refresh, publishEdition, translatePending };
}
