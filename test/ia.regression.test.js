/** Regressão do container `ia` (ia/server.js) contra uma API do Gemini falsa: nada de rede nem de cota. */
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { waitFor } from './support/ambiente.js';

const KEY = 'chave-falsa';

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const LESSON = {
  titulo: 'Lição falsa',
  nivel: 'básico',
  conceito: 'c',
  porQueImporta: 'p',
  exemplo: { linguagem: 'php', codigo: '<?php', explicacao: 'e' },
  passos: ['a', 'b', 'c'],
  exercicio: { enunciado: 'e', dicas: [], solucao: 's' },
  quiz: [],
  fontes: [],
};

const answer = (text, extra = {}) => ({
  candidates: [{ content: { parts: [{ text: 'pensando…', thought: true }, { text }] }, finishReason: 'STOP', ...extra }],
  usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, thoughtsTokenCount: 7, toolUsePromptTokenCount: 50 },
});

/** API falsa: guarda cada pedido; `fake.next` (lista de funções) decide as próximas respostas (null = segura). */
const fake = { requests: [], next: [], closed: 0 };
const fakeApi = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const entry = { url: req.url, method: req.method, key: req.headers['x-goog-api-key'], body: raw ? JSON.parse(raw) : null };
    fake.requests.push(entry);
    res.on('close', () => !res.writableFinished && fake.closed++);
    if (req.method === 'GET') return res.writeHead(200).end('{}');
    const out = fake.next.shift()?.(entry);
    if (!out) return; // fila vazia ou resposta null: segura, fica "pensando" até o cliente desistir
    const [code, data] = out;
    res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  });
});

