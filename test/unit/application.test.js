/** Casos de uso com dependências falsas em memória: sem rede, sem disco. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollectNews } from '../../src/application/collect-news.js';
import { createFavorites } from '../../src/application/favorites.js';
import { createGetQuotes } from '../../src/application/get-quotes.js';
import { createNewsroom } from '../../src/application/newsroom.js';
import { createPruneNews } from '../../src/application/prune-news.js';
import { createReads } from '../../src/application/reads.js';
import { createTranslateArticle } from '../../src/application/translate-article.js';
import { createTranslateHeadlines } from '../../src/application/translate-headlines.js';

const NOW = Date.parse('2026-10-16T12:00:00Z');
const now = () => NOW;
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();

function memoryNews(items = []) {
  const map = new Map(items.map((i) => [i.id, i]));
  const meta = { sources: {} };
  return {
    all: () => [...map.values()],
    get: (id) => map.get(id) || null,
    put: (item) => map.set(item.id, item),
    remove: (id) => map.delete(id),
    meta: () => meta,
    updateMeta: (patch) => Object.assign(meta, patch),
    sourceStatus: (id) => meta.sources[id] || null,
    setSourceStatus: (id, s) => (meta.sources[id] = { ...meta.sources[id], ...s }),
    forgetSourcesExcept: () => {},
    save: () => {},
  };
}

const memoryArticles = () => {
  const map = new Map();
  return { read: (id) => map.get(id) || null, write: (a) => map.set(a.id, a), remove: (id) => map.delete(id), map };
};

const fakeTranslator = () => ({
  enabled: true,
  target: 'pt',
  calls: [],
  translate(texts) {
    this.calls.push(texts.length);
    return Promise.resolve(texts.map((t) => `PT ${t}`));
  },
  noteError() {},
});

describe('coleta', () => {
  const entry = (title, link, h = 1) => ({ title, link, contentSnippet: 'r', isoDate: hoursAgo(h) });
  const configFiles = (fontes) => ({
    readSources: () => fontes,
    readTags: () => ({ tags: [] }),
    readFilters: () => ({ urlContem: ['/pop/'] }),
  });

  function setup(feedsByUrl) {
    const news = memoryNews();
    const fontes = Object.keys(feedsByUrl).map((url, i) => ({ id: `f${i}`, nome: 'Fonte', regiao: 'nacional', area: 'geral', url }));
    const feeds = { read: async (url) => (feedsByUrl[url] instanceof Error ? Promise.reject(feedsByUrl[url]) : feedsByUrl[url]) };
    const pruneNews = createPruneNews({ news, favorites: { has: () => false }, articles: memoryArticles(), retentionDays: 3, now });
    const collect = createCollectNews({ news, feeds, configFiles: configFiles(fontes), pruneNews, retentionDays: 3, concurrency: 2, now, log: () => {} });
    return { news, collect };
  }

  test('guarda novas, corta filtradas, ignora velhas e duplicadas, registra falha', async () => {
    const { news, collect } = setup({
      a: [entry('Nova', 'https://x/1'), entry('Fofoca', 'https://x/pop/2'), entry('Velha', 'https://x/3', 24 * 10), entry('Nova', 'https://x/outra/1')],
      b: new Error('fora do ar'),
    });
    const fresh = await collect.run();
    assert.deepEqual(fresh.map((i) => i.title), ['Nova']);
    assert.equal(news.sourceStatus('f0').blocked, 1);
    assert.equal(news.sourceStatus('f0').count, 4);
    assert.deepEqual(news.sourceStatus('f1'), { ok: false, error: 'fora do ar', lastFetchAt: news.sourceStatus('f1').lastFetchAt, ms: 0 });
    assert.equal((await collect.run()).length, 0, 'segunda coleta não duplica');
  });

  test('chamadas simultâneas reaproveitam a mesma execução', async () => {
    const { collect } = setup({ a: [entry('Nova', 'https://x/1')] });
    const [p1, p2] = [collect.run(), collect.run()];
    assert.equal(p1, p2);
    assert.equal(collect.isRunning(), true);
    await p1;
    assert.equal(collect.isRunning(), false);
  });
});

describe('limpeza', () => {
  test('tira vencidas e apaga o texto salvo e a marca de lida, menos de favoritos', () => {
    const news = memoryNews([
      { id: 'velha', publishedAt: hoursAgo(24 * 5) },
      { id: 'fav', publishedAt: hoursAgo(24 * 5) },
      { id: 'nova', publishedAt: hoursAgo(1) },
    ]);
    const articles = memoryArticles();
    ['velha', 'fav'].forEach((id) => articles.write({ id }));
    const lidas = new Set(['velha', 'fav', 'nova']);
    const reads = { remove: (id) => lidas.delete(id) };
    const prune = createPruneNews({ news, favorites: { has: (id) => id === 'fav' }, articles, reads, retentionDays: 3, now });
    assert.equal(prune(), 2);
    assert.deepEqual(news.all().map((i) => i.id), ['nova']);
    assert.deepEqual([...articles.map.keys()], ['fav']);
    assert.deepEqual([...lidas], ['fav', 'nova']);
  });
});

describe('tradução', () => {
  test('manchetes: traduz título e resumo em lotes e avisa cada lote', async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, idioma: 'en', title: `t${i}`, summary: `s${i}` }));
    const translator = fakeTranslator();
    const chunks = [];
    const done = await createTranslateHeadlines({ news: memoryNews(items), translator })((c) => chunks.push(c.length));
    assert.equal(done, 12);
    assert.deepEqual(chunks, [10, 2]);
    assert.equal(items[0].titlePt, 'PT t0');
    assert.equal(items[0].summaryPt, 'PT s0');
  });

  test('matéria: progressiva, em lotes de 10, e pedidos para a mesma matéria vão em fila', async () => {
    const blocks = Array.from({ length: 25 }, (_, i) => ({ type: 'p', text: `b${i}` }));
    const articles = memoryArticles();
    articles.write({ id: '1', blocks });
    const translator = fakeTranslator();
    const translate = createTranslateArticle({ readArticle: async (item) => articles.read(item.id), articles, translator });
    const item = { id: '1', idioma: 'en', titlePt: 'PT título' };
    const [first, full] = await Promise.all([translate(item, { upto: 6 }), translate(item)]);
    assert.equal(first.blocksPtPartial.length, 6);
    assert.equal(full.blocksPt.length, 25);
    assert.equal(full.titlePt, 'PT título');
    assert.deepEqual(translator.calls, [6, 10, 9]);
  });
});

describe('favoritos', () => {
  test('salva cópia, baixa a matéria e recusa id desconhecido', async () => {
    const saved = new Map();
    const repo = {
      list: () => [...saved.values()],
      ids: () => [...saved.keys()],
      has: (id) => saved.has(id),
      add: (item, savedAt) => saved.set(item.id, { item, savedAt }),
      remove: (id) => saved.delete(id),
    };
    const fetched = [];
    const favorites = createFavorites({
      favorites: repo,
      news: memoryNews([{ id: 'x', title: 'X' }]),
      articles: memoryArticles(),
      readArticle: async (item) => fetched.push(item.id),
      now,
    });
    assert.equal(favorites.add('nao-existe'), false);
    assert.equal(favorites.add('x'), true);
    assert.deepEqual(favorites.list(), [{ id: 'x', title: 'X', savedAt: new Date(NOW).toISOString() }]);
    assert.deepEqual(fetched, ['x']);
  });
});

describe('lidas', () => {
  test('marca só notícias conhecidas (painel ou favoritos), sem repetir', () => {
    const saved = new Map();
    const repo = { ids: () => [...saved.keys()], add: (ids, at) => ids.forEach((id) => saved.set(id, at)), remove: (id) => saved.delete(id) };
    const reads = createReads({ reads: repo, news: memoryNews([{ id: 'a' }]), favorites: { has: (id) => id === 'fav' }, now });
    assert.equal(reads.mark(['a', 'a', 'fav', 'sumiu']), 2);
    assert.deepEqual(reads.ids(), ['a', 'fav']);
    assert.equal(saved.get('a'), new Date(NOW).toISOString());
    assert.equal(reads.mark(['sumiu']), 0);
    reads.unmark('a');
    assert.deepEqual(reads.ids(), ['fav']);
  });
});

describe('cotações', () => {
  const defs = [
    { id: 'ibov', nome: 'Ibovespa', simbolo: '^BVSP', casas: 0 },
    { id: 'x', nome: 'X', simbolo: 'X' },
  ];
  const market = (calls) => ({
    enabled: true,
    quote: async (s) => {
      calls.push(s);
      if (s === 'X') throw new Error('HTTP 404');
      return { price: 110, previousClose: 100, currency: 'BRL', time: null };
    },
  });

  test('calcula variação, marca erro por ativo e guarda por um tempo', async () => {
    const calls = [];
    let t = NOW;
    const getQuotes = createGetQuotes({ configFiles: { readQuotes: () => defs }, market: market(calls), ttlMs: 60000, now: () => t });
    const [ibov, x] = await getQuotes();
    assert.deepEqual([ibov.change, ibov.changePct, ibov.direction, ibov.casas], [10, 10, 1, 0]);
    assert.deepEqual(x, { id: 'x', nome: 'X', simbolo: 'X', error: 'HTTP 404' });
    await getQuotes();
    assert.equal(calls.length, 2, 'dentro do prazo usa o que guardou');
    t += 60001;
    await getQuotes();
    assert.equal(calls.length, 4);
  });

  test('pedidos simultâneos fazem uma consulta só; desligado devolve vazio', async () => {
    const calls = [];
    const getQuotes = createGetQuotes({ configFiles: { readQuotes: () => defs }, market: market(calls), ttlMs: 60000, now });
    await Promise.all([getQuotes(), getQuotes()]);
    assert.equal(calls.length, 2);
    const off = createGetQuotes({ configFiles: { readQuotes: () => defs }, market: { enabled: false }, ttlMs: 1, now });
    assert.deepEqual(await off(), []);
  });
});

describe('redação', () => {
  test('refresh avisa início, novas e status; quem pega carona não avisa de novo', async () => {
    const events = [];
    let release;
    const gate = new Promise((r) => (release = r));
    let running = false;
    const collect = {
      isRunning: () => running,
      run: () => {
        running = true;
        return gate.then(() => {
          running = false;
          return [{ id: 'n' }];
        });
      },
    };
    const newsroom = createNewsroom({
      collect,
      pruneNews: () => 0,
      translateHeadlines: async () => 0,
      news: memoryNews(),
      events: { publish: (e) => events.push(e) },
      status: () => ({}),
      log: () => {},
    });
    const a = newsroom.refresh('manual');
    const b = newsroom.refresh('ao vivo');
    release();
    await Promise.all([a, b]);
    assert.deepEqual(events, ['status', 'novas', 'status']);
  });
});
