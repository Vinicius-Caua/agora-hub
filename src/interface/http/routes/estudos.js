import { Router } from 'express';

/** Feira de Estudos: Radar (feed, Atualizar), lições do Claude em fila e itens guardados (Usar no trampo). */
export function estudosRoutes({ studies, radar, studyLesson, discovery, lessonQueue, savedItems, ia }) {
  const router = Router();

  router.get('/estudos/feed', (_req, res) => res.json({ ...studies.feed(), guardados: savedItems.list() }));

  // A coleta é lenta (Reddit vai devagar): dispara em segundo plano e o front acompanha pelo feed.
  // Atualizar força todas as fontes, menos o Reddit buscado há menos de 30 min (ritmo por fonte).
  router.post('/estudos/refresh', (_req, res) => {
    radar.runNow(true).catch((err) => console.log(`[estudos] Atualizar falhou: ${err.message}`));
    res.status(202).json({ started: true, meta: studies.meta() });
  });

  router.get('/estudos/ia', async (_req, res) => res.json(await ia.status()));

  const cachedLesson = (id) => studyLesson.cached(id) || studyLesson.cached(studies.grupoOf(id));

  // Lição pronta (do cache, também a de outro item da mesma história) ou o lugar na fila.
  router.get('/estudos/licao/:id', (req, res) => {
    const { id } = req.params;
    const hit = cachedLesson(id);
    if (hit) return res.json(hit);
    const job = lessonQueue.status(id);
    if (!job) return res.status(404).json({ error: 'Lição ainda não gerada' });
    res.json(job);
  });

  // ?refazer=1 descarta a lição guardada (dela e da história) e entra na fila de novo.
  router.post('/estudos/licao/:id', (req, res) => {
    const { id } = req.params;
    if (req.query.refazer === '1' && ia.enabled) [id, studies.grupoOf(id)].forEach((k) => studyLesson.discard(k));
    const hit = cachedLesson(id);
    if (hit) return res.json(hit);
    if (!ia.enabled) return res.status(503).json({ error: 'IA desligada (IA_URL vazio).' });
    if (!studies.find(id)) return res.status(404).json({ error: 'Item de estudo não encontrado' });
    res.status(202).json(lessonQueue.enqueue(id));
  });

  router.get('/estudos/guardados', (_req, res) => res.json(savedItems.list()));

  router.put('/estudos/guardados/:id', (req, res) => {
    try {
      const entry = savedItems.save(req.params.id, req.body || {});
      if (!entry) return res.status(404).json({ error: 'Item de estudo não encontrado' });
      res.json(entry);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/estudos/guardados/:id', (req, res) => {
    if (!savedItems.remove(req.params.id)) return res.status(404).json({ error: 'Item não está guardado' });
    res.status(204).end();
  });

  // Fontes sugeridas pelo Claude: o app já validou o feed; aprovar entra no catálogo, recusar não volta.
  router.get('/estudos/fontes-sugeridas', (_req, res) => res.json(discovery.list()));

  router.post('/estudos/fontes-sugeridas/buscar', async (_req, res) => {
    if (!ia.enabled) return res.status(503).json({ error: 'IA desligada (IA_URL vazio).' });
    try {
      const { adicionadas } = await discovery.discover();
      res.json({ adicionadas, ...discovery.list() });
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  });

  router.post('/estudos/fontes-sugeridas/:id/aprovar', (req, res) => {
    const fonte = discovery.approve(req.params.id);
    if (!fonte) return res.status(404).json({ error: 'Sugestão não encontrada' });
    res.json({ fonte, ...discovery.list() });
  });

  router.delete('/estudos/fontes-sugeridas/:id', (req, res) => {
    if (!discovery.reject(req.params.id)) return res.status(404).json({ error: 'Sugestão não encontrada' });
    res.status(204).end();
  });

  return router;
}
