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
import { createConfigFiles } from '../../src/infrastructure/config/config-files.js';
import { createLessonQueue } from '../../src/application/lesson-queue.js';
import { createSavedItems } from '../../src/application/saved-items.js';
import { createStudies } from '../../src/application/studies.js';
import { createStudyScheduler } from '../../src/application/study-scheduler.js';
import { createCisaKevReader } from '../../src/infrastructure/feeds/cisa-kev-reader.js';
import { createSerialHostFeedReader } from '../../src/infrastructure/feeds/serial-host-feed-reader.js';
import { createSourceReader } from '../../src/infrastructure/feeds/source-readers.js';
import { createStackExchangeReader } from '../../src/infrastructure/feeds/stackexchange-reader.js';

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

describe('limpeza avisa o índice', () => {
  test('onPruned recebe os ids que saíram (para tirar da busca)', () => {
    const news = memoryNews([{ id: 'velha', publishedAt: hoursAgo(24 * 5) }, { id: 'nova', publishedAt: hoursAgo(1) }]);
    const pruned = [];
    const prune = createPruneNews({ news, favorites: { has: () => false }, articles: memoryArticles(), reads: { remove() {} }, retentionDays: 3, now, onPruned: (ids) => pruned.push(...ids) });
    prune();
    prune();
    assert.deepEqual(pruned, ['velha']);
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

describe('Radar: tipos de fonte', () => {
  const jsonFetcher = (body) => {
    const calls = [];
    const fetchText = async (url, opts) => (calls.push({ url, opts }), { text: JSON.stringify(body), finalUrl: url });
    return { fetchText, calls };
  };

  test('Stack Exchange: items[] vira entrada, com entidades HTML decodificadas e janela de 30 dias', async () => {
    const { fetchText, calls } = jsonFetcher({
      items: [
        { title: 'Why doesn&#39;t &quot;Eloquent&quot; eager load &amp; cache?', link: 'https://stackoverflow.com/q/1', creation_date: 1792600000, score: 42, tags: ['php', 'laravel'], answer_count: 3 },
      ],
      quota_remaining: 290,
    });
    const reader = createStackExchangeReader({ fetchText, now });
    const [entry] = await reader.read('https://api.stackexchange.com/2.3/questions?order=desc&sort=votes&tagged=php&site=stackoverflow&pagesize=30');
    assert.equal(entry.title, 'Why doesn\'t "Eloquent" eager load & cache?');
    assert.equal(entry.link, 'https://stackoverflow.com/q/1');
    assert.equal(entry.date, new Date(1792600000 * 1000).toISOString());
    assert.match(entry.summary, /42 votos/);
    assert.match(entry.summary, /php, laravel/);
    const asked = new URL(calls[0].url);
    assert.equal(asked.searchParams.get('fromdate'), String(Math.floor((NOW - 30 * 86400000) / 1000)));
    assert.equal(asked.searchParams.get('tagged'), 'php');
    assert.match(calls[0].opts.accept, /json/);
  });

  test('Stack Exchange: erro da API vira falha da fonte', async () => {
    const { fetchText } = jsonFetcher({ error_id: 502, error_name: 'throttle_violation', error_message: 'too many requests' });
    await assert.rejects(createStackExchangeReader({ fetchText, now }).read('https://api.stackexchange.com/2.3/questions?site=stackoverflow'), /throttle_violation/);
  });

  test('CISA KEV: vulnerabilities[] vira entrada com link do NVD, as mais novas primeiro', async () => {
    const { fetchText } = jsonFetcher({
      vulnerabilities: [
        { cveID: 'CVE-2024-0001', vendorProject: 'Acme', product: 'Web', vulnerabilityName: 'Acme Web SQL Injection', shortDescription: 'Acme Web contains a SQL injection.', dateAdded: '2026-10-01' },
        { cveID: 'CVE-2026-1234', vendorProject: 'PHP', product: 'PHP', vulnerabilityName: 'PHP CGI Argument Injection', shortDescription: 'PHP contains an argument injection.', dateAdded: '2026-10-20' },
      ],
    });
    const entries = await createCisaKevReader({ fetchText }).read('https://cisa.example/kev.json');
    assert.deepEqual(entries.map((e) => e.link), ['https://nvd.nist.gov/vuln/detail/CVE-2026-1234', 'https://nvd.nist.gov/vuln/detail/CVE-2024-0001']);
    assert.equal(entries[0].title, 'CVE-2026-1234: PHP CGI Argument Injection');
    assert.equal(entries[0].summary, 'PHP contains an argument injection.');
    assert.equal(entries[0].date, new Date('2026-10-20T00:00:00Z').toISOString());
  });

  test('Stack Exchange: corpo que não é lista (ou nem é JSON) falha com mensagem clara', async () => {
    const reader = (text) => createStackExchangeReader({ fetchText: async () => ({ text }), now });
    await assert.rejects(reader('{}').read('https://api.stackexchange.com/2.3/questions'), /sem a lista items/);
    await assert.rejects(reader('<html>bloqueado</html>').read('https://api.stackexchange.com/2.3/questions'), /resposta não é JSON/);
  });

  test('CISA KEV: corpo sem lista ou HTML falha com mensagem clara', async () => {
    const reader = (text) => createCisaKevReader({ fetchText: async () => ({ text }) });
    await assert.rejects(reader('{}').read('u'), /sem a lista vulnerabilities/);
    await assert.rejects(reader('<html>x</html>').read('u'), /resposta não é JSON/);
  });

  test('CISA KEV: registro sem cveID ou com data inválida sai e os bons passam', async () => {
    const bom = (cveID, dateAdded) => ({ cveID, vulnerabilityName: 'N', shortDescription: 'd', dateAdded });
    const { fetchText } = jsonFetcher({ vulnerabilities: [bom('CVE-1', '2026-10-01'), { vulnerabilityName: 'sem id', dateAdded: '2026-10-02' }, bom('CVE-2', undefined), bom('CVE-3', 'ontem'), bom('CVE-4', '2026-10-05')] });
    const entries = await createCisaKevReader({ fetchText }).read('u');
    assert.deepEqual(entries.map((e) => e.link.split('/').pop()), ['CVE-4', 'CVE-1']);
  });

  test('o leitor escolhe pelo tipo da fonte; sem tipo é RSS; tipo desconhecido falha', async () => {
    const leitor = (nome) => ({ read: async (url) => [{ title: nome, link: url }] });
    const reader = createSourceReader({ readers: { rss: leitor('rss'), stackexchange: leitor('se'), 'cisa-kev': leitor('kev') } });
    assert.equal((await reader.readSource({ url: 'u' }))[0].title, 'rss');
    assert.equal((await reader.readSource({ url: 'u', tipo: 'rss' }))[0].title, 'rss');
    assert.equal((await reader.readSource({ url: 'u', tipo: 'stackexchange' }))[0].title, 'se');
    assert.equal((await reader.read('outra', { tipo: 'cisa-kev' }))[0].link, 'outra', 'read(url, fonte) serve às alternativas');
    await assert.rejects(reader.readSource({ url: 'u', tipo: 'gopher' }), /gopher/);
  });

  test('fila por host: 429 com espera longa falha na hora (a fonte volta pelo ritmo), curta espera e tenta de novo', async () => {
    const slept = [];
    const limited = (sec) => Object.assign(new Error('HTTP 429'), { retryAfterSec: sec });
    let calls = 0;
    const feeds = { read: async () => (calls++ === 0 ? Promise.reject(limited(calls === 1 ? 600 : 1)) : []) };
    const serial = createSerialHostFeedReader({ feeds, hosts: ['reddit.com'], gapMs: 0, maxWaitMs: 20000, sleep: async (ms) => slept.push(ms) });
    await assert.rejects(serial.read('https://www.reddit.com/r/a/.rss'), (err) => err.retryAfterSec === 600);
    assert.deepEqual(slept.filter((ms) => ms > 0), [], 'não segura a fila por 10 min');
    calls = 0;
    const curto = { read: async () => (calls++ === 0 ? Promise.reject(limited(1)) : ['ok']) };
    const serial2 = createSerialHostFeedReader({ feeds: curto, hosts: ['reddit.com'], gapMs: 0, maxWaitMs: 20000, sleep: async (ms) => slept.push(ms) });
    assert.deepEqual(await serial2.read('https://www.reddit.com/r/a/.rss'), ['ok']);
  });
});

describe('Radar: coleta por fonte e relógio', () => {
  const MIN = 60000;
  const entry = (title, link) => ({ title, link, contentSnippet: 'r', isoDate: hoursAgo(1) });

  function setup(fontes, feedsByUrl, clock = { t: NOW }) {
    const news = memoryNews();
    const read = [];
    const feeds = { read: async (url) => (read.push(url), feedsByUrl[url] instanceof Error ? Promise.reject(feedsByUrl[url]) : feedsByUrl[url] || []) };
    const pruneNews = createPruneNews({ news, favorites: { has: () => false }, articles: memoryArticles(), retentionDays: 3, now });
    const configFiles = { readSources: () => fontes, readTags: () => ({ tags: [] }), readFilters: () => ({}) };
    const collect = createCollectNews({ news, feeds, configFiles, pruneNews, retentionDays: 3, concurrency: 2, now: () => clock.t, log: () => {} });
    return { news, collect, read };
  }

  test('run(fontes) coleta só as escolhidas e mantém o status das outras', async () => {
    const fontes = [
      { id: 'a', nome: 'A', regiao: 'estudos', area: 'php', url: 'a' },
      { id: 'b', nome: 'B', regiao: 'estudos', area: 'php', url: 'b' },
    ];
    const { news, collect, read } = setup(fontes, { a: [entry('Um', 'https://x/1')], b: [entry('Dois', 'https://x/2')] });
    await collect.run();
    const before = news.sourceStatus('b');
    read.length = 0;
    await collect.run([fontes[0]]);
    assert.deepEqual(read, ['a']);
    assert.deepEqual(news.sourceStatus('b'), before);
  });

  test('429 com hora de liberação fica no status; sucesso depois limpa', async () => {
    const clock = { t: NOW };
    const fonte = { id: 'r', nome: 'R', regiao: 'estudos', area: 'geral', url: 'r' };
    const feedsByUrl = { r: Object.assign(new Error('HTTP 429'), { retryAfterSec: 600 }) };
    const { news, collect } = setup([fonte], feedsByUrl, clock);
    await collect.run();
    assert.equal(news.sourceStatus('r').retryAt, new Date(NOW + 600000).toISOString());
    feedsByUrl.r = [entry('Um', 'https://x/1')];
    await collect.run();
    assert.equal(news.sourceStatus('r').retryAt, undefined);
    assert.equal(news.sourceStatus('r').ok, true);
  });

  test('o relógio coleta só as devidas; Atualizar força, menos Reddit recente', async () => {
    const fontes = [
      { id: 'blog', url: 'https://blog.example/feed' },
      { id: 'r', url: 'https://www.reddit.com/r/PHP/.rss' },
    ];
    const status = { blog: { lastFetchAt: new Date(NOW - 10 * MIN).toISOString() }, r: { lastFetchAt: new Date(NOW - 10 * MIN).toISOString() } };
    const runs = [];
    const scheduler = createStudyScheduler({
      collectSome: async (list, reason) => runs.push([reason, list.map((f) => f.id)]),
      fontes: () => fontes,
      statusOf: (id) => status[id],
      now,
      tickMs: 60000,
    });
    await scheduler.runNow();
    await scheduler.runNow(true);
    status.blog.lastFetchAt = new Date(NOW - 61 * MIN).toISOString();
    await scheduler.runNow();
    assert.deepEqual(runs, [
      ['manual', ['blog']],
      ['relógio', ['blog']],
    ]);
  });

  test('o relógio deixa o Reddit por último (a fila dele não segura as outras)', async () => {
    const fontes = [{ id: 'r', url: 'https://www.reddit.com/r/PHP/.rss' }, { id: 'blog', url: 'https://blog.example/feed' }];
    const runs = [];
    const scheduler = createStudyScheduler({ collectSome: async (list) => runs.push(list.map((f) => f.id)), fontes: () => fontes, statusOf: () => null, now });
    await scheduler.runNow();
    assert.deepEqual(runs, [['blog', 'r']]);
  });
});

describe('Radar: Atualizar durante uma coleta em andamento', () => {
  test('o Atualizar não é engolido: roda uma volta extra com a lista forçada e o fetching segue ligado', async () => {
    const rounds = [];
    let release;
    const gate = new Promise((r) => (release = r));
    const collect = { isRunning: () => false, run: async (sel) => (rounds.push(sel.map((f) => f.id)), rounds.length === 1 ? gate : [], []) };
    const repo = { all: () => [], meta: () => ({}), sourceStatus: () => null };
    const todas = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const studies = createStudies({ repo, collect, readSources: () => todas, retentionDays: 14, log: () => {} });
    const tick = studies.refresh('relógio', [todas[0]]);
    const forced1 = studies.refresh('manual', [todas[1]]);
    const forced2 = studies.refresh('manual', [todas[2], todas[1]]);
    release();
    await Promise.all([tick, forced1, forced2]);
    assert.deepEqual(rounds, [['a'], ['b', 'c']], 'uma volta extra só, com as forçadas juntas');
  });

  test('fetching fica ligado até a volta extra acabar', async () => {
    let release2;
    const gate2 = new Promise((r) => (release2 = r));
    let n = 0;
    const collect = { isRunning: () => false, run: async () => (++n === 2 ? gate2 : []) };
    const repo = { all: () => [], meta: () => ({}), sourceStatus: () => null };
    const studies = createStudies({ repo, collect, readSources: () => [{ id: 'a' }], retentionDays: 14, log: () => {} });
    const tick = studies.refresh('relógio', [{ id: 'a' }]);
    const forced = studies.refresh('manual', undefined);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(studies.meta().fetching, true, 'volta extra em andamento');
    release2();
    await Promise.all([tick, forced]);
    assert.equal(studies.meta().fetching, false);
  });
});

describe('perfil.json inválido', () => {
  test('readPerfil volta {} e avisa uma vez só; arruma o arquivo e volta a valer', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-')), 'perfil.json');
    const logs = [];
    const { readPerfil } = createConfigFiles({ perfilFile: file, log: (m) => logs.push(m) });
    assert.deepEqual(readPerfil(), {}, 'arquivo ausente');
    fs.writeFileSync(file, '{ quebrado');
    assert.deepEqual(readPerfil(), {});
    assert.deepEqual(readPerfil(), {});
    assert.equal(logs.length, 1, 'avisa uma vez');
    fs.writeFileSync(file, JSON.stringify({ temas: { php: 1 } }));
    assert.deepEqual(readPerfil(), { temas: { php: 1 } });
  });

  test('JSON válido que não é objeto (null, [], número, texto) também cai em {} e avisa uma vez cada', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-')), 'perfil.json');
    const logs = [];
    const { readPerfil } = createConfigFiles({ perfilFile: file, log: (m) => logs.push(m) });
    for (const raw of ['null', '[]', '42', '"texto"']) {
      fs.writeFileSync(file, raw);
      assert.deepEqual(readPerfil(), {}, raw);
      assert.deepEqual(readPerfil(), {}, raw);
    }
    assert.equal(logs.length, 1, 'mesmo motivo, um aviso só');
  });

  test('o feed segue ordenado por data e grupo com perfil malformado', async () => {
    const items = [
      { id: 'a', sourceId: 'x', source: 'X', title: 'um titulo qualquer aqui', summary: '', link: 'https://x/a', area: 'php', publishedAt: new Date(Date.now() - 3600000).toISOString() },
      { id: 'b', sourceId: 'y', source: 'Y', title: 'outro assunto totalmente diferente', summary: '', link: 'https://y/b', area: 'php', publishedAt: new Date().toISOString() },
    ];
    const repo = { all: () => items, meta: () => ({}), sourceStatus: () => null, get: () => null };
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-')), 'perfil.json');
    fs.writeFileSync(file, '{ quebrado');
    const readPerfil = createConfigFiles({ perfilFile: file, log: () => {} }).readPerfil;
    const studies = createStudies({ repo, collect: { isRunning: () => false }, retentionDays: 14, readPerfil, log: () => {} });
    const feed = studies.feed().items;
    assert.deepEqual(feed.map((i) => i.id), ['b', 'a']);
    assert.ok(feed.every((i) => i.score === 0 && i.grupoId));
  });
});

describe('Radar: ranked() em cache (I7)', () => {
  const WORDS = 'alpha beta gamma delta epsilon zeta theta iota kappa lambda sigma omega'.split(' ');
  const bulk = (n) =>
    Array.from({ length: n }, (_, i) => ({
      id: `i${i}`,
      sourceId: `s${i % 40}`,
      source: 'S',
      title: `${WORDS[i % 12]} ${WORDS[(i * 7) % 12]} ${WORDS[(i * 5) % 12]} release notes ${i}`,
      summary: '',
      link: `https://s${i % 40}.dev/${i}`,
      area: 'php',
      publishedAt: new Date(NOW - (i % 336) * 3600000).toISOString(),
    }));
  const revRepo = (items) => {
    const repo = memoryNews(items);
    let rev = 0;
    const { put, save } = repo;
    return { ...repo, revision: () => rev, put: (i) => (rev++, put(i)), save: () => (rev++, save()) };
  };

  test('3000 itens ordenam e agrupam em tempo razoável', () => {
    const studies = createStudies({ repo: revRepo(bulk(3000)), collect: { isRunning: () => false }, retentionDays: 14, now, log: () => {} });
    const started = performance.now();
    const list = studies.ranked();
    const ms = performance.now() - started;
    assert.equal(list.length, 3000);
    assert.ok(ms < 400, `ranked() levou ${ms.toFixed(0)} ms`);
  });

  test('a segunda chamada vem do cache; put e mudança no perfil invalidam', () => {
    const repo = revRepo(bulk(50));
    let perfil = { palavras: {} };
    let reads = 0;
    const readPerfil = () => (reads++, perfil);
    const studies = createStudies({ repo, collect: { isRunning: () => false }, retentionDays: 14, readPerfil, now, log: () => {} });
    const first = studies.ranked();
    assert.equal(studies.ranked()[0], first[0], 'deveria reaproveitar os mesmos objetos');
    repo.put({ ...bulk(1)[0], id: 'novo', title: 'kotlin coroutines deep dive guide', link: 'https://k.dev/x' });
    assert.ok(studies.ranked().some((i) => i.id === 'novo'));
    const before = studies.ranked().find((i) => i.id === 'novo').score;
    perfil = { palavras: { kotlin: 5 } };
    assert.ok(studies.ranked().find((i) => i.id === 'novo').score > before);
    assert.ok(reads > 0);
  });
});

/** Repositório de fila em memória, no formato do arquivo (fila.json). */
const memoryFila = (jobs = []) => ({ jobs, save() {}, flush() {} });
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};

describe('fila de lições', () => {
  function setup({ jobs, groups = {} } = {}) {
    const gates = new Map();
    const order = [];
    const generate = (id) => {
      order.push(id);
      gates.set(id, deferred());
      return gates.get(id).promise;
    };
    const repo = memoryFila(jobs);
    const queue = createLessonQueue({ repo, generate, now, groupOf: (id) => groups[id] || id, log: () => {} });
    return { queue, repo, gates, order };
  }

  test('uma geração por vez, em ordem de chegada, com a posição de cada uma', async () => {
    const { queue, gates, order } = setup();
    assert.deepEqual(queue.enqueue('a'), { status: 'running', posicao: 0 });
    assert.deepEqual(queue.enqueue('b'), { status: 'queued', posicao: 1 });
    assert.deepEqual(queue.enqueue('c'), { status: 'queued', posicao: 2 });
    await tick();
    assert.deepEqual(order, ['a'], 'só a primeira roda');
    gates.get('a').resolve({ id: 'a' });
    await tick();
    assert.deepEqual(order, ['a', 'b']);
    assert.deepEqual(queue.status('b'), { status: 'running', posicao: 0 });
    assert.deepEqual(queue.status('c'), { status: 'queued', posicao: 1 });
    assert.equal(queue.status('a'), null, 'pronta: sai da fila (a lição está no cache)');
  });

  test('clique duplo entra uma vez só', async () => {
    const { queue, order } = setup();
    queue.enqueue('a');
    queue.enqueue('b');
    assert.deepEqual(queue.enqueue('b'), { status: 'queued', posicao: 1 });
    assert.deepEqual(queue.enqueue('a'), { status: 'running', posicao: 0 });
    await tick();
    assert.equal(order.length, 1);
  });

  test('a mesma história vinda de duas fontes (mesmo grupoId) entra uma vez só', async () => {
    const { queue } = setup({ groups: { x1: 'g', x2: 'g' } });
    queue.enqueue('outra');
    queue.enqueue('x1');
    assert.deepEqual(queue.enqueue('x2'), { status: 'queued', posicao: 1 }, 'devolve o lugar do x1');
    assert.deepEqual(queue.status('x2'), { status: 'queued', posicao: 1 });
  });

  test('um job que ficou running no reinício volta para a fila e é refeito, na frente', async () => {
    const jobs = [
      { id: 'a', grupoId: 'a', status: 'running' },
      { id: 'b', grupoId: 'b', status: 'queued' },
    ];
    const { queue, order, gates } = setup({ jobs });
    assert.equal(queue.status('a').status, 'running', 'antes do start nada muda');
    queue.start();
    await tick();
    assert.deepEqual(order, ['a']);
    gates.get('a').resolve({ id: 'a' });
    await tick();
    assert.deepEqual(order, ['a', 'b']);
  });

  test('erro marca o job como failed, guarda a mensagem e não trava o próximo', async () => {
    const { queue, gates, order } = setup();
    queue.enqueue('a');
    queue.enqueue('b');
    await tick();
    gates.get('a').reject(new Error('IA fora do ar'));
    await tick();
    assert.deepEqual(queue.status('a'), { status: 'failed', posicao: null, error: 'IA fora do ar' });
    assert.deepEqual(order, ['a', 'b'], 'o próximo rodou');
    assert.equal(queue.status('b').status, 'running');
  });

  test('pedir de novo uma lição que falhou volta ao fim da fila', async () => {
    const { queue, gates } = setup();
    queue.enqueue('a');
    queue.enqueue('b');
    await tick();
    gates.get('a').reject(new Error('x'));
    await tick();
    assert.deepEqual(queue.enqueue('a'), { status: 'queued', posicao: 1 });
  });
});

describe('guardados (Usar no trampo)', () => {
  const item = { id: 'i1', title: 'Título', link: 'https://x/1', source: 'Blog', area: 'php', grupoId: 'i1' };
  function setup(found = { i1: item }) {
    const repo = { items: {}, save() {}, flush() {} };
    const finder = { current: found };
    const saved = createSavedItems({ repo, items: (id) => finder.current[id] || null, now });
    return { saved, finder };
  }

  test('guarda uma cópia completa com nota e projeto, lista e remove', () => {
    const { saved } = setup();
    const entry = saved.save('i1', { nota: '  usar no checkout  ', projeto: ' Loja ' });
    assert.equal(entry.nota, 'usar no checkout');
    assert.equal(entry.projeto, 'Loja');
    assert.equal(entry.item.title, 'Título');
    assert.equal(saved.list().length, 1);
    assert.equal(saved.remove('i1'), true);
    assert.deepEqual(saved.list(), []);
    assert.equal(saved.remove('i1'), false);
  });

  test('item desconhecido ou nota vazia não guarda', () => {
    const { saved } = setup();
    assert.equal(saved.save('nao-existe', { nota: 'x' }), null);
    assert.throws(() => saved.save('i1', { nota: '   ' }), /nota/i);
  });

  test('o guardado sobrevive à limpeza (o item some do feed) e a nota pode ser editada', () => {
    const { saved, finder } = setup();
    saved.save('i1', { nota: 'primeira' });
    finder.current = {}; // retenção apagou o item
    assert.equal(saved.list()[0].item.title, 'Título');
    assert.equal(saved.save('i1', { nota: 'segunda', projeto: 'P' }).nota, 'segunda');
    assert.equal(saved.list().length, 1);
  });
});
