import express from 'express';
import { bibliotecaRoutes } from './routes/biblioteca.js';
import { estudosRoutes } from './routes/estudos.js';
import { articleRoutes } from './routes/articles.js';
import { favoriteRoutes } from './routes/favorites.js';
import { feedRoutes } from './routes/feed.js';
import { iaRoutes } from './routes/ia.js';
import { quoteRoutes } from './routes/quotes.js';
import { readRoutes } from './routes/reads.js';
import { voiceRoutes } from './routes/voice.js';
import { sameOriginOnly } from './same-origin.js';

/** Monta o Express: API em /api e a interface (PWA) estática. */
export function createHttpApp(deps) {
  const app = express();
  app.use('/api', sameOriginOnly); // antes de ler o corpo: POST/PUT/DELETE de outro site nem chegam às rotas
  app.use(express.json());
  app.use('/api', feedRoutes(deps), articleRoutes(deps), favoriteRoutes(deps), readRoutes(deps), quoteRoutes(deps), voiceRoutes(deps), estudosRoutes(deps), bibliotecaRoutes(deps), iaRoutes(deps));
  app.use(
    express.static(deps.publicDir, {
      // O service worker precisa ser conferido sempre para o PWA pegar versões novas
      setHeaders: (res, file) => file.endsWith('sw.js') && res.set('Cache-Control', 'no-cache'),
    }),
  );
  return app;
}
