/** Biblioteca: consulta FTS segura, índice SQLite e instalação de documentação (DevDocs falso). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toFtsQuery } from '../../src/domain/fts-query.js';
import { createSearchIndex } from '../../src/infrastructure/library/search-index.js';
import { createLibrary } from '../../src/application/library.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'biblioteca-'));

const PAGES = [
  { path: 'intro', titulo: 'Introdução', texto: 'Bem-vindo ao Laravel framework' },
  { path: 'routing', titulo: 'Routing', texto: 'Define routes with middleware and controllers' },
];

describe('toFtsQuery', () => {
  test('cita cada palavra e junta com AND', () => {
    assert.equal(toFtsQuery('array map'), '"array" AND "map"');
  });
  test('símbolos do FTS viram palavras inofensivas ou somem', () => {
    assert.equal(toFtsQuery('foo*'), '"foo"');
    assert.equal(toFtsQuery('a-b'), '"a" AND "b"');
    assert.equal(toFtsQuery('NEAR(a b)'), '"NEAR" AND "a" AND "b"');
    assert.equal(toFtsQuery('col:x'), '"col" AND "x"');
    assert.equal(toFtsQuery('say "hi"'), '"say" AND "hi"');
  });
  test('vazio ou só símbolos devolve null', () => {
    for (const q of ['', '   ', '"*-:', undefined, null]) assert.equal(toFtsQuery(q), null);
  });
});

describe('índice de busca', () => {
  test('acha a página com trecho marcado e remove os resultados do docset', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexDocset('laravel~5.6', PAGES);
    const hits = index.search('middleware');
    assert.equal(hits.length, 1);
    assert.deepEqual([hits[0].kind, hits[0].ref, hits[0].docset, hits[0].titulo], ['docs', 'routing', 'laravel~5.6', 'Routing']);
    assert.match(hits[0].trecho, /<mark>middleware<\/mark>/);
    index.removeDocset('laravel~5.6');
    assert.deepEqual(index.search('middleware'), []);
  });
  test('trecho escapa HTML do texto e mantém só o <mark>', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexItems('radar', [{ ref: 'a', titulo: 'x', texto: 'use <img src=x onerror=1> payload' }]);
    const [hit] = index.search('payload');
    assert.ok(!hit.trecho.includes('<img'));
    assert.match(hit.trecho, /&lt;img/);
  });
  test('indexItems faz upsert por ref e filtra por tipo', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexItems('noticias', [{ ref: 'n1', titulo: 'Velho', texto: 'alfa' }]);
    index.indexItems('noticias', [{ ref: 'n1', titulo: 'Novo', texto: 'beta' }]);
    index.indexItems('licoes', [{ ref: 'l1', titulo: 'Lição', texto: 'beta' }]);
    assert.deepEqual(index.search('alfa'), []);
    assert.equal(index.search('beta').length, 2);
    assert.deepEqual(index.search('beta', { kinds: ['licoes'] }).map((h) => h.ref), ['l1']);
  });
  test('sintaxe FTS ou entrada vazia nunca lançam erro', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexDocset('x', PAGES);
    for (const q of ['"', '*', 'NEAR(', 'a AND', 'col:x', '-', '', '(((']) assert.doesNotThrow(() => index.search(q));
    assert.deepEqual(index.search(''), []);
  });
});

function fakeDevdocs({ failOn = null } = {}) {
  const calls = [];
  return {
    calls,
    failOn,
    async catalog() {
      return [
        { name: 'Laravel', slug: 'laravel~5.6', version: '5.6' },
        { name: 'Laravel', slug: 'laravel', version: '12' },
        { name: 'PHP', slug: 'php', version: '' },
      ];
    },
    async file(slug, name) {
      calls.push(`${slug}/${name}`);
      if (this.failOn === name) throw new Error('rede caiu');
      if (name === 'index.json') {
        return JSON.stringify({ entries: [{ name: 'Routing', path: 'routing', type: 'x' }, { name: 'Basic', path: 'routing#basic', type: 'x' }] });
      }
      return JSON.stringify({ routing: '<p>middleware here</p>', intro: '<p>hello</p>' });
    },
  };
}

describe('instalação de documentação', () => {
  test('instala, indexa e fica ready; remove limpa tudo', async () => {
    const dir = tmp();
    const index = createSearchIndex(path.join(dir, 'i.db'));
    const lib = createLibrary({ devdocs: fakeDevdocs(), index, dir: path.join(dir, 'docs') });
    await lib.install('laravel~5.6');
    assert.deepEqual(lib.installed().map((d) => [d.slug, d.status]), [['laravel~5.6', 'ready']]);
    assert.equal(lib.search('middleware').length, 1);
    assert.equal(lib.page('laravel~5.6', 'routing#basic'), '<p>middleware here</p>');
    assert.equal(lib.page('laravel~5.6', '../x'), null);
    lib.remove('laravel~5.6');
    assert.deepEqual(lib.installed(), []);
    assert.deepEqual(lib.search('middleware'), []);
  });

  test('instalação interrompida não deixa docset pronto nem sobras, e o retry funciona', async () => {
    const dir = tmp();
    const docs = path.join(dir, 'docs');
    const index = createSearchIndex(path.join(dir, 'i.db'));
    const devdocs = fakeDevdocs({ failOn: 'db.json' });
    const lib = createLibrary({ devdocs, index, dir: docs });
    await assert.rejects(lib.install('php'), /rede caiu/);
    assert.equal(lib.installed().find((d) => d.slug === 'php').status, 'error');
    assert.deepEqual(fs.readdirSync(docs), []);
    assert.deepEqual(lib.search('middleware'), []);
    devdocs.failOn = null;
    await lib.install('php');
    assert.equal(lib.installed().find((d) => d.slug === 'php').status, 'ready');
    assert.deepEqual(fs.readdirSync(docs), ['php']);
  });

  test('sobras de um processo morto (.tmp e índice sem pasta) são limpas ao criar', async () => {
    const dir = tmp();
    const docs = path.join(dir, 'docs');
    fs.mkdirSync(path.join(docs, 'php.tmp'), { recursive: true });
    const index = createSearchIndex(path.join(dir, 'i.db'));
    index.indexDocset('fantasma', PAGES);
    createLibrary({ devdocs: fakeDevdocs(), index, dir: docs });
    assert.deepEqual(fs.readdirSync(docs), []);
    assert.deepEqual(index.search('middleware'), []);
  });

  test('ensurePreselected baixa só o que falta, um por vez, escolhendo a versão mais nova', async () => {
    const dir = tmp();
    const devdocs = fakeDevdocs();
    const lib = createLibrary({ devdocs, index: createSearchIndex(path.join(dir, 'i.db')), dir: path.join(dir, 'docs') });
    await lib.install('php');
    devdocs.calls.length = 0;
    await lib.ensurePreselected(['php', 'laravel~5.6', 'laravel', 'mysql']);
    assert.deepEqual(lib.installed().map((d) => d.slug).sort(), ['laravel', 'laravel~5.6', 'php']);
    assert.ok(devdocs.calls.every((c) => !c.startsWith('php/')));
  });

  test('busca vazia ou com sintaxe FTS devolve lista vazia', async () => {
    const dir = tmp();
    const lib = createLibrary({ devdocs: fakeDevdocs(), index: createSearchIndex(path.join(dir, 'i.db')), dir: path.join(dir, 'docs') });
    assert.deepEqual(lib.search('"*'), []);
    assert.deepEqual(lib.search(''), []);
  });
});

describe('indexação de conteúdo', () => {
  test('nunca lança, mesmo se o índice falhar', async () => {
    const { createIndexContent } = await import('../../src/application/index-content.js');
    const logs = [];
    const idx = createIndexContent({ index: { indexItems() { throw new Error('disco cheio'); } }, log: (m) => logs.push(m) });
    assert.doesNotThrow(() => idx.licao({ id: 'c', licao: { titulo: 'x' } }));
    await idx.noticias([{ id: 'a', title: 't' }]);
    await idx.radar([{ id: 'b', title: 't' }]);
    assert.equal(logs.length, 3);
  });
});

describe('indexação em lotes', () => {
  const bigDevdocs = (n) => ({
    async catalog() { return [{ slug: 'grande' }, { slug: 'g' }]; },
    async file(_slug, name) {
      if (name === 'index.json') return JSON.stringify({ entries: [] });
      return JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, `<p>pagina ${i} <b>texto</b> ${'palavra '.repeat(40)}</p>`])));
    },
  });

  test('o laço de eventos roda enquanto um docset grande é indexado', async () => {
    const dir = tmp();
    const lib = createLibrary({ devdocs: bigDevdocs(4000), index: createSearchIndex(path.join(dir, 'i.db')), dir: path.join(dir, 'docs') });
    let ticks = 0;
    let done = false;
    (function loop() {
      if (done) return;
      ticks++;
      setImmediate(loop);
    })();
    await lib.install('grande');
    done = true;
    assert.ok(ticks >= 10, `só ${ticks} voltas do laço durante a indexação`);
    assert.equal(lib.search('pagina').length > 0, true);
  });

  test('falha no meio dos lotes não deixa linhas, pasta nem docset pronto, e o retry funciona', async () => {
    const dir = tmp();
    const docs = path.join(dir, 'docs');
    const real = createSearchIndex(path.join(dir, 'i.db'));
    let calls = 0;
    const index = { ...real, indexPages(d, pages) { if (++calls === 3) throw new Error('disco cheio'); return real.indexPages(d, pages); } };
    const lib = createLibrary({ devdocs: bigDevdocs(1000), index, dir: docs });
    await assert.rejects(lib.install('grande'), /disco cheio/);
    assert.deepEqual(fs.readdirSync(docs), []);
    assert.deepEqual(real.docsets(), []);
    assert.deepEqual(lib.search('pagina'), []);
    await lib.install('grande');
    assert.deepEqual(real.docsets(), ['grande']);
    assert.equal(lib.installed()[0].status, 'ready');
  });

  test('reinstalar troca as linhas antigas sem duplicar', async () => {
    const dir = tmp();
    const index = createSearchIndex(path.join(dir, 'i.db'));
    const lib = createLibrary({ devdocs: bigDevdocs(300), index, dir: path.join(dir, 'docs') });
    await lib.install('g');
    await lib.install('g');
    assert.equal(index.search('pagina', { limit: 100 }).filter((h) => h.ref === 'p1').length, 1);
  });
});

describe('índice sem varredura (C1) e podado (I1)', () => {
  const bigPages = (n) => Array.from({ length: n }, (_, i) => ({ path: `p${i}`, titulo: `Página ${i}`, texto: `pagina ${i} ${'palavra comprida de documentacao '.repeat(60)}` }));
  const items = (n, prefix = 'n') => Array.from({ length: n }, (_, i) => ({ ref: `${prefix}${i}`, titulo: `Notícia ${i}`, texto: `texto da noticia ${i}` }));

  test('upsert de item não cresce com o tamanho da documentação', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexDocset('grande', bigPages(5000));
    const started = performance.now();
    for (const it of items(200)) index.indexItems('noticias', [it]);
    const ms = performance.now() - started;
    assert.ok(ms < 250, `200 upserts levaram ${ms.toFixed(0)} ms`);
    assert.equal(index.search('noticia', { kinds: ['noticias'], limit: 500 }).length, 200);
  });

  test('docsets(), promote e remoção funcionam pela tabela lateral', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexPages('a.tmp', PAGES);
    index.commitDocset('a', 'a.tmp');
    index.indexDocset('b', PAGES);
    assert.deepEqual(index.docsets().sort(), ['a', 'b']);
    assert.deepEqual([...new Set(index.search('middleware').map((h) => h.docset))].sort(), ['a', 'b']);
    index.removeDocset('a');
    assert.deepEqual(index.docsets(), ['b']);
    assert.deepEqual(index.search('middleware').map((h) => h.docset), ['b']);
  });

  test('removeItems tira os itens podados e refs() lista o que está indexado', () => {
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexItems('noticias', items(3));
    index.indexItems('radar', items(2, 'r'));
    index.removeItems('noticias', ['n0', 'n2']);
    assert.deepEqual(index.refs('noticias'), ['n1']);
    assert.deepEqual(index.refs('radar').sort(), ['r0', 'r1']);
    assert.deepEqual(index.search('noticia', { kinds: ['noticias'] }).map((h) => h.ref), ['n1']);
  });

  test('banco antigo (sem tabela lateral) é migrado ao abrir', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const file = path.join(tmp(), 'i.db');
    const db = new DatabaseSync(file);
    db.exec(`create virtual table busca using fts5(kind unindexed, ref unindexed, docset unindexed, titulo, texto, tokenize = 'unicode61 remove_diacritics 2')`);
    db.prepare('insert into busca (kind, ref, docset, titulo, texto) values (?, ?, ?, ?, ?)').run('noticias', 'n1', '', 'Velho', 'alfa');
    db.prepare('insert into busca (kind, ref, docset, titulo, texto) values (?, ?, ?, ?, ?)').run('docs', 'intro', 'php', 'Intro', 'alfa');
    db.close();
    const index = createSearchIndex(file);
    assert.deepEqual(index.docsets(), ['php']);
    index.indexItems('noticias', [{ ref: 'n1', titulo: 'Novo', texto: 'beta' }]);
    assert.deepEqual(index.search('alfa').map((h) => h.ref), ['intro']);
  });

  test('sync no início indexa só o que falta, tira o que saiu do repo e não trava o laço > 100 ms', async () => {
    const { createIndexContent } = await import('../../src/application/index-content.js');
    const index = createSearchIndex(path.join(tmp(), 'i.db'));
    index.indexItems('radar', [{ ref: 'velho', titulo: 'x', texto: 'y' }]);
    const spy = { ...index, calls: 0, indexItems(kind, list) { spy.calls += list.length; return index.indexItems(kind, list); } };
    const idx = createIndexContent({ index: spy });
    const repo = Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, title: `Item ${i}`, summary: `resumo ${i}` }));
    let worst = 0;
    let last = performance.now();
    let done = false;
    (function loop() {
      const t = performance.now();
      worst = Math.max(worst, t - last);
      last = t;
      if (!done) setImmediate(loop);
    })();
    try {
      await idx.sync('radar', repo);
    } finally {
      done = true;
    }
    assert.ok(worst < 100, `laço travou ${worst.toFixed(0)} ms`);
    assert.equal(spy.calls, 2000);
    assert.ok(!index.refs('radar').includes('velho'));
    spy.calls = 0;
    await idx.sync('radar', repo);
    assert.equal(spy.calls, 0, 'reindexou o que já estava no índice');
  });

  test('indexação vinda da coleta nunca roda no mesmo tique', async () => {
    const { createIndexContent } = await import('../../src/application/index-content.js');
    let calls = 0;
    const idx = createIndexContent({ index: { indexItems() { calls++; } } });
    const pending = idx.noticias([{ id: 'a', title: 't' }]);
    assert.equal(calls, 0);
    await pending;
    assert.equal(calls, 1);
  });
});

describe('Biblioteca: caminho fora da pasta (I5)', () => {
  const setup = async () => {
    const dir = tmp();
    const docs = path.join(dir, 'docs');
    const lib = createLibrary({ devdocs: fakeDevdocs(), index: createSearchIndex(path.join(dir, 'i.db')), dir: docs, log: () => {} });
    await lib.install('php');
    fs.writeFileSync(path.join(dir, 'vizinho.txt'), 'não apagar');
    return { dir, docs, lib };
  };

  test("remove('..'), remove('.') e caminhos com barra não apagam nada", async () => {
    const { dir, docs, lib } = await setup();
    for (const slug of ['..', '.', '../docs', 'php/..', '..\\x', '', '.tmp', 'php.tmp', '%2E%2E']) assert.equal(lib.remove(slug), false, slug);
    assert.ok(fs.existsSync(path.join(dir, 'vizinho.txt')));
    assert.deepEqual(fs.readdirSync(docs), ['php']);
    assert.equal(lib.remove('nao-instalado'), false);
    assert.equal(lib.remove('php'), true);
  });

  test('install só aceita slug do catálogo e nunca . ou ..', async () => {
    const { dir, lib } = await setup();
    for (const slug of ['..', '.', '../x', 'fora-do-catalogo']) await assert.rejects(lib.install(slug), /Docset/, slug);
    assert.ok(fs.existsSync(path.join(dir, 'vizinho.txt')));
    assert.equal(await lib.canInstall('laravel~5.6'), true);
    assert.equal(await lib.canInstall('..'), false);
    assert.equal(await lib.canInstall('nao-existe'), false);
  });

  test('page com slug fora da pasta devolve null', async () => {
    const { lib } = await setup();
    for (const slug of ['..', '.', '../docs/php']) assert.equal(lib.page(slug, 'routing'), null, slug);
    assert.equal(lib.page('php', 'routing'), '<p>middleware here</p>');
  });
});
