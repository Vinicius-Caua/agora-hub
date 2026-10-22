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
    assert.doesNotThrow(() => {
      idx.noticias([{ id: 'a', title: 't' }]);
      idx.radar([{ id: 'b', title: 't' }]);
      idx.licao({ id: 'c', licao: { titulo: 'x' } });
    });
    assert.equal(logs.length, 3);
  });
});

describe('indexação em lotes', () => {
  const bigDevdocs = (n) => ({
    async catalog() { return []; },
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
