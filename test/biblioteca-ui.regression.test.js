/** Regressão da tela Biblioteca no Chrome headless: busca, leitor, Guardados e Fontes contra o DevDocs falso. */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { chromePath, startPainel, waitFor } from './support/ambiente.js';

let p;
let browser;
before(async () => {
  p = await startPainel({ ia: true, estudos: true });
  browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });
  await p.api('/api/biblioteca/docs/mini', { method: 'POST' });
  await waitFor(async () => (await p.api('/api/biblioteca/docs')).body.instalados.some((d) => d.slug === 'mini' && d.status === 'ready'), { what: 'o docset ficar ready' });
  await waitFor(
    async () => {
      const { body } = await p.api('/api/estudos/feed');
      return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body.items.length;
    },
    { what: 'a coleta de estudos' },
  );
  // O curador tem relógio próprio (uma volta logo após a 1ª coleta): espera ela antes de um teste mudar o modo do `ia` falso.
  await waitFor(async () => (await p.api('/api/estudos/feed')).body.items.some((i) => i.resumo3), { what: 'a curadoria inicial' });
});
after(async () => {
  await browser?.close();
  await p?.stop();
});

async function abrir(hash = '#/estudos/biblioteca', pronto = '#bib-busca') {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', (err) => (page.erros ||= []).push(err.message));
  await page.goto(`${p.url}/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(`#feira-estudos ${pronto}`);
  page.fechar = () => ctx.close();
  return page;
}
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());

