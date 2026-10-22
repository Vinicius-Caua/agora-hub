import { Router } from 'express';

const MAX_RESULTS = 100;

/** Biblioteca: documentação offline (DevDocs) e busca única em docs, Radar, lições e notícias. */
export function bibliotecaRoutes({ library }) {
  const router = Router();

  router.get('/biblioteca/docs', async (_req, res) => {
    const instalados = library.installed();
    try {
      res.json({ catalogo: await library.catalog(), instalados });
    } catch (err) {
      res.json({ catalogo: [], instalados, erro: err.message }); // offline: o instalado continua valendo
    }
  });

  // Baixar e indexar é lento: responde 202 e o front acompanha o status em /biblioteca/docs.
  router.post('/biblioteca/docs/:slug', async (req, res) => {
    const { slug } = req.params;
    if (!(await library.canInstall(slug))) return res.status(404).json({ error: 'Docset não encontrado no catálogo' });
    library.install(slug).catch(() => {}); // o erro fica no status do docset
    const current = library.installed().find((d) => d.slug === slug);
    res.status(202).json(current || { slug, status: 'downloading' });
  });

  router.delete('/biblioteca/docs/:slug', (req, res) => {
    if (!library.remove(req.params.slug)) return res.status(404).json({ error: 'Docset não instalado' });
    res.status(204).end();
  });

  router.get('/biblioteca/docs/:slug/pagina', (req, res) => {
    const html = library.page(req.params.slug, String(req.query.path ?? ''));
    if (html === null) return res.status(404).json({ error: 'Página não encontrada' });
    res.set({ 'Content-Security-Policy': "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' });
    res.type('html').send(html);
  });

  router.get('/biblioteca/busca', (req, res) => {
    const tipos = String(req.query.tipos ?? '').split(',').filter(Boolean);
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), MAX_RESULTS);
    res.json({ resultados: library.search(String(req.query.q ?? ''), { tipos, limit }) });
  });

  return router;
}
