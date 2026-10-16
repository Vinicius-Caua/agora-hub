import { Router } from 'express';

/** Matéria completa e tradução progressiva dela. */
export function articleRoutes({ findNews, readArticle, translateArticle }) {
  const router = Router();

  /** Resolve a notícia do :id ou responde 404. */
  const withItem = (handler) => (req, res) => {
    const item = findNews(req.params.id);
    if (!item) return res.status(404).json({ error: 'Notícia não encontrada' });
    return handler(item, req, res);
  };

  router.get(
    '/article/:id',
    withItem(async (item, req, res) => {
      try {
        res.json(await readArticle(item, { force: req.query.force === '1' }));
      } catch (err) {
        res.status(502).json({ error: `Não foi possível abrir a matéria (${err.message})` });
      }
    }),
  );

  router.post(
    '/article/:id/translate',
    withItem(async (item, req, res) => {
      try {
        res.json(await translateArticle(item, { upto: Number(req.query.ate) || Infinity }));
      } catch (err) {
        res.status(502).json({ error: `Tradução indisponível (${err.message})` });
      }
    }),
  );

  return router;
}