describe('Biblioteca na tela', () => {
  test('busca "eager" acha a página da doc e abre no leitor; link interno navega sem redesenhar a feira', async () => {
    const page = await abrir();
    try {
      assert.match(await text(page, '#feira-estudos'), /EST-BIB-BUSCA/);
      assert.match(await text(page, '#bib-resultados'), /Digite|buscar/i, 'dica na busca vazia');
      await page.type('#bib-q', 'eager');
      await page.waitForSelector('#bib-resultados .bib-hit');
      assert.match(await text(page, '#bib-resultados .bib-group-head'), /Documentação.*1/);
      assert.equal(await page.$eval('#bib-resultados .bib-hit mark', (e) => e.textContent.toLowerCase()), 'eager');
      await page.click('#bib-resultados .bib-hit a');
      await page.waitForSelector('#bib-leitor .bib-doc h1');
      assert.equal(await text(page, '#bib-leitor .bib-doc h1'), 'Rotas');
      assert.match(page.url(), /#\/estudos\/biblioteca\?doc=mini&p=rotas/);
      assert.match(await text(page, '#bib-leitor'), /EST-BIB-LEITOR/);

      // link interno: abre a introdução pelo endereço e clica em "rotas"
      await page.evaluate(() => (location.hash = '#/estudos/biblioteca?doc=mini&p=intro'));
      await page.waitForFunction(() => document.querySelector('#bib-leitor .bib-doc h1')?.textContent === 'Introdução ao Mini');
      await page.$eval('#bib-q', (e) => (e.dataset.marca = 'x'));
      await page.click('#bib-leitor .bib-doc a');
      await page.waitForFunction(() => document.querySelector('#bib-leitor .bib-doc h1')?.textContent === 'Rotas');
      assert.equal(await page.$eval('#bib-q', (e) => e.dataset.marca), 'x', 'a feira não foi redesenhada');
      assert.match(page.url(), /p=rotas&a=basicas/);
      assert.ok(await page.$('#lateral a[href="#/estudos/biblioteca"][aria-current="page"]'));
      assert.equal(page.erros, undefined);
    } finally {
      await page.fechar();
    }
  });

  test('o endereço com ?doc=&p= abre o leitor direto, e página inexistente mostra erro', async () => {
    const page = await abrir('#/estudos/biblioteca?doc=mini&p=rotas');
    try {
      await page.waitForSelector('#bib-leitor .bib-doc h1');
      await page.evaluate(() => (location.hash = '#/estudos/biblioteca?doc=mini&p=nada'));
      await page.waitForSelector('#bib-leitor .bib-erro');
    } finally {
      await page.fechar();
    }
  });

  test('Documentação lista instalados com status e o catálogo com Baixar', async () => {
    const page = await abrir();
    try {
      await page.waitForSelector('#bib-instalados .bib-docset');
      assert.match(await text(page, '#bib-instalados'), /Mini.*pronto/is);
      await page.waitForSelector('#bib-catalogo [data-act="bib-install"]');
      assert.match(await text(page, '#bib-catalogo'), /Laravel/);
      assert.equal(await page.$('#bib-catalogo [data-act="bib-install"][data-slug="mini"]'), null, 'instalado não tem Baixar');
    } finally {
      await page.fechar();
    }
  });

  test('Guardados lista o item guardado no Radar, e Fontes lista as fontes com status', async () => {
    const { body: feed } = await p.api('/api/estudos/feed');
    const id = feed.items[0].id;
    const saved = (await p.api(`/api/estudos/guardados/${id}`, { method: 'PUT', body: JSON.stringify({ nota: 'usar no checkout', projeto: 'Loja' }) })).body;
    const page = await abrir();
    try {
      await page.waitForSelector('#bib-guardados .bib-guardado');
      assert.match(await text(page, '#bib-guardados'), /usar no checkout.*Loja/s);
      assert.match(saved.item.link, /^https?:\/\//);
      assert.equal(await page.$eval('#bib-guardados .bib-guardado a', (a) => a.getAttribute('href')), saved.item.link, 'o guardado abre o link do item');
      await page.waitForSelector('#bib-fontes tbody tr');
      assert.equal(await page.$$eval('#bib-fontes tbody tr', (r) => r.length), feed.meta.fontes.length);
      assert.match(await text(page, '#bib-fontes'), /EST-BIB-FONTES/);
      assert.match(await text(page, '#bib-fontes tbody tr'), /itens/);
      await page.click('#bib-guardados [data-act="bib-desguardar"]');
      await page.waitForSelector('#bib-guardados .bib-guardado', { hidden: true });
      assert.deepEqual((await p.api('/api/estudos/guardados')).body, []);
    } finally {
      await page.fechar();
    }
  });
  test('Fontes: Procurar fontes novas mostra a sugestão do Claude; o erro fica no controle; Aprovar põe a fonte na tabela', async () => {
    const antes = (await p.api('/api/estudos/feed')).body.meta.fontes.length;
    const page = await abrir();
    try {
      await page.waitForSelector('#bib-fontes tbody tr');
      p.ext.ia.modo = 'erro';
      await page.click('#bib-fontes [data-act="bib-fonte-buscar"]');
      await page.waitForSelector('#bib-fontes .bib-sugeridas [role="alert"]');
      assert.match(await text(page, '#bib-fontes .bib-sugeridas [role="alert"]'), /tempo esgotado/);
      assert.equal(await page.$$eval('[role="alert"]', (e) => e.length), 1, 'o erro aparece só no controle de fontes');
      p.ext.ia.modo = 'ok';
      await page.click('#bib-fontes [data-act="bib-fonte-buscar"]');
      await page.waitForSelector('#bib-fontes .bib-sugerida');
      assert.match(await text(page, '#bib-fontes .bib-sugerida'), /Blog Hexagonal.*arquitetura.*engenharia.*Ports and adapters/s);
      assert.equal(await page.$('#bib-fontes .bib-sugeridas [role="alert"]'), null);
      await page.click('#bib-fontes [data-act="bib-fonte-aprovar"]');
      await page.waitForSelector('#bib-fontes .bib-sugerida', { hidden: true });
      await waitFor(async () => (await page.$$eval('#bib-fontes tbody tr', (r) => r.length)) === antes + 1, { what: 'a fonte aprovada na tabela' });
      assert.match(await text(page, '#bib-fontes tbody'), /Blog Hexagonal/);
    } finally {
      await page.fechar();
    }
  });

  test('Radar: o card mostra o resumo do Claude com o selo', async () => {
    const page = await abrir('#/estudos/radar', '.est-card');
    try {
      await page.waitForSelector('.est-card .est-resumo3');
      assert.match(await text(page, '.est-card .est-resumo3'), /^Resumo do Claude\s*Resumo do Claude: /);
    } finally {
      await page.fechar();
    }
  });
});
