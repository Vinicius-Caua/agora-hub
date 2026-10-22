import { Router } from 'express';

/** Faixa de cotações do topo. */
export function quoteRoutes({ getQuotes }) {
  const router = Router();

  router.get('/quotes', async (_req, res) => {
    res.json(await getQuotes());
  });

  return router;
}
