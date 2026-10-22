/**
 * Ponto de entrada: monta as peças (composição) e sobe o servidor.
 *   domain/          regras puras (notícia, tags, filtros, matéria, edição)
 *   application/     casos de uso (coletar, traduzir, ler matéria, favoritos, lidas, cotações, redação)
 *   infrastructure/  mundo externo (feeds, páginas, LibreTranslate, Piper, cotações, arquivos JSON)
 *   interface/       HTTP (rotas, tempo real) e relógios
 */
import { createCollectNews } from './application/collect-news.js';
import { createFavorites } from './application/favorites.js';
import { createFindNews } from './application/find-news.js';
import { createGetQuotes } from './application/get-quotes.js';
import { createListFeed } from './application/list-feed.js';
import { createNewsroom } from './application/newsroom.js';
import { createPanelStatus } from './application/panel-status.js';
import { createPruneNews } from './application/prune-news.js';
import { createReadArticle } from './application/read-article.js';
import { createReads } from './application/reads.js';
import { createTranslateArticle } from './application/translate-article.js';
import { createTranslateHeadlines } from './application/translate-headlines.js';
import { createStudies } from './application/studies.js';
import { createStudyLesson } from './application/study-lesson.js';
import { createClaudeIaClient } from './infrastructure/ai/claude-ia-client.js';
import { createSerialHostFeedReader } from './infrastructure/feeds/serial-host-feed-reader.js';
import { createArticleExtractor } from './infrastructure/articles/readability-extractor.js';
import { createConfigFiles } from './infrastructure/config/config-files.js';
import { config } from './infrastructure/config/env.js';
import { createFeedReader } from './infrastructure/feeds/rss-feed-reader.js';
import { createTextFetcher } from './infrastructure/http/fetch-text.js';
import { createYahooQuotes } from './infrastructure/quotes/yahoo-quotes.js';
import { createPiperClient } from './infrastructure/speech/piper-client.js';
import { createArticleRepository } from './infrastructure/storage/article-repository.js';
import { createFavoritesRepository } from './infrastructure/storage/favorites-repository.js';
import { createNewsRepository } from './infrastructure/storage/news-repository.js';
import { createReadsRepository } from './infrastructure/storage/reads-repository.js';
import { createLibreTranslate } from './infrastructure/translation/libretranslate-client.js';
import { createHttpApp } from './interface/http/app.js';
import { createSseHub } from './interface/http/sse-hub.js';
import { startScheduler } from './interface/scheduler.js';
import fs from 'node:fs';
import path from 'node:path';

/* ------------------------------ infraestrutura ------------------------------ */

const fetchText = createTextFetcher({ userAgent: config.userAgent, timeoutMs: config.fetchTimeoutMs });
const configFiles = createConfigFiles(config);
const feeds = createFeedReader({ fetchText });
const extractor = createArticleExtractor({ fetchText });
const translator = createLibreTranslate({ url: config.ltUrl, apiKey: config.ltApiKey, target: config.ltTarget });
const piper = createPiperClient({ url: config.vozUrl });
const market = createYahooQuotes({ url: config.cotacoesUrl, userAgent: config.userAgent, timeoutMs: config.fetchTimeoutMs });
const news = createNewsRepository(config.dataDir);
const favoritesRepo = createFavoritesRepository(config.dataDir);
const articles = createArticleRepository(config.dataDir);
const readsRepo = createReadsRepository(config.dataDir);
const hub = createSseHub();

/* ------------------------------- casos de uso ------------------------------- */

const pruneNews = createPruneNews({ news, favorites: favoritesRepo, articles, reads: readsRepo, retentionDays: config.retentionDays });
const collect = createCollectNews({
  news,
  feeds,
  configFiles,
  pruneNews,
  retentionDays: config.retentionDays,
  concurrency: config.fetchConcurrency,
});
const readArticle = createReadArticle({ articles, extractor });
const panelStatus = createPanelStatus({ news, collect, translator, editionTime: config.editionTime, liveIntervalMin: config.liveIntervalMin });
const newsroom = createNewsroom({
  collect,
  pruneNews,
  translateHeadlines: createTranslateHeadlines({ news, translator }),
  news,
  events: hub,
  status: panelStatus,
});

