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
import { createLessonQueue } from './application/lesson-queue.js';
import { createSavedItems } from './application/saved-items.js';
import { createStudies } from './application/studies.js';
import { createStudyCurator } from './application/study-curator.js';
import { createSourceDiscovery } from './application/source-discovery.js';
import { createDocExcerpts } from './application/doc-excerpts.js';
import { createStudyLesson } from './application/study-lesson.js';
import { createStudyScheduler } from './application/study-scheduler.js';
import { createIndexContent } from './application/index-content.js';
import { createLibrary } from './application/library.js';
import { createDevdocsClient } from './infrastructure/library/devdocs-client.js';
import { createSearchIndex } from './infrastructure/library/search-index.js';
import { sanitizeDoc } from './infrastructure/library/sanitize-doc.js';
import { createIaClient } from './infrastructure/ai/ia-client.js';
import { createIaUsage } from './application/ia-usage.js';
import { createIaUsageRepository } from './infrastructure/storage/ia-usage-repository.js';
import { createStudySources } from './infrastructure/config/study-sources.js';
import { createCisaKevReader } from './infrastructure/feeds/cisa-kev-reader.js';
import { createSerialHostFeedReader } from './infrastructure/feeds/serial-host-feed-reader.js';
import { createSourceReader } from './infrastructure/feeds/source-readers.js';
import { createStackExchangeReader } from './infrastructure/feeds/stackexchange-reader.js';
import { createArticleExtractor } from './infrastructure/articles/readability-extractor.js';
import { createConfigFiles } from './infrastructure/config/config-files.js';
import { config } from './infrastructure/config/env.js';
import { createFeedReader } from './infrastructure/feeds/rss-feed-reader.js';
import { createTextFetcher } from './infrastructure/http/fetch-text.js';
import { createYahooQuotes } from './infrastructure/quotes/yahoo-quotes.js';
import { createPiperClient } from './infrastructure/speech/piper-client.js';
import { createArticleRepository } from './infrastructure/storage/article-repository.js';
import { createFavoritesRepository } from './infrastructure/storage/favorites-repository.js';
import { createLessonQueueRepository } from './infrastructure/storage/lesson-queue-repository.js';
import { createSavedItemsRepository } from './infrastructure/storage/saved-items-repository.js';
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

// Biblioteca: índice de busca único (docs, Radar, lições, notícias) e documentação offline do DevDocs.
const bibliotecaDir = path.join(config.dataDir, 'biblioteca');
const searchIndex = createSearchIndex(path.join(bibliotecaDir, 'indice.db'));
const indexContent = createIndexContent({ index: searchIndex });
const library = createLibrary({
  devdocs: createDevdocsClient({ fetchText, catalogUrl: config.devdocsUrl, docsUrl: config.devdocsDocsUrl }),
  index: searchIndex,
  dir: path.join(bibliotecaDir, 'docs'),
  events: hub,
  sanitize: sanitizeDoc,
});

const pruneNews = createPruneNews({
  news,
  favorites: favoritesRepo,
  articles,
  reads: readsRepo,
  retentionDays: config.retentionDays,
  onPruned: indexContent.removeNoticias, // a busca não fica com resultado de notícia que já saiu
});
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
  onCollected: indexContent.noticias,
});

/* ----------------------------- Feira de Estudos ----------------------------- */
// Store, fontes e coleta próprios: estudos e notícias nunca se misturam. Tags e filtros são os mesmos.
// Radar: cada fonte tem o seu ritmo (study-scheduler.js); tipos rss, stackexchange e cisa-kev.

// A IA é opcional: falha em segundo plano só vai para o log, nunca derruba o app.
const logBackground = (err) => console.log(`[estudos] tarefa da IA falhou: ${err?.message || err}`);
/** Tarefa disparada sem await: erro (até síncrono) só vai para o log; uma rejeição solta derrubaria o processo. */
const background = (what, work) =>
  Promise.resolve()
    .then(work)
    .catch((err) => console.log(`[${what}] falhou: ${err?.message || err}`));
