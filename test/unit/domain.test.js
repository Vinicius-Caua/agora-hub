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
