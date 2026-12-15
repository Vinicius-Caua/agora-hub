import { Router } from 'express';

/** Painel Uso da IA (IA-USO): tokens, pedidos, custo estimado e recusas por cota, mais o status do container. */
export function iaRoutes({ iaUsage, ia }) {
  const router = Router();
  router.get('/ia/uso', async (_req, res) => res.json({ ...iaUsage.summary(), status: await ia.status() }));
  return router;
}
