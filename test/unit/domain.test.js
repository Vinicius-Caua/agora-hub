/** Regras puras do domínio, usando os arquivos de config/ que vão para produção. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { addTranslatedBlocks, createArticle, translatedCount } from '../../src/domain/article.js';
import { createContentFilter } from '../../src/domain/content-filter.js';
import { isEditionDue } from '../../src/domain/edition.js';
import { normalizeLink } from '../../src/domain/link.js';
import { createQuote } from '../../src/domain/quote.js';
import { createNewsItem, findDuplicateIds, mergeNewsItem, needsTranslation, pickImage } from '../../src/domain/news-item.js';
import { createTagger } from '../../src/domain/tagger.js';
import { stripHtml, truncate } from '../../src/domain/text.js';
import { scoreItem } from '../../src/domain/relevance.js';
import { groupStories } from '../../src/domain/story-groups.js';
import { dueSources, forcedSources } from '../../src/domain/source-pacing.js';
import { intervalOf, mergeStudySources, normalizeStudySource } from '../../src/domain/study-source.js';

const readConfig = (name) => JSON.parse(fs.readFileSync(new URL(`../../config/${name}`, import.meta.url)));
const tagger = createTagger(readConfig('tags.json'));
const filter = createContentFilter(readConfig('filtros.json'));
const fonte = { id: 'f', nome: 'Fonte', regiao: 'global', area: 'tecnologia' };
const NOW = Date.parse('2026-10-16T12:00:00Z');

describe('texto e links', () => {
  test('stripHtml decodifica entidades e tira tags', () => {
    assert.equal(stripHtml('<p>Olá &amp; <b>mundo</b>&#33;</p>'), 'Olá & mundo !');
    assert.equal(stripHtml('a<br/>b &#x41; &nbsp;c'), 'a b A c');
  });

  test('truncate corta em palavra e põe reticências', () => {
    assert.ok(truncate('palavra '.repeat(100), 50).endsWith('…'));
    assert.equal(truncate('curto', 50), 'curto');
  });

  test('normalizeLink tira rastreamento, âncora e desembrulha redirecionadores', () => {
    assert.equal(normalizeLink('https://a.com/x?utm_source=rss&id=2#top'), 'https://a.com/x?id=2');
    const real = 'https://www1.folha.uol.com.br/tec/2026/10/a-eleicao.shtml';
    assert.equal(normalizeLink(`https://redir.folha.com.br/redir/online/tec/rss091/*${real}`), real);
    assert.equal(normalizeLink(`https://redir.folha.com.br/redir/online/mercado/rss091/*${real}`), real);
    assert.equal(normalizeLink('não é url'), 'não é url');
  });
});

describe('tags', () => {
  test('siglas e nomes respeitam a caixa', () => {
    const a = tagger.classify({ title: 'A meta fiscal e o que muda aí', area: 'geral' });
    assert.ok(!a.tags.includes('ia') && !a.tags.includes('big-tech'));
    const b = tagger.classify({ title: 'Meta lança novo modelo de IA', area: 'tecnologia' });
    assert.ok(b.tags.includes('ia') && b.tags.includes('big-tech'));
  });

  test('combinação cria tag cruzada e leva a notícia para outra área', () => {
    const c = tagger.classify({ title: 'AI-guided drones change the war in Ukraine', area: 'geral' });
    assert.ok(c.tags.includes('tech-geopolitica'));
    assert.deepEqual(c.areas.sort(), ['geral', 'tecnologia']);
  });

  test('lista marca as combinadas', () => {
    assert.ok(tagger.list().some((t) => t.combinada && t.id === 'ia-politica'));
  });
});

describe('filtro de conteúdo', () => {
  const yes = (link, title) => assert.ok(filter.blockReason({ link, title }), title);
  const no = (link, title) => assert.equal(filter.blockReason({ link, title }), null, title);

  test('corta entretenimento, guias de compra e reality', () => {
    yes('https://www.cnnbrasil.com.br/pop/realities/a-fazenda-lexa-rebate/', '“A Fazenda”: Lexa rebate Jottapê');
    yes('https://tecnoblog.net/achados/galaxy-watch-8/', 'Galaxy Watch 8 despenca 64%');
    yes('https://canaltech.com.br/carros/chevrolet-faz-queima/', 'Chevrolet faz queima e vende SUV');
    yes('https://exemplo.com/x', 'Quem sai do BBB hoje?');
  });

  test('não pega notícia séria parecida', () => {
    no('https://g1.globo.com/economia/noticia/x.ghtml', 'Fazenda prevê déficit menor em 2027');
    no('https://www1.folha.uol.com.br/mercado/x.shtml', 'A Fazenda divulgou nova meta fiscal');
    no('https://canaltech.com.br/inteligencia-artificial/x/', 'Agente de IA apaga temporada de reality show');
    no('https://www.nytimes.com/2026/10/16/us/x.html', 'State-Sponsored Hackers Hit Water Utilities');
  });
});

describe('notícia', () => {
  const entry = {
    title: 'Chips <b>rally</b>',
    link: 'https://x.com/a?utm_source=rss',
    contentSnippet: 'Resumo',
    isoDate: '2026-10-16T10:00:00Z',
    enclosure: { url: 'https://x.com/i.jpg', type: 'image/jpeg' },
  };

  test('createNewsItem recusa link que não é http(s) (javascript:, data:, relativo)', () => {
    for (const link of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '/relativo', 'ftp://x.com/a']) {
      assert.equal(createNewsItem({ ...entry, link, guid: undefined }, fonte, { now: NOW, classify: tagger.classify }), null, link);
    }
  });

  test('createNewsItem normaliza título, link, idioma, data e classifica', () => {
    const item = createNewsItem(entry, fonte, { now: NOW, classify: tagger.classify });
    assert.equal(item.title, 'Chips rally');
    assert.equal(item.link, 'https://x.com/a');
    assert.equal(item.idioma, 'en');
    assert.equal(item.image, 'https://x.com/i.jpg');
    assert.equal(item.publishedAt, '2026-10-16T10:00:00.000Z');
    assert.match(item.id, /^[a-f0-9]{16}$/);
  });

  test('data no futuro vira "agora" e item sem título é descartado', () => {
    const futuro = createNewsItem({ ...entry, isoDate: '2030-01-01T00:00:00Z' }, fonte, { now: NOW, classify: tagger.classify });
    assert.equal(futuro.publishedAt, new Date(NOW).toISOString());
    assert.equal(createNewsItem({ ...entry, title: '' }, fonte, { now: NOW, classify: tagger.classify }), null);
  });

  test('pickImage ignora vídeo e aceita <img> do conteúdo', () => {
    assert.equal(pickImage({ mediaContent: [{ $: { url: 'https://x/v.mp4' } }], content: '<img src="https://x/p.png">' }), 'https://x/p.png');
    assert.equal(pickImage({}), null);
  });

  test('mergeNewsItem mantém primeira aparição e tradução, mas descarta tradução se o título mudou', () => {
    const old = { id: '1', title: 'A', firstSeenAt: 'ontem', titlePt: 'PT A', summaryPt: 'PT r' };
    assert.equal(mergeNewsItem(old, { id: '1', title: 'A', firstSeenAt: 'hoje' }).titlePt, 'PT A');
    const changed = mergeNewsItem(old, { id: '1', title: 'B', firstSeenAt: 'hoje' });
    assert.equal(changed.firstSeenAt, 'ontem');
    assert.equal('titlePt' in changed, false);
  });

  test('findDuplicateIds acha mesmo veículo + título, mantendo o mais antigo', () => {
    const items = [
      { id: 'b', source: 'S', title: 'Ação', firstSeenAt: '2' },
      { id: 'a', source: 'S', title: 'acao', firstSeenAt: '1' },
      { id: 'c', source: 'Outra', title: 'Ação', firstSeenAt: '3' },
    ];
    assert.deepEqual([...findDuplicateIds(items)], ['b']);
  });

  test('needsTranslation só para estrangeiras ainda sem tradução', () => {
    assert.equal(needsTranslation({ idioma: 'en' }, 'pt'), true);
    assert.equal(needsTranslation({ idioma: 'pt' }, 'pt'), false);
    assert.equal(needsTranslation({ idioma: 'en', titlePt: 'x' }, 'pt'), false);
  });
});

describe('matéria e edição', () => {
  const blocks = Array.from({ length: 3 }, (_, i) => ({ type: 'p', text: `bloco ${i}` }));
  const article = createArticle({ item: { id: '1', title: 'T', source: 'S' }, page: { url: 'u' }, blocks, now: NOW });

  test('createArticle conta palavras e marca curta como parcial', () => {
    assert.equal(article.words, 6);
    assert.equal(article.partial, true);
    assert.equal(article.siteName, 'S');
  });

  test('addTranslatedBlocks acumula parcial e fecha quando cobre tudo', () => {
    const half = addTranslatedBlocks(article, blocks.slice(0, 2), 'PT T');
    assert.equal(translatedCount(half), 2);
    assert.equal(half.blocksPt, undefined);
    const full = addTranslatedBlocks(half, blocks.slice(2), 'PT T');
    assert.equal(full.blocksPt.length, 3);
    assert.equal(full.blocksPtPartial, undefined);
    assert.equal(full.titlePt, 'PT T');
  });

  test('isEditionDue: depois do horário e só uma vez por dia', () => {
    const cfg = { editionTime: '06:00', editionDate: '2026-10-15' };
    assert.equal(isEditionDue({ date: '2026-10-16', time: '05:59' }, cfg), false);
    assert.equal(isEditionDue({ date: '2026-10-16', time: '06:00' }, cfg), true);
    assert.equal(isEditionDue({ date: '2026-10-16', time: '09:00' }, { ...cfg, editionDate: '2026-10-16' }), false);
  });
});

describe('cotação', () => {
  const def = { id: 'd', nome: 'Dólar', simbolo: 'BRL=X', casas: 3 };

  test('variação absoluta, percentual e direção', () => {
    const q = createQuote(def, { price: 5.0, previousClose: 5.1, currency: 'BRL', time: null });
    assert.ok(Math.abs(q.change + 0.1) < 1e-9);
    assert.ok(Math.abs(q.changePct + 1.9608) < 0.001);
    assert.equal(q.direction, -1);
    assert.equal(q.casas, 3);
  });

  test('variação que arredonda para 0,00% conta como estável; casas padrão 2', () => {
    const q = createQuote({ ...def, casas: undefined }, { price: 100.001, previousClose: 100, currency: 'USD' });
    assert.equal(q.direction, 0);
    assert.equal(q.casas, 2);
  });
});

describe('Radar: fontes e ritmo por fonte', () => {
  const MIN = 60000;
  const at = (min) => new Date(NOW - min * MIN).toISOString();
  const blog = { id: 'blog', url: 'https://blog.example/feed' };
  const lenta = { id: 'docs', url: 'https://docs.example/feed', intervalMin: 360 };
  const reddit = { id: 'r', url: 'https://www.reddit.com/r/PHP/top/.rss?t=week' };

  test('intervalo padrão 60 min, Reddit 120, e o da fonte vence', () => {
    assert.equal(intervalOf(blog), 60);
    assert.equal(intervalOf(reddit), 120);
    assert.equal(intervalOf(lenta), 360);
    assert.equal(intervalOf({ ...reddit, intervalMin: 30 }), 30);
  });

  test('dueSources: nunca coletada é devida; respeita o intervalo de cada fonte', () => {
    const ids = (status) => dueSources([blog, lenta, reddit], status, NOW).map((f) => f.id);
    assert.deepEqual(ids({}), ['blog', 'docs', 'r']);
    assert.deepEqual(ids({ blog: { lastFetchAt: at(59) }, docs: { lastFetchAt: at(359) }, r: { lastFetchAt: at(119) } }), []);
    assert.deepEqual(ids({ blog: { lastFetchAt: at(61) }, docs: { lastFetchAt: at(61) }, r: { lastFetchAt: at(61) } }), ['blog']);
    assert.deepEqual(ids({ blog: { lastFetchAt: at(60) }, docs: { lastFetchAt: at(360) }, r: { lastFetchAt: at(120) } }), ['blog', 'docs', 'r']);
  });

  test('dueSources: um 429 com hora de liberação só volta depois dela', () => {
    const limitado = (retryMin) => ({ r: { ok: false, error: 'HTTP 429', lastFetchAt: at(500), retryAt: new Date(NOW + retryMin * MIN).toISOString() } });
    assert.deepEqual(dueSources([reddit], limitado(5), NOW), [], 'antes da liberação, mesmo com o intervalo vencido');
    assert.deepEqual(dueSources([reddit], limitado(0), NOW), [reddit]);
    assert.deepEqual(dueSources([reddit], { r: { lastFetchAt: at(1), retryAt: at(0.5) } }, NOW), [reddit], 'liberação passada vale antes do intervalo');
  });

  test('forcedSources (Atualizar): todas, menos Reddit buscado há menos de 30 min ou ainda limitado', () => {
    const ids = (status) => forcedSources([blog, lenta, reddit], status, NOW).map((f) => f.id);
    assert.deepEqual(ids({ blog: { lastFetchAt: at(1) }, docs: { lastFetchAt: at(1) }, r: { lastFetchAt: at(29) } }), ['blog', 'docs']);
    assert.deepEqual(ids({ r: { lastFetchAt: at(31) } }), ['blog', 'docs', 'r']);
    assert.deepEqual(ids({ r: { lastFetchAt: at(90), retryAt: new Date(NOW + MIN).toISOString() } }), ['blog', 'docs']);
  });

  test('normalizeStudySource: tema vira area (o resto do código usa area), tipo padrão rss', () => {
    const f = normalizeStudySource({ id: 'x', nome: 'X', familia: 'comunidade', tema: 'seguranca', url: 'u' });
    assert.equal(f.area, 'seguranca');
    assert.equal(f.tema, 'seguranca');
    assert.equal(f.regiao, 'estudos');
    assert.equal(f.tipo, 'rss');
    assert.equal(normalizeStudySource({ id: 'velha', area: 'php', url: 'u' }).tema, 'php', 'schema antigo (area) continua valendo');
    assert.equal(normalizeStudySource({ id: 'sem', url: 'u' }).area, 'geral');
  });

  test('mergeStudySources: junta config e extras, sem repetir id, sem as desligadas', () => {
    const merged = mergeStudySources([{ id: 'a', tema: 'php', url: '1' }, { id: 'b', tema: 'ia', url: '2', ativo: false }], [{ id: 'a', tema: 'web', url: '3' }, { id: 'c', tema: 'web', url: '4' }]);
    assert.deepEqual(merged.map((f) => [f.id, f.url]), [['a', '1'], ['c', '4']]);
  });

  test('o catálogo real tem 80+ fontes, ids únicos, tema e família válidos', () => {
    const { fontes } = readConfig('estudos-fontes.json');
    const TEMAS = ['php', 'arquitetura', 'ia', 'azure', 'seguranca', 'web', 'dados', 'devops', 'carreira', 'geral'];
    const FAMILIAS = ['docs-oficiais', 'engenharia', 'comunidade', 'ia', 'azure', 'gov-seguranca', 'padroes-pesquisa', 'video', 'pt-br', 'ferramentas'];
    assert.ok(fontes.length >= 80, `${fontes.length} fontes`);
    assert.equal(new Set(fontes.map((f) => f.id)).size, fontes.length, 'ids únicos');
    for (const f of fontes) {
      assert.ok(TEMAS.includes(f.tema), `${f.id}: tema ${f.tema}`);
      assert.ok(FAMILIAS.includes(f.familia), `${f.id}: família ${f.familia}`);
      assert.ok(['rss', 'stackexchange', 'cisa-kev'].includes(f.tipo ?? 'rss'), `${f.id}: tipo ${f.tipo}`);
      assert.ok(['pt', 'en'].includes(f.idioma), `${f.id}: idioma ${f.idioma}`);
    }
    for (const familia of FAMILIAS) assert.ok(fontes.some((f) => f.familia === familia), `família ${familia} sem fonte`);
  });
});

describe('Radar: relevância (scoreItem)', () => {
  const now = Date.parse('2026-10-22T12:00:00Z');
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const perfil = { temas: { php: 3, geral: 0.5 }, palavras: { Laravel: 2, PHP: 2, arquitetura: 1.5 } };
  const opts = { now, groupSize: 1, sourceWeight: 0 };

  test('item recente de PHP/Laravel vence um genérico antigo', () => {
    const quente = { title: 'Laravel 11 traz novidades para PHP', summary: '', area: 'php', publishedAt: daysAgo(0.5) };
    const velho = { title: 'Dicas de produtividade', summary: '', area: 'geral', publishedAt: daysAgo(6) };
    assert.ok(scoreItem(quente, perfil, opts) > scoreItem(velho, perfil, opts));
  });

  test('meia-vida: aos 3 dias a pontuação é exatamente a metade', () => {
    const base = { title: 'Laravel', summary: '', area: 'php' };
    const novo = scoreItem({ ...base, publishedAt: daysAgo(0) }, perfil, opts);
    const tres = scoreItem({ ...base, publishedAt: daysAgo(3) }, perfil, opts);
    assert.equal(tres, novo / 2);
  });

  test('palavras ignoram acento e caixa; siglas em maiúsculas casam só em maiúsculas', () => {
    const at = (title) => scoreItem({ title, summary: '', area: 'x', publishedAt: daysAgo(0) }, perfil, opts);
    assert.equal(at('Arquitetura limpa'), 1.5);
    assert.equal(at('ARQUITETURA'), 1.5);
    assert.equal(at('Novo PHP 8'), 2);
    assert.equal(at('php é lento?'), 0);
    assert.equal(at('Aprenda Laravel'), 2);
    assert.equal(at('PHPUnit'), 0, 'palavra inteira');
  });

  test('grupo de várias fontes e peso da fonte somam', () => {
    const it = { title: 'x', summary: '', area: 'x', publishedAt: daysAgo(0) };
    assert.equal(scoreItem(it, perfil, { ...opts, groupSize: 4 }), 2);
    assert.equal(scoreItem(it, perfil, { ...opts, sourceWeight: 1.5 }), 1.5);
  });

  test('o perfil real casa títulos em minúsculas e não conta duas vezes', () => {
    const real = readConfig('perfil.json');
    const at = (title) => scoreItem({ title, summary: '', area: 'x', publishedAt: daysAgo(0) }, real, opts);
    assert.equal(at('laravel 11 tips'), real.palavras.laravel);
    assert.equal(at('Azure Functions na prática'), real.palavras.azure);
    assert.equal(at('php 8.4 chega'), real.palavras.php);
    assert.equal(at('Clean Architecture na prática'), real.palavras.architecture, 'uma ideia, uma contagem');
    assert.equal(at('Novos LLMs e CVEs'), real.palavras.llms + real.palavras.cves);
    assert.equal(at('uma ia qualquer'), 0, 'IA em maiúsculas é a única grafia');
  });

  test('sem perfil, não quebra', () => {
    assert.equal(scoreItem({ title: 'a', summary: '', area: 'php', publishedAt: daysAgo(0) }, {}, opts), 0);
  });
});

describe('Radar: mesma história (groupStories)', () => {
  const now = Date.parse('2026-10-22T12:00:00Z');
  const at = (h) => new Date(now - h * 3600000).toISOString();
  const mk = (id, sourceId, title, h, extra = {}) => ({ id, sourceId, source: sourceId, title, link: `https://${sourceId}.dev/${id}`, publishedAt: at(h), ...extra });

  test('títulos quase iguais de fontes diferentes viram um grupo; o líder é a fonte de maior peso', () => {
    const items = [
      mk('1', 'a', 'Laravel 12 released with new starter kits', 5),
      mk('2', 'b', 'Laravel 12 is released with new starter kits!', 3),
      mk('3', 'c', 'Completely unrelated Postgres tuning guide', 1),
    ];
    const peso = { a: 0, b: 2 };
    const groups = groupStories(items, { now, weightOf: (i) => peso[i.sourceId] || 0 });
    assert.equal(groups.length, 2);
    const g = groups.find((x) => x.others.length);
    assert.equal(g.lead.id, '2');
    assert.deepEqual(g.others.map((i) => i.id), ['1']);
  });

  test('empate de peso: o mais antigo lidera', () => {
    const items = [mk('2', 'b', 'Same story about event sourcing patterns', 3), mk('1', 'a', 'Same story about event sourcing patterns', 5)];
    assert.equal(groupStories(items, { now })[0].lead.id, '1');
  });

  test('o mesmo título na mesma fonte não junta', () => {
    const items = [mk('1', 'a', 'Same story about event sourcing patterns', 5), mk('2', 'a', 'Same story about event sourcing patterns', 3)];
    assert.equal(groupStories(items, { now }).length, 2);
  });

  test('itens com 4 dias de diferença não juntam', () => {
    const items = [mk('1', 'a', 'Same story about event sourcing patterns', 100), mk('2', 'b', 'Same story about event sourcing patterns', 4)];
    assert.equal(groupStories(items, { now }).length, 2);
  });

  test('mesmo link normalizado junta, mesmo com títulos diferentes', () => {
    const items = [mk('1', 'a', 'Titulo um', 5, { link: 'https://x.dev/post?utm_source=rss' }), mk('2', 'b', 'Outro texto bem diferente', 3, { link: 'https://x.dev/post' })];
    assert.equal(groupStories(items, { now }).length, 1);
  });
});
