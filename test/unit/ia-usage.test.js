/** Uso da IA: soma por dia do Pacífico e modelo, custo pelos preços do config/ia.json e alertas. Puro. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { addRecords, dayRange, nextReset, pacificDay, priceOn, usageSummary } from '../../src/domain/ia-usage.js';
import { createIaClient, parseUsageHeader } from '../../src/infrastructure/ai/ia-client.js';

const rec = (fields) => ({ em: '2026-12-15T15:00:00Z', modelo: 'm-flash', tipo: 'licao', ok: true, status: 200, entrada: 0, saida: 0, pensamento: 0, ferramenta: 0, buscas: 0, ...fields });
const CFG = {
  plano: 'gratuito',
  modelos: {
    'm-flash': { precos: [{ desde: '2026-01-01', entrada: 1, saida: 4 }, { desde: '2027-01-01', entrada: 2, saida: 8 }], limitePedidosDia: 10 },
  },
  busca: { gratisPorMes: 2, precoPor1000: 14 },
};

describe('dia do Pacífico', () => {
  test('o dia vira à meia-noite de Los Angeles, não à do Brasil', () => {
    assert.equal(pacificDay(new Date('2026-12-15T07:59:00Z')), '2026-12-14');
    assert.equal(pacificDay(new Date('2026-12-15T08:00:00Z')), '2026-12-15');
  });
  test('nextReset é a próxima meia-noite do Pacífico', () => {
    assert.equal(nextReset(new Date('2026-12-15T15:00:00Z')).toISOString(), '2026-12-16T08:00:00.000Z');
    assert.equal(nextReset(new Date('2026-07-01T06:30:00Z')).toISOString(), '2026-07-01T07:00:00.000Z'); // horário de verão (UTC-7)
  });
});

describe('dayRange', () => {
  test('dias seguidos até o último, atravessando mês e ano', () => {
    assert.deepEqual(dayRange('2027-01-02', 4), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    assert.deepEqual(dayRange('2026-03-09', 2), ['2026-03-08', '2026-03-09']); // troca de horário nos EUA
  });
});

describe('addRecords', () => {
  test('soma por dia e modelo, conta erros, cota e tipo, e guarda a recusa', () => {
    const ledger = addRecords({}, [
      rec({ entrada: 100, ferramenta: 50, saida: 10, pensamento: 5, buscas: 2 }),
      rec({ entrada: 1, tipo: 'curadoria' }),
      rec({ ok: false, status: 429, cota: true, erro: 'RESOURCE_EXHAUSTED' }),
    ]);
    const m = ledger.dias['2026-12-15']['m-flash'];
    assert.deepEqual([m.pedidos, m.erros, m.cota, m.entrada, m.ferramenta, m.saida, m.pensamento, m.buscas], [3, 1, 1, 101, 50, 10, 5, 2]);
    assert.deepEqual(m.porTipo, { licao: 2, curadoria: 1 });
    assert.deepEqual(ledger.recusas, [{ em: '2026-12-15T15:00:00Z', modelo: 'm-flash', erro: 'RESOURCE_EXHAUSTED' }]);
  });

  test('ignora registro quebrado, modelo esquisito e número negativo; não muda o ledger antigo', () => {
    const before = addRecords({}, [rec({ entrada: 5 })]);
    const frozen = JSON.stringify(before);
    const after = addRecords(before, [null, rec({ modelo: '__proto__' }), rec({ modelo: 'a b' }), rec({ em: 'ontem' }), rec({ entrada: -50, saida: 'x' })]);
    assert.equal(JSON.stringify(before), frozen);
    assert.deepEqual(Object.keys(after.dias['2026-12-15']), ['m-flash']);
    assert.equal(after.dias['2026-12-15']['m-flash'].entrada, 5);
    assert.equal(after.dias['2026-12-15']['m-flash'].pedidos, 2);
    assert.equal(addRecords({}, 'lixo').dias && Object.keys(addRecords({}, 'lixo').dias).length, 0);
  });

  test('guarda só os ~2 meses mais recentes', () => {
    const records = Array.from({ length: 70 }, (_, i) => rec({ em: new Date(Date.UTC(2026, 9, 1 + i, 15)).toISOString() }));
    const dias = Object.keys(addRecords({}, records).dias);
    assert.equal(dias.length, 62);
    assert.ok(!dias.includes('2026-10-01'));
  });
});

describe('priceOn', () => {
  test('vale o preço com o maior `desde` que já começou', () => {
    assert.equal(priceOn(CFG.modelos['m-flash'], '2026-12-31').entrada, 1);
    assert.equal(priceOn(CFG.modelos['m-flash'], '2027-01-01').entrada, 2);
    assert.equal(priceOn(undefined, '2026-12-31'), null);
  });
});

describe('usageSummary', () => {
  const now = new Date('2026-12-15T20:00:00Z');

  test('custo: entrada + leitura de links pelo preço de entrada, saída + raciocínio pelo de saída', () => {
    const ledger = addRecords({}, [rec({ entrada: 600000, ferramenta: 400000, saida: 200000, pensamento: 50000 })]);
    const s = usageSummary(ledger, CFG, now);
    assert.equal(s.hoje.dia, '2026-12-15');
    assert.equal(s.hoje.reiniciaEm, '2026-12-16T08:00:00.000Z');
    assert.equal(s.hoje.modelos[0].custo, 1 + 1);
    assert.equal(s.hoje.total.entrada, 1000000);
    assert.equal(s.hoje.total.saida, 250000);
    assert.equal(s.mes.custo, 2);
    assert.equal(s.plano, 'gratuito');
  });

  test('buscas além das grátis do mês são cobradas; modelo sem preço aparece em semPreco', () => {
    const ledger = addRecords({}, [rec({ buscas: 1 }), rec({ buscas: 1, em: '2026-12-03T15:00:00Z' }), rec({ buscas: 3, modelo: 'm-novo' })]);
    const s = usageSummary(ledger, CFG, now);
    assert.equal(s.mes.buscas, 5);
    assert.ok(Math.abs(s.mes.custoBuscas - (3 * 14) / 1000) < 1e-12);
    assert.deepEqual(s.semPreco, ['m-novo']);
    assert.equal(s.hoje.modelos.find((m) => m.modelo === 'm-novo').custo, null);
  });

  test('alertas: limite do dia (80% aviso, 100% erro), orçamento do mês e recusa por cota de hoje', () => {
    const oito = Array.from({ length: 8 }, () => rec({}));
    assert.equal(usageSummary(addRecords({}, oito), CFG, now).alertas[0].nivel, 'aviso');
    const dez = addRecords({}, [...oito, rec({}), rec({})]);
    assert.equal(usageSummary(dez, CFG, now).alertas[0].nivel, 'erro');
    // pedido recusado por cota não conta no limite, mas vira alerta de cota
    const cota = addRecords({}, [rec({ ok: false, status: 429, cota: true, erro: 'x' })]);
    const s = usageSummary(cota, CFG, now);
    assert.equal(s.hoje.modelos[0].usados, 0);
    assert.deepEqual(s.alertas.map((a) => a.nivel), ['erro']);
    assert.match(s.alertas[0].texto, /cota/);
    // a recusa de ontem não alerta hoje
    assert.deepEqual(usageSummary(cota, CFG, new Date('2026-12-17T20:00:00Z')).alertas, []);
    const caro = addRecords({}, [rec({ entrada: 9000000 })]);
    assert.equal(usageSummary(caro, { ...CFG, orcamentoMensalUsd: 10 }, now).alertas.at(-1).nivel, 'aviso');
    assert.equal(usageSummary(caro, { ...CFG, orcamentoMensalUsd: 5 }, now).alertas.at(-1).nivel, 'erro');
  });

  test('cota: modelos com limite (mesmo sem uso) e os usados hoje; recusa por cota não gasta a cota', () => {
    const ledger = addRecords({}, [...Array(8)].map(() => rec({})).concat([rec({ ok: false, status: 429, cota: true }), rec({ modelo: 'm-novo' })]));
    const s = usageSummary(ledger, { ...CFG, modelos: { ...CFG.modelos, 'm-parado': { limitePedidosDia: 50 } } }, now);
    assert.deepEqual(s.cota.map((q) => [q.modelo, q.usados, q.limite, q.restam, q.pct, q.nivel]), [
      ['m-flash', 8, 10, 2, 80, 'aviso'],
      ['m-parado', 0, 50, 50, 0, 'ok'],
      ['m-novo', 1, null, null, null, 'ok'],
    ]);
    const full = usageSummary(addRecords({}, [...Array(12)].map(() => rec({}))), CFG, now).cota[0];
    assert.deepEqual([full.restam, full.pct, full.nivel], [0, 100, 'esgotado']);
  });

  test('sem uso e sem config: zeros, sem quebrar', () => {
    const s = usageSummary(undefined, undefined, now);
    assert.deepEqual(s.hoje.modelos, []);
    assert.equal(s.mes.custo, 0);
    assert.deepEqual(s.dias, []);
  });
});

describe('cliente do `ia`: cabeçalho X-IA-Uso', () => {
  test('parseUsageHeader aceita só lista; o resto vira lista vazia', () => {
    assert.deepEqual(parseUsageHeader(encodeURIComponent('[{"modelo":"m"}]')), [{ modelo: 'm' }]);
    assert.deepEqual(parseUsageHeader('%E0%A4%A'), []);
    assert.deepEqual(parseUsageHeader(encodeURIComponent('{"a":1}')), []);
    assert.deepEqual(parseUsageHeader(null), []);
  });

  test('onUsage recebe o uso com sucesso e também com erro', async () => {
    const server = http.createServer((req, res) => {
      const uso = encodeURIComponent(JSON.stringify([rec({ status: req.url === '/curar' ? 200 : 429 })]));
      res.writeHead(req.url === '/curar' ? 200 : 502, { 'Content-Type': 'application/json', 'X-IA-Uso': uso });
      res.end(JSON.stringify(req.url === '/curar' ? { itens: [] } : { error: 'cota' }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const seen = [];
    const client = createIaClient({ url: `http://127.0.0.1:${server.address().port}`, onUsage: (u) => seen.push(...u) });
    try {
      assert.deepEqual(await client.curate([]), { itens: [] });
      await assert.rejects(client.discover({}), /cota/);
      assert.deepEqual(seen.map((u) => u.status), [200, 429]);
    } finally {
      server.close();
    }
  });
});
