import { Router } from 'express';

/** Marcar como lida (várias de uma vez) e desmarcar. */
export function readRoutes({ reads }) {
  const router = Router();

  router.put('/reads', (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids)) return res.status(400).json({ error: 'Envie { ids: [...] }' });
    res.json({ marcadas: reads.mark(ids.map(String)) });
  });

  router.delete('/reads/:id', (req, res) => {
    reads.unmark(req.params.id);
    res.json({ ok: true });
  });

  return router;
}
