/** Regressão da IA no Radar: curador, descoberta de fontes e lição com a documentação, contra o `ia` falso. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startPainel, waitFor } from './support/ambiente.js';

const feed = async (p) => (await p.api('/api/estudos/feed')).body;
const comItens = (p) => waitFor(async () => (await feed(p)).items.length > 0 && feed(p), { what: 'a coleta de estudos' });
const comPainel = (options, fn) => async () => {
  const p = await startPainel({ ia: true, estudos: true, ...options });
  try {
    await fn(p);
  } finally {
    await p.stop();
  }
};

describe('curador', () => {
  test('resume e dá nota aos itens, e a curadoria sobrevive a uma nova coleta', comPainel({}, async (p) => {
    const itens = await waitFor(async () => {
      const { items } = await feed(p);
      return items.length && items.every((i) => i.resumo3) && items;
    }, { what: 'os resumos da IA' });
    const drones = itens.find((i) => /drones/i.test(i.title));
    assert.equal(drones.notaIa, 10);
    assert.match(drones.resumo3, /^Resumo da IA: /);
    assert.equal(itens.find((i) => /chipmakers/i.test(i.title)).notaIa, 0);
    assert.ok(p.ext.ia.curar.every((c) => c.itens.length <= 20 && Object.keys(c.itens[0]).sort().join() === 'fonte,id,resumo,tema,titulo'));
    const antes = p.ext.ia.curar.length;
    await p.api('/api/estudos/refresh', { method: 'POST' });
    await waitFor(async () => !(await feed(p)).meta.fetching, { what: 'a nova coleta' });
    assert.ok((await feed(p)).items.every((i) => i.resumo3), 're-coleta não apaga a curadoria');
    assert.equal(p.ext.ia.curar.length, antes, 'nada novo para curar, nada pedido à IA');
  }));

  for (const modo of ['malformado', 'erro']) {
    test(`saída ${modo}: itens seguem sem resumo, o painel segue de pé e nada de erro nas telas`, comPainel({ iaModo: modo }, async (p) => {
      await waitFor(() => p.ext.ia.curar.length > 0, { what: 'o pedido de curadoria' });
      await waitFor(() => /curadoria/.test(p.log()), { what: 'o registro da curadoria' });
      const { items, meta } = await feed(p);
      assert.ok(items.length > 0);
      assert.ok(items.every((i) => !i.resumo3 && i.notaIa === undefined));
      assert.equal(JSON.stringify(meta).includes('curadoria'), false);
      assert.equal((await p.api('/api/estudos/ia')).body.pronto, true);
    }));
  }
});

describe('Uso da IA (/api/ia/uso)', () => {
  test('cada chamada ao `ia` entra no painel: tokens e custo pelo config/ia.json, e o uso sobrevive ao reinício', comPainel({}, async (p) => {
    await waitFor(() => p.ext.ia.curar.length > 0, { what: 'o pedido de curadoria' });
    const uso = await waitFor(async () => {
      const { body } = await p.api('/api/ia/uso');
      return body.hoje.total.pedidos > 0 && body;
    }, { what: 'o uso aparecer no painel' });
    const [modelo] = uso.hoje.modelos;
    assert.equal(modelo.modelo, 'gemini-3.5-flash-lite');
    assert.equal(modelo.porTipo.curadoria, uso.hoje.total.pedidos);
    // 1 mi de entrada a US$ 0,30 + 100 mil de saída a US$ 2,50 por chamada
    assert.ok(Math.abs(modelo.custo - 0.55 * modelo.pedidos) < 1e-9, String(modelo.custo));
    assert.equal(uso.status.pronto, true);
    assert.equal(uso.plano, 'gratuito');
    assert.deepEqual(uso.alertas, []);
  }));

  test('recusa por cota vira alerta do dia e entra na lista de recusas', comPainel({ iaModo: 'erro' }, async (p) => {
    await waitFor(() => p.ext.ia.curar.length > 0, { what: 'o pedido de curadoria' });
    const uso = await waitFor(async () => {
      const { body } = await p.api('/api/ia/uso');
      return body.recusas.length > 0 && body;
    }, { what: 'a recusa aparecer no painel' });
    assert.match(uso.recusas[0].erro, /RESOURCE_EXHAUSTED/);
    assert.equal(uso.alertas[0].nivel, 'erro');
    assert.equal(uso.hoje.total.cota, 1);
  }));
});

describe('chave IA_CURADORIA', () => {
  for (const valor of ['0', '']) {
    test(`IA_CURADORIA=${JSON.stringify(valor)} desliga só a curadoria automática; lições e fontes seguem`, comPainel({ env: { IA_CURADORIA: valor } }, async (p) => {
      const { items } = await comItens(p);
      await new Promise((r) => setTimeout(r, 1000));
      assert.equal(p.ext.ia.curar.length, 0);
      assert.ok(items.every((i) => !i.resumo3));
      assert.equal((await p.api('/api/estudos/fontes-sugeridas/buscar', { method: 'POST' })).status, 200);
      assert.equal((await p.api(`/api/estudos/licao/${items[0].id}`, { method: 'POST' })).status, 202);
    }));
  }
});

describe('fontes sugeridas', () => {
  const buscar = (p) => p.api('/api/estudos/fontes-sugeridas/buscar', { method: 'POST' });

  test('valida os feeds, guarda só o legível e aprovar entra no catálogo', comPainel({}, async (p) => {
    const res = await buscar(p);
    assert.equal(res.status, 200);
    assert.equal(res.body.adicionadas, 1);
    const [s] = res.body.sugeridas;
    assert.deepEqual([s.nome, s.tema, s.familia], ['Blog Hexagonal', 'arquitetura', 'engenharia']);
    assert.match(s.motivo, /Ports and adapters/);
    const [corpo] = p.ext.ia.descobrir;
    assert.ok(corpo.temas.includes('arquitetura'));
    assert.ok(corpo.existentes.some((u) => u.endsWith('/rss/global')), 'o catálogo vai como exclusão');
    assert.ok(fs.existsSync(path.join(p.env.DATA_DIR, 'estudos', 'fontes-sugeridas.json')));

    const ok = await p.api(`/api/estudos/fontes-sugeridas/${s.id}/aprovar`, { method: 'POST' });
    assert.equal(ok.status, 200);
    assert.deepEqual((await p.api('/api/estudos/fontes-sugeridas')).body.sugeridas, []);
    const extras = JSON.parse(fs.readFileSync(path.join(p.env.DATA_DIR, 'estudos', 'fontes-extras.json'), 'utf8')).fontes;
    assert.deepEqual(extras.map((f) => f.url), [s.url]);
    assert.ok((await feed(p)).meta.fontes.some((f) => f.id === s.id), 'a fonte aprovada já aparece no catálogo');
    assert.equal((await p.api(`/api/estudos/fontes-sugeridas/${s.id}/aprovar`, { method: 'POST' })).status, 404);
    assert.equal((await buscar(p)).body.adicionadas, 0, 'a aprovada não é sugerida de novo');
  }));

  test('recusar remove e a URL não volta na próxima busca', comPainel({}, async (p) => {
    const { body } = await buscar(p);
    const [s] = body.sugeridas;
    assert.equal((await p.api(`/api/estudos/fontes-sugeridas/${s.id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await p.api(`/api/estudos/fontes-sugeridas/${s.id}`, { method: 'DELETE' })).status, 404);
    const again = await buscar(p);
    assert.equal(again.body.adicionadas, 0);
    assert.deepEqual(again.body.sugeridas, []);
    assert.ok(p.ext.ia.descobrir[1].existentes.includes(s.url), 'a recusada vai como exclusão');
  }));

  test('saída malformada é ignorada; erro da IA vira 502 só nesta chamada', comPainel({ iaModo: 'malformado' }, async (p) => {
    const res = await buscar(p);
    assert.equal(res.status, 200);
    assert.equal(res.body.adicionadas, 0);
    p.ext.ia.modo = 'erro';
    const err = await buscar(p);
    assert.equal(err.status, 502);
    assert.match(err.body.error, /tempo esgotado/);
    assert.deepEqual((await p.api('/api/estudos/fontes-sugeridas')).body.sugeridas, []);
    assert.equal((await p.api('/api/estudos/feed')).status, 200);
  }));

  test('sem IA o botão responde 503', comPainel({ ia: false }, async (p) => {
    assert.equal((await buscar(p)).status, 503);
  }));
});

describe('lição com a documentação', () => {
  test('o pedido leva trechosDoc da Biblioteca (docset, página, título, texto)', comPainel({}, async (p) => {
    await p.api('/api/biblioteca/docs/mini', { method: 'POST' });
    await waitFor(async () => (await p.api('/api/biblioteca/docs')).body.instalados.some((d) => d.slug === 'mini' && d.status === 'ready'), { what: 'o docset ficar ready' });
    const { items } = await comItens(p);
    const chips = items.find((i) => /chipmakers/i.test(i.title));
    await p.api(`/api/estudos/licao/${chips.id}`, { method: 'POST' });
    await waitFor(() => p.ext.ia.calls.length > 0, { what: 'o pedido da lição' });
    const [pedido] = p.ext.ia.calls;
    assert.equal(pedido.trechosDoc.length, 1);
    assert.deepEqual(Object.keys(pedido.trechosDoc[0]).sort(), ['docset', 'path', 'texto', 'titulo']);
    assert.deepEqual([pedido.trechosDoc[0].docset, pedido.trechosDoc[0].path], ['mini', 'rotas']);
    assert.match(pedido.trechosDoc[0].texto, /Chipmakers/);
    assert.ok(!/<mark>/.test(pedido.trechosDoc[0].texto));
  }));

  test('sem documentação instalada a lição sai igual, com trechosDoc vazio', comPainel({}, async (p) => {
    const { items } = await comItens(p);
    await p.api(`/api/estudos/licao/${items[0].id}`, { method: 'POST' });
    await waitFor(() => p.ext.ia.calls.length > 0, { what: 'o pedido da lição' });
    assert.deepEqual(p.ext.ia.calls[0].trechosDoc, []);
  }));
});
