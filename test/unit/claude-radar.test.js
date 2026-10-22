/** Claude no Radar: curador, descoberta de fontes e trechos da documentação na lição. Sem rede, sem Claude. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeNewsItem } from '../../src/domain/news-item.js';
import { blendScore } from '../../src/domain/relevance.js';
import { createDocExcerpts } from '../../src/application/doc-excerpts.js';
import { createSourceDiscovery } from '../../src/application/source-discovery.js';
import { createStudyCurator } from '../../src/application/study-curator.js';
import { createStudyLesson } from '../../src/application/study-lesson.js';

const quiet = () => {};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'claude-radar-'));

function memoryRepo(items) {
  const map = new Map(items.map((i) => [i.id, { ...i }]));
  return { get: (id) => map.get(id) || null, saves: 0, save() { this.saves++; } };
}
const entry = (id, score, extra = {}) => ({ id, title: `Título ${id}`, summary: `Resumo ${id}`, source: 'Blog', area: 'php', score, ...extra });

describe('blendScore', () => {
  test('score * (0.5 + nota/10); sem nota, o score não muda', () => {
    assert.equal(blendScore(10, 10), 15);
    assert.equal(blendScore(10, 0), 5);
    assert.equal(blendScore(10, 5), 10);
    assert.equal(blendScore(10, undefined), 10);
    assert.equal(blendScore(10, 'x'), 10);
  });
  test('a coleta não apaga resumo3 e notaIa, mas título novo os descarta', () => {
    const old = { id: 'a', title: 'T', firstSeenAt: 'x', resumo3: 'r', notaIa: 7 };
    assert.equal(mergeNewsItem(old, { id: 'a', title: 'T' }).resumo3, 'r');
    assert.equal(mergeNewsItem(old, { id: 'a', title: 'T' }).notaIa, 7);
    assert.equal(mergeNewsItem(old, { id: 'a', title: 'Outro' }).resumo3, undefined);
  });
});

describe('createStudyCurator', () => {
  const setup = (curate, items) => {
    const repo = memoryRepo(items);
    const calls = [];
    const curator = createStudyCurator({ items: () => items, repo, ia: { enabled: true, curate: async (b) => (calls.push(b), curate(b)) }, log: quiet });
    return { repo, calls, curator };
  };

  test('grava resumo3 e notaIa nos itens do topo, em lotes de 20, só os sem resumo', async () => {
    const items = Array.from({ length: 45 }, (_, i) => entry(`i${i}`, 100 - i));
    items[0].resumo3 = 'já tem';
    const { repo, calls, curator } = setup((itens) => ({ itens: itens.map((i) => ({ id: i.id, resumo3: `R ${i.id}`, nota0a10: 9 })) }), items);
    const done = await curator.run();
    assert.equal(done, 40);
    assert.deepEqual(calls.map((c) => c.length), [20, 20]);
    assert.deepEqual(Object.keys(calls[0][0]).sort(), ['fonte', 'id', 'resumo', 'tema', 'titulo']);
    assert.equal(calls[0][0].id, 'i1', 'ordem por score, pulando quem já tem resumo');
    assert.equal(repo.get('i1').resumo3, 'R i1');
    assert.equal(repo.get('i1').notaIa, 9);
    assert.equal(repo.get('i41').resumo3, undefined, 'fora do top 40');
    assert.ok(repo.saves >= 1);
  });

  test('saída malformada é ignorada: o item continua sem resumo', async () => {
    const lixos = [null, 'texto', {}, { itens: 'x' }, { itens: [{ id: 'a' }, { id: 'a', resumo3: '', nota0a10: 5 }, { id: 'a', resumo3: 'ok', nota0a10: 'alta' }, { id: 'fantasma', resumo3: 'r', nota0a10: 5 }, null] }];
    for (const lixo of lixos) {
      const { repo, curator } = setup(() => lixo, [entry('a', 1)]);
      assert.equal(await curator.run(), 0);
      assert.equal(repo.get('a').resumo3, undefined);
      assert.equal(repo.get('a').notaIa, undefined);
    }
  });

  test('nota fora de 0 a 10 é limitada; texto é aparado', async () => {
    const { repo, curator } = setup(() => ({ itens: [{ id: 'a', resumo3: '  linha  ', nota0a10: 14 }] }), [entry('a', 1)]);
    await curator.run();
    assert.equal(repo.get('a').notaIa, 10);
    assert.equal(repo.get('a').resumo3, 'linha');
  });

  test('erro ou tempo esgotado do Claude não derruba nada: registra e devolve 0', async () => {
    const logs = [];
    const repo = memoryRepo([entry('a', 1)]);
    const curator = createStudyCurator({ items: () => [entry('a', 1)], repo, ia: { enabled: true, curate: async () => { throw new Error('tempo esgotado'); } }, log: (m) => logs.push(m) });
    assert.equal(await curator.run(), 0);
    assert.ok(logs.some((m) => /tempo esgotado/.test(m)));
    assert.equal(repo.get('a').resumo3, undefined);
  });

  describe('poupar a cota', () => {
    const HOUR = 3600000;
    const mk = (curate, opts = {}) => {
      const items = [entry('a', 2), entry('b', 1)];
      const repo = memoryRepo(items);
      const clock = { t: Date.parse('2026-10-22T10:00:00Z') };
      const calls = [];
      // items() reflete o que o repo guardou, como o feed real (que espalha o item guardado)
      const curator = createStudyCurator({ items: () => items.map((i) => ({ ...i, ...repo.get(i.id) })), repo, ia: { enabled: true, curate: async (b) => (calls.push(b.map((x) => x.id)), curate(b)) }, now: () => clock.t, log: quiet, ...opts });
      return { repo, clock, calls, curator };
    };
    const so = (ids) => ({ itens: ids.map((id) => ({ id, resumo3: 'r', nota0a10: 5 })) });

    test('id omitido não é tentado de novo em 24 h, e no máximo 2 tentativas', async () => {
      const { clock, calls, curator } = mk((b) => so(b.filter((x) => x.id === 'a').map((x) => x.id)));
      await curator.run();
      assert.deepEqual(calls, [['a', 'b']]);
      await curator.run();
      clock.t += 23 * HOUR;
      await curator.run();
      assert.equal(calls.length, 1, 'b foi tentado há menos de 24 h');
      clock.t += 2 * HOUR;
      await curator.run();
      assert.deepEqual(calls[1], ['b'], 'segunda tentativa após 24 h');
      clock.t += 25 * HOUR;
      await curator.run();
      assert.equal(calls.length, 2, 'duas tentativas e acabou');
    });

    test('lote que falha liga 1 h de cooldown global (erro ou 0 entradas válidas)', async () => {
      for (const falha of [() => { throw new Error('fora'); }, () => ({ itens: [] })]) {
        const { clock, calls, curator } = mk(falha, { retryMs: 0 });
        await curator.run();
        await curator.run();
        assert.equal(calls.length, 1, 'em cooldown');
        clock.t += HOUR + 1000;
        await curator.run();
        assert.equal(calls.length, 2, 'passou 1 h');
      }
    });

    test('chave desligada: não chama o Claude', async () => {
      const { calls, curator } = mk(() => so(['a']), { enabled: false });
      assert.equal(await curator.run(), 0);
      assert.equal(calls.length, 0);
    });

    test('items() que lança não rejeita', async () => {
      const curator = createStudyCurator({ items: () => { throw new Error('feed quebrado'); }, repo: memoryRepo([]), ia: { enabled: true, curate: async () => ({}) }, log: quiet });
      assert.equal(await curator.run(), 0);
    });

    test('a tentativa vai para o item guardado e a coleta a mantém, menos com título novo', () => {
      const old = { id: 'a', title: 'T', firstSeenAt: 'x', curadoriaTentativas: 1, curadoriaTentadaEm: 'y' };
      assert.equal(mergeNewsItem(old, { id: 'a', title: 'T' }).curadoriaTentativas, 1);
      assert.equal(mergeNewsItem(old, { id: 'a', title: 'U' }).curadoriaTentativas, undefined);
    });
  });

  test('IA desligada não chama nada; execuções simultâneas viram uma', async () => {
    const off = createStudyCurator({ items: () => [entry('a', 1)], repo: memoryRepo([]), ia: { enabled: false, curate: async () => assert.fail('não chama') }, log: quiet });
    assert.equal(await off.run(), 0);
    let n = 0;
    const { curator } = setup(async () => (n++, { itens: [] }), [entry('a', 1)]);
    await Promise.all([curator.run(), curator.run()]);
    assert.equal(n, 1);
  });
});

describe('createSourceDiscovery', () => {
  const FEED = (url) => ({ ok: ['https://bom.example/feed', 'https://bom2.example/feed'].includes(url) });
  function setup(discover, { catalog = [{ id: 'c1', nome: 'C', tema: 'php', url: 'https://ja.example/feed' }] } = {}) {
    const dir = tmp();
    const calls = [];
    const disc = createSourceDiscovery({
      ia: { enabled: true, discover: async (b) => (calls.push(b), discover(b)) },
      readSource: async (f) => {
        if (!FEED(f.url).ok) throw new Error('não é um feed');
        return [{ title: 'x' }];
      },
      catalog: () => catalog,
      dir,
      log: quiet,
    });
    return { dir, calls, disc };
  }
  const sug = (url, extra = {}) => ({ nome: `Fonte ${url}`, url, tema: 'php', familia: 'engenharia', motivo: 'bom', ...extra });

  test('valida cada feed: só o que lê pelo menos 1 item é guardado; repetidas e fora do http, não', async () => {
    const { dir, calls, disc } = setup(() => ({ fontes: [sug('https://bom.example/feed'), sug('https://ruim.example/feed'), sug('https://ja.example/feed'), sug('ftp://bom2.example/feed'), { nome: 'sem url' }] }));
    const res = await disc.discover();
    assert.equal(res.adicionadas, 1);
    assert.deepEqual(calls[0].existentes, ['https://ja.example/feed']);
    assert.deepEqual(calls[0].temas, ['php']);
    const { sugeridas } = disc.list();
    assert.deepEqual(sugeridas.map((s) => s.url), ['https://bom.example/feed']);
    assert.ok(sugeridas[0].id);
    assert.ok(fs.existsSync(path.join(dir, 'fontes-sugeridas.json')));
  });

  test('saída malformada é ignorada e erro do Claude sobe para o botão', async () => {
    for (const lixo of [null, {}, { fontes: 'x' }, 'texto']) {
      const { disc } = setup(() => lixo);
      assert.equal((await disc.discover()).adicionadas, 0);
      assert.deepEqual(disc.list().sugeridas, []);
    }
    const { disc } = setup(() => { throw new Error('IA fora do ar'); });
    await assert.rejects(() => disc.discover(), /IA fora do ar/);
    assert.deepEqual(disc.list().sugeridas, []);
  });

  test('aprovar move para fontes-extras.json; recusar remove e não sugere de novo', async () => {
    const { dir, calls, disc } = setup(() => ({ fontes: [sug('https://bom.example/feed'), sug('https://bom2.example/feed', { tema: 'arquitetura' })] }));
    await disc.discover();
    const [a, b] = disc.list().sugeridas;
    const fonte = disc.approve(a.id);
    assert.equal(fonte.url, 'https://bom.example/feed');
    const extras = JSON.parse(fs.readFileSync(path.join(dir, 'fontes-extras.json'), 'utf8')).fontes;
    assert.deepEqual(extras.map((f) => [f.url, f.tema, f.familia, f.tipo]), [['https://bom.example/feed', 'php', 'engenharia', 'rss']]);
    assert.equal(disc.reject(b.id), true);
    assert.deepEqual(disc.list().sugeridas, []);
    assert.equal(disc.approve('nada'), null);
    assert.equal(disc.reject('nada'), false);
    // a próxima busca já exclui o que foi aprovado (via catálogo) e o recusado
    await disc.discover();
    assert.ok(calls[1].existentes.includes('https://bom2.example/feed'));
    assert.deepEqual(disc.list().sugeridas, [], 'recusada não volta');
  });

  test('familia e tema inventados caem em engenharia e geral; idioma inválido vira en', async () => {
    const { disc } = setup(() => ({ fontes: [sug('https://bom.example/feed', { tema: 'astrologia', familia: 'newsletter', idioma: 'klingon' })] }));
    await disc.discover();
    const [s] = disc.list().sugeridas;
    assert.deepEqual([s.tema, s.familia, s.idioma], ['geral', 'engenharia', 'en']);
    const { disc: d2 } = setup(() => ({ fontes: [sug('https://bom.example/feed', { tema: 'azure', familia: 'docs-oficiais', idioma: 'pt' })] }));
    await d2.discover();
    assert.deepEqual([d2.list().sugeridas[0].tema, d2.list().sugeridas[0].familia, d2.list().sugeridas[0].idioma], ['azure', 'docs-oficiais', 'pt']);
    assert.equal(d2.approve(d2.list().sugeridas[0].id).idioma, 'pt');
  });

  test('runIfDue não rejeita nem se o disco falhar', async () => {
    const disc = createSourceDiscovery({ ia: { enabled: true, discover: async () => ({ fontes: [] }) }, readSource: async () => [{}], catalog: () => { throw new Error('catálogo'); }, dir: tmp(), log: quiet });
    assert.equal(await disc.runIfDue(), true);
  });

  test('semanal: só busca quando passou de 7 dias desde a última tentativa', async () => {
    let t = Date.parse('2026-10-22T10:00:00Z');
    const dir = tmp();
    let n = 0;
    const disc = createSourceDiscovery({ ia: { enabled: true, discover: async () => (n++, { fontes: [] }) }, readSource: async () => [{}], catalog: () => [], dir, now: () => t, log: quiet });
    assert.equal(await disc.runIfDue(), true);
    assert.equal(await disc.runIfDue(), false);
    t += 6 * 86400000;
    assert.equal(await disc.runIfDue(), false);
    t += 2 * 86400000;
    assert.equal(await disc.runIfDue(), true);
    assert.equal(n, 2);
  });
});

describe('trechos da documentação na lição', () => {
  test('createDocExcerpts busca por palavras do título e devolve até 3 { docset, path, titulo, texto } em texto puro', () => {
    const queries = [];
    const search = (q) => (queries.push(q), q.split(' ').length > 1 ? [] : [1, 2, 3, 4].map((n) => ({ kind: 'docs', docset: 'laravel~5.6', ref: `p${n}`, titulo: `T${n}`, trecho: 'usa <mark>eager</mark> &amp; &lt;b&gt;' })));
    const trechos = createDocExcerpts({ search })({ title: 'Eager loading no Laravel: dicas' });
    assert.equal(trechos.length, 3);
    assert.deepEqual(trechos[0], { docset: 'laravel~5.6', path: 'p1', titulo: 'T1', texto: 'usa eager & <b>' });
    assert.ok(queries.length > 1, 'tenta com menos palavras até achar');
  });

  test('o pedido da lição leva trechosDoc; a busca falhar não impede a lição', async () => {
    const dir = tmp();
    const pedidos = [];
    const ia = { lesson: async (r) => (pedidos.push(r), { titulo: 'L' }) };
    const item = { id: 'a', title: 'Eager loading', link: 'https://x.example/a', summary: 's', source: 'B', area: 'php' };
    const ok = createStudyLesson({ dir, ia, find: () => item, docs: () => [{ docset: 'd', path: 'p', titulo: 't', texto: 'x' }] });
    await ok.getOrCreate('a');
    assert.deepEqual(pedidos[0].trechosDoc, [{ docset: 'd', path: 'p', titulo: 't', texto: 'x' }]);
    const quebrado = createStudyLesson({ dir: tmp(), ia, find: () => item, docs: () => { throw new Error('índice fora'); } });
    const saved = await quebrado.getOrCreate('a');
    assert.equal(saved.licao.titulo, 'L');
    assert.deepEqual(pedidos[1].trechosDoc, []);
  });
});