async function startIa(env) {
  const port = await freePort();
  const proc = spawn(process.execPath, ['ia/server.js'], { env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  await waitFor(() => log.includes('ouvindo'), { what: 'o ia subir' });
  return { proc, base: `http://127.0.0.1:${port}`, log: () => log };
}

let ia;
let semChave;
before(async () => {
  await new Promise((resolve) => fakeApi.listen(0, '127.0.0.1', resolve));
  const GEMINI_URL = `http://127.0.0.1:${fakeApi.address().port}/v1beta`;
  ia = await startIa({ GEMINI_URL, GEMINI_API_KEY: KEY, GEMINI_MODELO: 'modelo-forte', GEMINI_MODELO_RESERVA: 'modelo-reserva', GEMINI_MODELO_LEVE: 'modelo-leve', GEMINI_BUSCA: '', IA_TIMEOUT_PRINCIPAL_MS: '1500' });
  semChave = await startIa({ GEMINI_URL, GEMINI_API_KEY: '' });
});
after(() => {
  ia?.proc.kill('SIGKILL');
  semChave?.proc.kill('SIGKILL');
  fakeApi.close();
});
beforeEach(() => {
  fake.requests = [];
  fake.next = [];
});

const post = (route, body, signal) => fetch(`${ia.base}${route}`, { method: 'POST', body: JSON.stringify(body), signal });
const usage = (res) => JSON.parse(decodeURIComponent(res.headers.get('x-ia-uso') || '[]'));
const generations = () => fake.requests.filter((r) => r.method === 'POST');

describe('ia/server.js (Gemini)', () => {
  test('status: pronto com os modelos; sem chave, explica onde criar e recusa os pedidos', async () => {
    const ok = await (await fetch(`${ia.base}/status`)).json();
    assert.equal(ok.pronto, true);
    assert.match(ok.versao, /modelo-forte \(reserva modelo-reserva\) · modelo-leve/);
    assert.equal(ok.busca, false);
    const off = await (await fetch(`${semChave.base}/status`)).json();
    assert.equal(off.pronto, false);
    assert.match(off.motivo, /GEMINI_API_KEY/);
    assert.equal((await fetch(`${semChave.base}/curar`, { method: 'POST', body: '{}' })).status, 503);
  });

  test('curadoria: modelo leve, sem ferramentas, esquema JSON na API, chave no cabeçalho e nunca na URL', async () => {
    fake.next.push(() => [200, answer(JSON.stringify({ itens: [{ id: 'a', resumo3: 'r', nota0a10: 7 }] }))]);
    const res = await post('/curar', { itens: [{ id: 'a', titulo: 't' }] });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { itens: [{ id: 'a', resumo3: 'r', nota0a10: 7 }] });
    const [call] = generations();
    assert.equal(call.url, '/v1beta/models/modelo-leve:generateContent');
    assert.equal(call.key, KEY);
    assert.ok(!call.url.includes(KEY));
    assert.equal(call.body.tools, undefined);
    assert.equal(call.body.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(call.body.generationConfig.responseJsonSchema.required, ['itens']);
    const [u] = usage(res);
    assert.equal(u.modelo, 'modelo-leve');
    assert.equal(u.tipo, 'curadoria');
    assert.equal(u.ok, true);
    assert.deepEqual([u.entrada, u.saida, u.pensamento, u.ferramenta], [120, 30, 7, 50]);
  });

  test('lição: lê o link (url_context) sem Busca Google; esquema recusado junto das ferramentas vira JSON pedido no texto', async () => {
    fake.next.push(() => [400, { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Tool use with a response mime type: application/json is unsupported' } }]);
    fake.next.push(() => [200, answer('Aqui está:\n```json\n' + JSON.stringify(LESSON) + '\n```')]);
    const res = await post('/licao', { titulo: 'Post', link: 'https://exemplo.dev/post' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).titulo, 'Lição falsa');
    const [first, second] = generations();
    assert.equal(first.url, '/v1beta/models/modelo-forte:generateContent');
    assert.deepEqual(first.body.tools, [{ url_context: {} }]);
    assert.ok(first.body.generationConfig.responseJsonSchema);
    assert.deepEqual(second.body.tools, [{ url_context: {} }]);
    assert.equal(second.body.generationConfig, undefined);
    assert.match(second.body.systemInstruction.parts[0].text, /"quiz"/);
    assert.match(second.body.contents[0].parts[0].text, /https:\/\/exemplo\.dev\/post/);
    assert.deepEqual(usage(res).map((u) => u.status), [400, 200]);

    // a recusa fica lembrada: a próxima lição já vai sem o esquema na API
    fake.requests = [];
    fake.next.push(() => [200, answer(JSON.stringify(LESSON))]);
    assert.equal((await post('/licao', { titulo: 'Outro', link: 'https://exemplo.dev/2' })).status, 200);
    assert.equal(generations().length, 1);
    assert.equal(generations()[0].body.generationConfig, undefined);
  });

  test('lição: principal sobrecarregado (503) vai direto para a reserva, sem gastar mais cota dele; a reserva tenta de novo', async () => {
    const busy = () => [503, { error: { code: 503, status: 'UNAVAILABLE', message: 'high demand', details: [{ retryDelay: '0.01s' }] } }];
    fake.next.push(busy, busy, () => [200, answer(JSON.stringify(LESSON))]);
    const res = await post('/licao', { titulo: 'Post', link: 'https://exemplo.dev/503' });
    assert.equal(res.status, 200);
    assert.deepEqual(usage(res).map((u) => [u.modelo, u.status]), [['modelo-forte', 503], ['modelo-reserva', 503], ['modelo-reserva', 200]]);
  });

  test('lição: principal que passa do tempo dele vai para a reserva; erro 400 não vai', async () => {
    fake.next.push(() => null, () => [200, answer(JSON.stringify(LESSON))]);
    const slow = await post('/licao', { titulo: 'Post', link: 'https://exemplo.dev/lento' });
    assert.equal(slow.status, 200);
    assert.deepEqual(usage(slow).map((u) => [u.modelo, u.ok]), [['modelo-forte', false], ['modelo-reserva', true]]);
    fake.requests = [];
    fake.next.push(() => [400, { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Request contains an invalid argument.' } }]);
    assert.equal((await post('/licao', { titulo: 'Post', link: 'https://exemplo.dev/400' })).status, 502);
    assert.equal(generations().length, 1);
  });

  test('429 com retryDelay curto tenta de novo; o uso registra a recusa por cota', async () => {
    fake.next.push(() => [429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '0.05s' }] } }]);
    fake.next.push(() => [200, answer(JSON.stringify({ itens: [] }))]);
    const res = await post('/curar', { itens: [{ id: 'a', titulo: 't' }] });
    assert.equal(res.status, 200);
    const [quota, ok] = usage(res);
    assert.equal(quota.cota, true);
    assert.match(quota.erro, /RESOURCE_EXHAUSTED/);
    assert.equal(ok.ok, true);
  });

  test('cota do dia esgotada (retryDelay longo): falha já, 502 com a mensagem do Gemini', async () => {
    fake.next.push(() => [429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for requests per day', details: [{ retryDelay: '3600s' }] } }]);
    const res = await post('/curar', { itens: [{ id: 'a', titulo: 't' }] });
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /requests per day/);
    assert.equal(generations().length, 1);
    assert.equal(usage(res)[0].cota, true);
  });

  test('JSON sem campo obrigatório ou resposta cortada: 502, sem quebrar o servidor', async () => {
    fake.next.push(() => [200, answer('{"outra": 1}')]);
    const missing = await post('/curar', { itens: [{ id: 'a', titulo: 't' }] });
    assert.equal(missing.status, 502);
    assert.match((await missing.json()).error, /faltam campos no JSON: itens/);
    fake.next.push(() => [200, answer('{"itens": [', { finishReason: 'MAX_TOKENS' })]);
    const cut = await post('/curar', { itens: [{ id: 'a', titulo: 't' }] });
    assert.match((await cut.json()).error, /cortada/);
  });

  test('o cliente desistiu (reinício do app): o pedido ao Gemini é cancelado', async () => {
    const ctrl = new AbortController();
    const pending = post('/curar', { itens: [{ id: 'a', titulo: 't' }] }, ctrl.signal).catch(() => 'abortado');
    await waitFor(() => generations().length === 1, { what: 'o pedido chegar ao Gemini falso' });
    const before = fake.closed;
    ctrl.abort();
    assert.equal(await pending, 'abortado');
    await waitFor(() => fake.closed > before, { what: 'o pedido ao Gemini ser cancelado', timeout: 5000 });
  });

  test('corpo grande demais: 400 sem guardar tudo, e o servidor segue de pé', async () => {
    const big = JSON.stringify({ itens: [{ id: 'a', titulo: 'x'.repeat(300 * 1024) }] });
    const res = await fetch(`${ia.base}/curar`, { method: 'POST', body: big }).catch((e) => ({ status: 'conexão cortada', e }));
    assert.ok(res.status === 400 || res.status === 'conexão cortada', String(res.status));
    assert.equal((await fetch(`${ia.base}/status`)).status, 200);
  });
});
