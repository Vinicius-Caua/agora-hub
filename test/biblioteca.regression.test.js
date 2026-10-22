/** Regressão da Biblioteca: painel de verdade contra um DevDocs falso (docset `mini`, 3 páginas). */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startPainel, waitFor } from './support/ambiente.js';

let p;
before(async () => {
  p = await startPainel({ ia: true, estudos: true });
});
after(() => p?.stop());

const docsList = async () => (await p.api('/api/biblioteca/docs')).body;

describe('/api/biblioteca: caminho fora da pasta', () => {
  test('DELETE e POST com %2E%2E, . ou slug fora do catálogo não mexem em nada', async () => {
    for (const slug of ['%2E%2E', '..', '%2e', 'a%2Fb', 'nao-existe']) {
      assert.equal((await p.api(`/api/biblioteca/docs/${slug}`, { method: 'DELETE' })).status, 404, slug);
      assert.ok([400, 404].includes((await p.api(`/api/biblioteca/docs/${slug}`, { method: 'POST' })).status), slug);
      assert.equal((await p.api(`/api/biblioteca/docs/${slug}/pagina?path=x`)).status, 404, slug);
    }
    const fs = await import('node:fs');
    const path = await import('node:path');
    assert.ok(fs.existsSync(path.join(p.env.DATA_DIR, 'biblioteca', 'indice.db')), 'a pasta da Biblioteca segue lá');
  });
});

describe('/api/biblioteca', () => {
  test('lista o catálogo e instala o docset até ficar ready', async () => {
    const antes = await docsList();
    assert.deepEqual(antes.catalogo.map((d) => d.slug), ['mini', 'laravel~5.6']);
    assert.deepEqual(antes.instalados, []);
    const res = await p.api('/api/biblioteca/docs/mini', { method: 'POST' });
    assert.equal(res.status, 202);
    await waitFor(async () => (await docsList()).instalados.some((d) => d.slug === 'mini' && d.status === 'ready'), { what: 'o docset ficar ready' });
  });

  test('a busca acha a página, com trecho marcado, e filtra por tipo', async () => {
    const { body } = await p.api('/api/biblioteca/busca?q=middleware');
    assert.equal(body.resultados.length, 1);
    const [hit] = body.resultados;
    assert.deepEqual([hit.kind, hit.ref, hit.docset, hit.titulo], ['docs', 'rotas', 'mini', 'Rotas']);
    assert.match(hit.trecho, /<mark>middleware<\/mark>/);
    assert.deepEqual((await p.api('/api/biblioteca/busca?q=middleware&tipos=radar,licoes')).body.resultados, []);
  });

  test('a página volta sanitizada, com links internos reescritos', async () => {
    const { status, type, body, headers } = await p.api('/api/biblioteca/docs/mini/pagina?path=intro%23instalacao');
    assert.match(headers.get('content-security-policy'), /^default-src 'none'; img-src data: https:; style-src 'unsafe-inline'$/);
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(status, 200);
    assert.match(type, /text\/html/);
    const html = body.toString();
    assert.ok(html.includes('Introdução ao Mini'));
    assert.ok(!/<script|alert\(1\)|onclick/i.test(html));
    assert.ok(html.includes('href="#/estudos/biblioteca?doc=mini&amp;p=rotas&amp;a=basicas"'));
    const seg = (await p.api('/api/biblioteca/docs/mini/pagina?path=seguranca')).body.toString();
    assert.ok(!/javascript:|onerror/i.test(seg));
    assert.equal((await p.api('/api/biblioteca/docs/mini/pagina?path=nada')).status, 404);
    assert.equal((await p.api('/api/biblioteca/docs/mini/pagina?path=../../x')).status, 404);
  });

  test('sintaxe de FTS e busca vazia não dão 500', async () => {
    for (const q of ['', '%22', '*', 'NEAR(', 'a%20AND', 'col%3Ax', '-', '(((']) {
      const { status, body } = await p.api(`/api/biblioteca/busca?q=${q}`);
      assert.equal(status, 200, q);
      assert.ok(Array.isArray(body.resultados));
    }
    assert.equal((await p.api('/api/biblioteca/busca')).status, 200);
  });

  test('a coleta do Radar e a lição entram na busca única', async () => {
    await p.api('/api/estudos/refresh', { method: 'POST' });
    const hit = await waitFor(async () => (await p.api('/api/biblioteca/busca?q=chipmakers&tipos=radar')).body.resultados[0], { what: 'o Radar indexado' });
    assert.equal(hit.kind, 'radar');
    const { body: feed } = await p.api('/api/estudos/feed');
    const id = feed.items[0].id;
    await p.api(`/api/estudos/licao/${id}`, { method: 'POST' });
    await waitFor(async () => (await p.api('/api/biblioteca/busca?q=teste&tipos=licoes')).body.resultados.length > 0, { what: 'a lição indexada' });
  });

  test('remover o docset tira as páginas e os resultados', async () => {
    assert.equal((await p.api('/api/biblioteca/docs/mini', { method: 'DELETE' })).status, 204);
    assert.deepEqual((await docsList()).instalados, []);
    assert.deepEqual((await p.api('/api/biblioteca/busca?q=middleware&tipos=docs')).body.resultados, []);
    assert.equal((await p.api('/api/biblioteca/docs/mini', { method: 'DELETE' })).status, 404);
  });

  test('docset que não existe no catálogo é recusado na hora (404), sem baixar nada', async () => {
    assert.equal((await p.api('/api/biblioteca/docs/naoexiste', { method: 'POST' })).status, 404);
    assert.ok(!(await docsList()).instalados.some((d) => d.slug === 'naoexiste'));
  });
});
