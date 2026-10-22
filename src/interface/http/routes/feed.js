import { Router } from 'express';

const STALE_MS = 2 * 60000;

/** Feed, tags, fontes, coleta manual e o canal ao vivo. */
export function feedRoutes({ listFeed, favorites, reads, panelStatus, collect, configFiles, news, newsroom, hub }) {
  const router = Router();

  router.get('/feed', (req, res) => {
    res.json({ meta: panelStatus(), items: listFeed({ hours: req.query.hours }), favoritos: favorites.ids(), lidas: reads.ids() });
  });

  router.get('/tags', (_req, res) => res.json(collect.tagList()));

  router.get('/sources', (_req, res) => {
    res.json(configFiles.readSources().map((f) => ({ ...f, status: news.sourceStatus(f.id) })));
  });

  router.post('/refresh', async (_req, res) => {
    const fresh = await newsroom.refresh('manual');
    res.json({ novas: fresh.length, meta: panelStatus() });
  });

  router.get('/stream', (req, res) => {
    hub.connect(req, res, ['status', panelStatus()]);
    // Abriu o painel e os dados estão velhos? Busca agora.
    const last = Date.parse(news.meta().lastFetchAt || 0);
    if (Date.now() - last > STALE_MS) newsroom.refresh('abertura').catch((err) => console.log(`[coleta:abertura] falhou: ${err.message}`));
  });

  return router;
}
