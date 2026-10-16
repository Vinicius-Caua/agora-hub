import { Router } from 'express';

/** Voz local (Piper): o painel fala com o container só por aqui. */
export function voiceRoutes({ piper }) {
  const router = Router();

  router.get('/voz/vozes', async (_req, res) => res.json(await piper.voices()));

  router.post('/voz/falar', async (req, res) => {
    if (!piper.enabled) return res.status(503).json({ error: 'Voz local desligada' });
    try {
      const { status, type, body } = await piper.speak(req.body);
      res.status(status).type(type).send(body);
    } catch (err) {
      res.status(502).json({ error: `Voz local indisponível (${err.message})` });
    }
  });

  return router;
}
