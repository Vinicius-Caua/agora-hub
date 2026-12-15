/** Painel Uso da IA (IA-USO) e selo do topo (IA-HOJE): componentes puros. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AiUsage, AiUsageChip, alertLevel, axisTicks, quotaList } from '../../public/js/components/AiUsage.js';
import { FEIRAS } from '../../public/js/state/feiras.js';
import { addRecords, usageSummary } from '../../src/domain/ia-usage.js';

const NOW = new Date('2026-12-15T20:00:00Z');
const CFG = { modelos: { 'm-flash': { precos: [{ desde: '2026-01-01', entrada: 1, saida: 4 }], limitePedidosDia: 4 } }, fontePrecos: 'javascript:alert(1)', precosConferidosEm: '2026-12-15' };
const rec = (fields) => ({ em: '2026-12-15T15:00:00Z', modelo: 'm-flash', tipo: 'licao', ok: true, entrada: 1000, saida: 100, ...fields });
const summary = (records, cfg = CFG) => ({ ...usageSummary(addRecords({}, records), cfg, NOW), status: { pronto: true, versao: 'Gemini m-flash' } });

describe('Uso da IA: componentes', () => {
  test('a feira `ia` está no registro, sem subgrupos, com o ID IA-USO', () => {
    const feira = FEIRAS.find((f) => f.id === 'ia');
    assert.equal(feira.uid, 'IA-USO');
    assert.deepEqual(feira.subgrupos, []);
    assert.match(feira.view({ iaUso: null }), /Carregando/);
  });

  test('painel mostra hoje, mês, dias, IDs visíveis e o link do AI Studio', () => {
    const html = AiUsage({ iaUso: summary([rec({}), rec({ tipo: 'curadoria' })]) });
    for (const uid of ['IA-USO', 'IA-HOJE', 'IA-MES', 'IA-DIAS']) assert.ok(html.includes(uid), uid);
    assert.ok(html.includes('https://aistudio.google.com/usage'));
    assert.match(html, /2 de 4/);
    assert.match(html, /1 lição, 1 curadoria/);
    assert.ok(!html.includes('IA-RECUSAS'), 'sem recusa, sem a seção');
  });

  test('gráfico Tokens por dia: 14 colunas (zero nos dias sem uso), eixo redondo, legenda, tooltip e tabela', () => {
    const uso = summary([rec({ entrada: 9000, saida: 6300 }), rec({ em: '2026-12-10T15:00:00Z', entrada: 100, saida: 50 })]);
    assert.equal(uso.serie.length, 14);
    assert.equal(uso.serie.at(-1).dia, '2026-12-15');
    assert.equal(uso.serie.filter((d) => d.tokens).length, 2);
    const html = AiUsage({ iaUso: uso });
    assert.equal((html.match(/class="ia-col"/g) || []).length, 14);
    assert.match(html, /role="tooltip"/);
    assert.match(html, /Entrada <span class="ia-sub">/);
    assert.match(html, /Ver em tabela/);
    assert.match(html, /aria-label="15\/12: 9\smil tokens de entrada e 6,3\smil de saída, 1 pedido"/);
    assert.equal((html.match(/class="ia-cap"/g) || []).length, 1, 'só o total de hoje vai escrito na coluna');
    assert.ok(html.indexOf('IA-COTA') < html.indexOf('IA-DIAS') && html.indexOf('IA-DIAS') < html.indexOf('IA-HOJE'), 'ordem: cota, gráfico, tabela de hoje');
  });

  test('axisTicks: passos redondos que cobrem o máximo, nunca fração de token', () => {
    assert.deepEqual(axisTicks(15300), [0, 5000, 10000, 15000, 20000]);
    assert.deepEqual(axisTicks(900), [0, 250, 500, 750, 1000]);
    assert.deepEqual(axisTicks(3), [0, 1, 2, 3]);
    assert.deepEqual(axisTicks(0), [0, 1]);
  });

  test('escapa o que vem de fora (erro da API, modelo) e o link de preços só aceita http(s)', () => {
    const uso = summary([rec({ ok: false, status: 429, cota: true, erro: '<img src=x onerror=alert(1)>' })]);
    const html = AiUsage({ iaUso: uso });
    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('&lt;img'));
    assert.ok(html.includes('IA-RECUSAS'));
    assert.ok(!html.includes('javascript:'));
    assert.ok(AiUsage({ iaUso: { erro: '<b>caiu</b>' } }).includes('&lt;b&gt;caiu'));
  });

  test('cota de hoje: uma barra por modelo do `ia`, com papel, restante, nível com ícone e texto', () => {
    const cfg = { modelos: { 'm-flash': { limitePedidosDia: 20, limitePedidosMinuto: 5 }, 'm-lite': { limitePedidosDia: 500 }, 'm-velho': { limitePedidosDia: 20 } } };
    const uso = { ...summary([...Array(17)].map(() => rec({})), cfg), status: { pronto: true, modelos: { principal: 'm-flash', reserva: 'm-lite', leve: 'm-lite' } } };
    const list = quotaList(uso);
    assert.deepEqual(list.map((q) => [q.modelo, q.papeis.join('+'), q.usados, q.restam, q.nivel]), [['m-flash', 'Lições e fontes', 17, 3, 'aviso'], ['m-lite', 'Reserva+Curadoria', 0, 500, 'ok']]);
    const html = AiUsage({ iaUso: uso });
    assert.ok(html.includes('IA-COTA'));
    assert.match(html, /aria-valuenow="17"/);
    assert.match(html, /⚠ perto do limite/);
    assert.match(html, /17 de 20 pedidos usados hoje \(85%\) · até 5 por minuto/);
    assert.ok(!html.includes('m-velho'), 'modelo fora do uso e sem uso hoje não aparece');
    assert.match(AiUsageChip(uso), /IA: restam 3 de 20 hoje/);
    assert.match(AiUsageChip(uso), /ia-chip-bar aviso/);
  });

  test('selo do topo: sem limite cadastrado, pedidos e tokens de hoje; desligado quando a IA não está pronta; nível do alerta', () => {
    const uso = summary([rec({}), rec({}), rec({}), rec({})]);
    assert.match(AiUsageChip({ ...uso, cota: [] }), /IA hoje: 4 pedidos · 4,4\smil tokens/);
    assert.match(AiUsageChip(uso), /IA: restam 0 de 4 hoje/);
    assert.equal(alertLevel(uso), 'erro'); // 4 de 4 do limite
    assert.equal(alertLevel(summary([rec({})])), '');
    assert.match(AiUsageChip({ ...uso, status: { pronto: false } }), /IA desligada/);
    assert.equal(AiUsageChip(null), '');
    assert.equal(AiUsageChip({ erro: 'x' }), '');
  });
});
