import { Router } from 'express';

/** Feira de Estudos: "Em alta" (feed, coleta manual) e lições do Claude. */
export function estudosRoutes({ studies, studyLesson, ia }) {
  const router = Router();

  router.get('/estudos/feed', (_req, res) => res.json(studies.feed()));

  // A coleta é lenta (Reddit vai devagar): dispara em segundo plano e o front acompanha pelo feed.
  router.post('/estudos/refresh', (_req, res) => {
    const meta = studies.start('manual');
    res.status(202).json({ started: true, meta });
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
