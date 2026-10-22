import { Router } from 'express';

/** Feira de Estudos: Radar (feed, Atualizar) e lições do Claude. */
export function estudosRoutes({ studies, radar, studyLesson, ia }) {
  const router = Router();

  router.get('/estudos/feed', (_req, res) => res.json(studies.feed()));

  // A coleta é lenta (Reddit vai devagar): dispara em segundo plano e o front acompanha pelo feed.
  // Atualizar força todas as fontes, menos o Reddit buscado há menos de 30 min (ritmo por fonte).
  router.post('/estudos/refresh', (_req, res) => {
    radar.runNow(true);
    res.status(202).json({ started: true, meta: studies.meta() });
  });

  router.get('/estudos/ia', async (_req, res) => res.json(await ia.status()));

  router.get('/estudos/licao/:id', (req, res) => {
    const hit = studyLesson.cached(req.params.id);
    if (!hit) return res.status(404).json({ error: 'Lição ainda não gerada' });
    res.json(hit);
  });

  router.post('/estudos/licao/:id', async (req, res) => {
    const hit = studyLesson.cached(req.params.id);
    if (hit) return res.json(hit);
    if (!ia.enabled) return res.status(503).json({ error: 'IA desligada (IA_URL vazio).' });
    try {
      const lesson = await studyLesson.getOrCreate(req.params.id);
      if (!lesson) return res.status(404).json({ error: 'Item de estudo não encontrado' });
      res.json(lesson);
    } catch (err) {
      res.status(502).json({ error: `Não foi possível gerar a lição (${err.message})` });
    }
  });

  return router;
}