/* ----------------------------- Feira de Estudos ----------------------------- */
// Store, fontes e coleta próprios: estudos e notícias nunca se misturam. Tags e filtros são os mesmos.

const estudosDir = path.join(config.dataDir, 'estudos');
fs.mkdirSync(estudosDir, { recursive: true });
const estudosRepo = createNewsRepository(estudosDir);
const estudosFiles = createConfigFiles({ ...config, fontesFile: config.estudosFontesFile });
const noFiles = { has: () => false, remove: () => {} }; // estudos não têm favoritos, matérias nem lidas
const pruneEstudos = createPruneNews({ news: estudosRepo, favorites: noFiles, articles: noFiles, reads: noFiles, retentionDays: config.estudosRetentionDays });
const readEstudosSources = () => (fs.existsSync(config.estudosFontesFile) ? estudosFiles.readSources() : []);
const REDDIT_FRESH_MS = { manual: 30 * 60000, relógio: 2 * 3600000, início: 2 * 3600000 }; // Reddit: top da semana muda devagar
let redditFreshMs = REDDIT_FRESH_MS.relógio;
const studies = createStudies({
  onStart: (reason) => (redditFreshMs = REDDIT_FRESH_MS[reason] ?? REDDIT_FRESH_MS.relógio),
  intervalMin: config.estudosIntervalMin,
  repo: estudosRepo,
  readSources: readEstudosSources,
  retentionDays: config.estudosRetentionDays,
  translator,
  translateHeadlines: createTranslateHeadlines({ news: estudosRepo, translator }), // mesmo tradutor das notícias
  collect: createCollectNews({
    news: estudosRepo,
    feeds: createSerialHostFeedReader({ feeds, hosts: ['reddit.com'], gapMs: 15000, freshMs: () => redditFreshMs }), // Reddit: um por vez, com folga (429)
    configFiles: { ...estudosFiles, readSources: readEstudosSources },
    pruneNews: pruneEstudos,
    retentionDays: config.estudosRetentionDays,
    concurrency: config.fetchConcurrency,
  }),
});
const ia = createClaudeIaClient({ url: config.iaUrl });
const studyLesson = createStudyLesson({ dir: path.join(estudosDir, 'licoes'), ia, find: studies.find });

const app = createHttpApp({
  publicDir: config.publicDir,
  hub,
  news,
  collect,
  configFiles,
  newsroom,
  panelStatus,
  piper,
  readArticle,
  listFeed: createListFeed({ news, retentionDays: config.retentionDays }),
  findNews: createFindNews({ news, favorites: favoritesRepo }),
  translateArticle: createTranslateArticle({ readArticle, articles, translator }),
  favorites: createFavorites({ favorites: favoritesRepo, news, articles, readArticle }),
  reads: createReads({ reads: readsRepo, news, favorites: favoritesRepo }),
  getQuotes: createGetQuotes({ configFiles, market, ttlMs: config.cotacoesCacheMin * 60000 }),
  studies,
  studyLesson,
  ia,
});

/* ---------------------------------- início ---------------------------------- */

app.listen(config.port, () => {
  console.log(`Ágora rodando em http://localhost:${config.port}`);
  pruneNews();
  setTimeout(() => newsroom.refresh('início'), 1000);
  setTimeout(() => studies.refresh('início'), 3000);
});

setInterval(() => studies.refresh('relógio'), config.estudosIntervalMin * 60000);

startScheduler({ newsroom, news, hub, ...config });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    news.flush();
    favoritesRepo.flush();
    readsRepo.flush();
    estudosRepo.flush();
    process.exit(0);
  });
}
