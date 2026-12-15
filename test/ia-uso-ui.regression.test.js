/** Regressão do painel Uso da IA (IA-USO) e do selo IA-HOJE no Chrome headless, contra o `ia` falso. */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { chromePath, startPainel, waitFor } from './support/ambiente.js';

let p;
let browser;
before(async () => {
  p = await startPainel({ ia: true, estudos: true });
  browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });
  // a curadoria (relógio próprio, logo após a 1ª coleta) é a chamada ao `ia` falso que gera uso
  await waitFor(async () => (await p.api('/api/ia/uso')).body.hoje.total.pedidos > 0, { what: 'o uso da curadoria' });
});
after(async () => {
  await browser?.close();
  await p?.stop();
});

describe('Uso da IA na tela', () => {
  test('selo do topo leva ao painel; painel mostra hoje e mês, sem erro de página', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const erros = [];
    page.on('pageerror', (err) => erros.push(err.message));
    try {
      await page.goto(`${p.url}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#ia-chip:not([hidden])');
      assert.match(await page.$eval('#ia-chip', (e) => e.textContent), /IA: restam 20 de 20 hoje/); // principal (3.6 Flash) sem uso; a curadoria usa o leve
      await page.click('#ia-chip');
      await page.waitForSelector('#feira-ia .ia-usage table');
      assert.equal(await page.$eval('#feira-estudos, #feira-ia', () => location.hash), '#/ia');
      const html = await page.$eval('#feira-ia', (e) => e.textContent);
      for (const uid of ['IA-USO', 'IA-COTA', 'IA-HOJE', 'IA-MES']) assert.ok(html.includes(uid), uid);
      const meters = await page.$$eval('#feira-ia .ia-meter', (els) => els.map((e) => [e.getAttribute('aria-valuenow'), e.getAttribute('aria-valuemax')]));
      assert.equal(meters.length, 2, 'principal e reserva/curadoria');
      assert.deepEqual(meters[0], ['0', '20']);
      assert.equal(meters[1][1], '500');
      assert.match(html, /Reserva e Curadoria/);
      assert.match(html, /gemini-3\.5-flash-lite/);
      assert.ok(await page.$('#lateral a[href="#/ia"]'), 'link na lateral');
      assert.deepEqual(erros, []);
    } finally {
      await ctx.close();
    }
  });
});
