import { Router } from 'express';

export function favoriteRoutes({ favorites }) {
  const router = Router();

  router.get('/favorites', (_req, res) => res.json(favorites.list()));

  router.put('/favorites/:id', (req, res) => {
    if (!favorites.add(req.params.id)) return res.status(404).json({ error: 'Notícia não encontrada' });
    res.json({ ok: true });
  });

  router.delete('/favorites/:id', (req, res) => {
    favorites.remove(req.params.id);
    res.json({ ok: true });
  });

  return router;
}