const estudosDir = path.join(config.dataDir, 'estudos');
fs.mkdirSync(estudosDir, { recursive: true });
const estudosRepo = createNewsRepository(estudosDir);
const estudosFiles = createConfigFiles({ ...config, fontesFile: config.estudosFontesFile });
const noFiles = { has: () => false, remove: () => {} }; // estudos não têm favoritos, matérias nem lidas
const pruneEstudos = createPruneNews({ news: estudosRepo, favorites: noFiles, articles: noFiles, reads: noFiles, retentionDays: config.estudosRetentionDays, onPruned: indexContent.removeRadar });
const studySources = createStudySources({ fontesFile: config.estudosFontesFile, extrasFile: path.join(estudosDir, 'fontes-extras.json') });
const readEstudosSources = studySources.read;
// Um pedido por vez no Reddit (429 com várias consultas juntas) e na API do Stack Exchange.
const studyReaders = createSerialHostFeedReader({
  hosts: ['api.stackexchange.com'],
  gapMs: 1000,
  feeds: createSerialHostFeedReader({
    hosts: ['reddit.com'],
    gapMs: 15000,
    feeds: createSourceReader({
      readers: { rss: feeds, stackexchange: createStackExchangeReader({ fetchText }), 'cisa-kev': createCisaKevReader({ fetchText }) },
    }),
  }),
});
const studies = createStudies({
  repo: estudosRepo,
  readSources: readEstudosSources,
  readPerfil: estudosFiles.readPerfil, // relido a cada pedido do feed
  retentionDays: config.estudosRetentionDays,
  onCollected: (fresh) => indexContent.radar(fresh), // o curador tem relógio próprio (a cada 6 h), não roda a cada coleta
  translator,
  translateHeadlines: createTranslateHeadlines({ news: estudosRepo, translator }), // mesmo tradutor das notícias
  collect: createCollectNews({
    news: estudosRepo,
    feeds: studyReaders,
    configFiles: { ...estudosFiles, readSources: readEstudosSources },
    pruneNews: pruneEstudos,
    retentionDays: config.estudosRetentionDays,
    concurrency: config.fetchConcurrency,
  }),
});
const radar = createStudyScheduler({
  collectSome: (fontes, reason) => studies.refresh(reason, fontes),
  fontes: readEstudosSources,
  statusOf: (id) => estudosRepo.sourceStatus(id),
});
const iaDir = path.join(config.dataDir, 'ia');
fs.mkdirSync(iaDir, { recursive: true });
const iaUsageRepo = createIaUsageRepository(iaDir);
const iaUsage = createIaUsage({ repo: iaUsageRepo, readConfig: configFiles.readIa });
const ia = createIaClient({ url: config.iaUrl, onUsage: iaUsage.record }); // cada chamada ao Gemini entra no painel Uso da IA
const curator = createStudyCurator({
  items: studies.ranked,
  repo: estudosRepo,
  ia,
  enabled: config.iaCuradoria,
  maxPerDay: config.iaCuradoriaMaxDia,
  minBatch: config.iaCuradoriaLoteMin,
  bootDelayMs: 5000,
  stateFile: path.join(estudosDir, 'curadoria.json'), // cooldown e contador do dia sobrevivem ao reinício
});
const discovery = createSourceDiscovery({ ia, readSource: (f) => studyReaders.read(f.url, f), catalog: readEstudosSources, dir: estudosDir, auto: config.iaDescoberta, allowHosts: config.descobertaHostsPermitidos });
// A lição recebe até 3 trechos da documentação local (Biblioteca) para citar as versões do Vinicius.
const docExcerpts = createDocExcerpts({ search: library.search });
const studyLesson = createStudyLesson({ dir: path.join(estudosDir, 'licoes'), ia, find: studies.find, docs: docExcerpts, onSaved: indexContent.licao });
// A lição é gerada e guardada sob o grupoId (o líder da história): qualquer fonte da história acha a mesma lição.
// Fila persistente (fila.json): "Estudar isto" enfileira, um worker gera uma lição por vez.
const filaRepo = createLessonQueueRepository(estudosDir);
const lessonQueue = createLessonQueue({ repo: filaRepo, generate: (id) => studyLesson.getOrCreate(studies.grupoOf(id)), groupOf: studies.grupoOf });
const guardadosRepo = createSavedItemsRepository(estudosDir);
const savedItems = createSavedItems({ repo: guardadosRepo, items: studies.find });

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
  radar,
  studyLesson,
  discovery,
  lessonQueue,
  savedItems,
  ia,
  iaUsage,
  library,
});

/* ---------------------------------- início ---------------------------------- */

app.listen(config.port, () => {
  console.log(`Ágora rodando em http://localhost:${config.port}`);
  background('limpeza', () => pruneNews());
  setTimeout(() => background('coleta:início', () => newsroom.refresh('início')), 1000);
  // Só as fontes devidas (o ritmo sobrevive ao reinício); o curador começa depois dessa primeira coleta:
  // uma volta 5 s depois e então a cada 6 h (nunca rejeita).
  setTimeout(() => background('estudos', () => radar.runNow()).finally(() => curator.start()), 3000);
  radar.start();
  // IA_DESCOBERTA (desligada por padrão): semanal, conferida ao subir e de hora em hora; desligada, só o botão
  setTimeout(() => discovery.runIfDue().catch(logBackground), 60000);
  setInterval(() => discovery.runIfDue().catch(logBackground), 3600000);
  background('fila de lições', () => lessonQueue.start()); // retoma o que a fila tinha ao reiniciar
  // Só o que falta no índice, em lotes; tira também o que a retenção apagou enquanto o app estava fora.
  setTimeout(() => {
    background('biblioteca', async () => {
      await indexContent.sync('noticias', news.all());
      await indexContent.sync('radar', estudosRepo.all());
    });
  }, 2000);
  // Docsets preselecionados: em segundo plano, um por vez, só os que faltam (lista vazia = desligado)
  if (config.bibliotecaPreselecao.length) setTimeout(() => background('biblioteca', () => library.ensurePreselected(config.bibliotecaPreselecao)), 10000);
});

startScheduler({ newsroom, news, hub, ...config });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    news.flush();
    favoritesRepo.flush();
    readsRepo.flush();
    estudosRepo.flush();
    filaRepo.flush();
    guardadosRepo.flush();
    iaUsageRepo.flush();
    process.exit(0);
  });
}
