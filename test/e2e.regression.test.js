/**
 * Regressão da interface no Chrome headless (puppeteer-core + Chrome instalado na máquina).
 * Cada teste abre o painel numa janela anônima nova (localStorage limpo).
 * Sem Chrome disponível (ex.: dentro do Docker), os testes são pulados.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromePath, startPainel, waitFor } from './support/ambiente.js';

const CHROME = chromePath();
const skip = CHROME ? false : 'Chrome não encontrado (defina CHROME_PATH)';

let p;
let browser;

before(async () => {
  if (skip) return;
  const { default: puppeteer } = await import('puppeteer-core');
  p = await startPainel();
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
});

after(async () => {
  await browser?.close();
  await p?.stop();
});

/** Abre o painel numa janela anônima e espera os cards aparecerem. */
async function abrir({ aba } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (err) => (page.erros ||= []).push(err.message));
  await page.goto(p.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#sections .card');
  if (aba) {
    await page.click(`.tab[data-tab="${aba}"]`);
    await page.waitForSelector(`#sec-${aba === 'favoritos' ? 'favoritos' : `${aba}-tecnologia`}`);
  }
  page.fechar = () => ctx.close();
  return page;
}

const texts = (page, sel) => page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const cardBy = (titulo) =>
  `xpath///article[contains(@class,"card")][.//h3[contains(normalize-space(.), "${titulo}")]]`;

describe('interface', { skip }, () => {
  test('abre na aba Nacional com as três seções, IDs visíveis e contagens', async () => {
    const page = await abrir();
    try {
      assert.equal(await page.$eval('.tab[data-tab="nacional"]', (b) => b.getAttribute('aria-selected')), 'true');
      assert.deepEqual(await texts(page, '.section-head .uid'), ['NAC-TEC', 'NAC-GER', 'NAC-MER']);
      assert.deepEqual(await texts(page, '.section h2'), ['Tecnologia & IA', 'Geral & Política', 'Mercado']);
      const uids = await texts(page, '#sec-nacional-geral .card-top .uid');
      assert.equal(uids[0], 'NAC-GER-01');
      assert.ok(Number(await text(page, '[data-count="nacional"]')) >= 4);
      assert.equal(await text(page, '[data-count="favoritos"]'), '0');
      assert.ok(!(await texts(page, '.card-title')).some((t) => t.includes('A Fazenda')), 'filtrada não aparece');
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('Global: traduzido por padrão; Tradutor mostra o original e a escolha fica salva', async () => {
    const page = await abrir({ aba: 'global' });
    try {
      const sec = '#sec-global-tecnologia';
      assert.ok((await texts(page, `${sec} .card-title`)).includes('PT Military drones guided by AI reshape the war in Ukraine'));
      assert.ok((await texts(page, `${sec} .card-meta .lang`)).every((t) => t === 'EN→PT'));
      const btn = `${sec} [data-act="lang"]`;
      assert.equal(await page.$eval(btn, (b) => b.getAttribute('aria-pressed')), 'true');

      await page.click(btn);
      await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-pressed') === 'false', {}, btn);
      assert.ok((await texts(page, `${sec} .card-title`)).includes('Military drones guided by AI reshape the war in Ukraine'));
      assert.ok((await texts(page, `${sec} .card-meta .lang`)).every((t) => t === 'EN'));
      assert.ok((await texts(page, '#live-list .t')).includes('Military drones guided by AI reshape the war in Ukraine'));

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector(sec);
      assert.equal(await page.$eval(btn, (b) => b.getAttribute('aria-pressed')), 'false', 'escolha persiste');
    } finally {
      await page.fechar();
    }
  });

  test('busca filtra, marca o termo ignorando acento e "Limpar filtros" desfaz', async () => {
    const page = await abrir();
    try {
      assert.equal(await page.$eval('#f-clear', (b) => b.hidden), true);
      await page.type('#f-q', 'regulacao');
      // A notícia tem tag cruzada (IA × Política), então aparece em duas seções
      const unicos = () => new Set([...document.querySelectorAll('#sections .card')].map((c) => c.dataset.id)).size;
      await page.waitForFunction(`(${unicos})() === 1`);
      assert.deepEqual([...new Set(await texts(page, '#sections mark'))], ['regulação']);
      assert.equal(await page.$eval('#f-clear', (b) => b.hidden), false);
      await page.click('#f-clear');
      await page.waitForFunction(() => document.querySelectorAll('#sections .card').length > 1);
      assert.equal(await page.$eval('#f-q', (i) => i.value), '');
      assert.equal(await page.$$eval('#sections mark', (m) => m.length), 0);
    } finally {
      await page.fechar();
    }
  });

  test('chip de tag filtra as notícias', async () => {
    const page = await abrir();
    try {
      const antes = await page.$$eval('#sections .card', (c) => c.length);
      await page.click('.chip[data-tag="ia-politica"]');
      await page.waitForFunction((n) => document.querySelectorAll('#sections .card').length < n, {}, antes);
      assert.equal(await page.$eval('.chip[data-tag="ia-politica"]', (c) => c.getAttribute('aria-pressed')), 'true');
      const titulos = await texts(page, '#sections .card-title');
      assert.ok(titulos.every((t) => t.startsWith('Congresso discute')));
    } finally {
      await page.fechar();
    }
  });

  test('"Ler matéria" abre o leitor com o texto completo e "Recolher" fecha', async () => {
    const page = await abrir();
    try {
      const card = await page.waitForSelector(cardBy('Câmara aprova'));
      await (await card.$('.card-actions [data-act="toggle"]')).click();
      await page.waitForSelector('.reader .reader-body p');
      const uid = await text(page, '.reader-head .uid');
      assert.match(uid, /^NAC-GER-\d\d-LEITOR$/);
      assert.ok((await page.$$eval('.reader-body p', (ps) => ps.length)) >= 8);
      assert.ok(await page.$('.reader [data-act="listen-article"]'), 'botão Ouvir no leitor');
      await (await (await page.waitForSelector(cardBy('Câmara aprova'))).$('.card-actions [data-act="toggle"]')).click();
      await page.waitForFunction(() => !document.querySelector('.reader'));
    } finally {
      await page.fechar();
    }
  });

  test('matéria curta mostra o aviso de paywall', async () => {
    const page = await abrir();
    try {
      await (await (await page.waitForSelector(cardBy('Matéria com paywall'))).$('[data-act="toggle"]')).click();
      await page.waitForSelector('.reader .notice');
      assert.match(await text(page, '.reader .notice'), /só parte do texto/);
    } finally {
      await page.fechar();
    }
  });

  test('matéria estrangeira é traduzida no leitor e "Ver no original" volta ao inglês', async () => {
    const page = await abrir({ aba: 'global' });
    try {
      const sel = cardBy('PT Military drones');
      await (await (await page.waitForSelector(sel)).$('.card-actions [data-act="toggle"]')).click();
      await page.waitForFunction(() => {
        const ps = [...document.querySelectorAll('.reader-body p')];
        return ps.length > 0 && ps.every((p) => p.textContent.startsWith('PT '));
      });
      assert.ok(!(await page.$('.reader .notice')), 'aviso de tradução some quando termina');
      await page.click('.reader [data-act="translate-article"]');
      await page.waitForFunction(() => document.querySelector('.reader-body p')?.textContent.startsWith('Officials said'));
      assert.equal(await text(page, '.reader [data-act="translate-article"]'), 'Ver tradução');
    } finally {
      await page.fechar();
    }
  });

  test('favoritar aparece na aba Favoritos e desfavoritar remove', async () => {
    const page = await abrir();
    try {
      const fav = async () => (await page.waitForSelector(cardBy('Câmara aprova'))).$('[data-act="fav"]');
      await (await fav()).click();
      await page.waitForFunction(() => document.querySelector('[data-count="favoritos"]').textContent === '1');
      assert.equal(await (await fav()).evaluate((b) => b.getAttribute('aria-pressed')), 'true');
      await page.click('.tab[data-tab="favoritos"]');
      await page.waitForSelector('#sec-favoritos .card');
      assert.deepEqual(await texts(page, '#sec-favoritos .card-top .uid'), ['FAV-01']);
      await page.click('#sec-favoritos [data-act="fav"]');
      await page.waitForFunction(() => document.querySelector('[data-count="favoritos"]').textContent === '0');
      await page.waitForSelector('#sec-favoritos .empty');
    } finally {
      await page.fechar();
    }
  });

  test('painel Fontes mostra a saúde e a fonte com erro primeiro', async () => {
    const page = await abrir();
    try {
      assert.equal(await text(page, '#src-health'), '4/5 ok · 1 com erro');
      await page.click('#sources summary');
      const itens = await texts(page, '#src-list li');
      assert.match(itens[0], /Quebrada/);
      assert.ok(itens.some((t) => /Teste BR.*filtradas/.test(t)));
      assert.ok((await texts(page, '#f-source option')).includes('Teste Global'));
    } finally {
      await page.fechar();
    }
  });

  test('Ouvir a seção abre o PLAYER com a voz local; parar fecha', async () => {
    const page = await abrir();
    try {
      const pedidos = p.ext.calls.falar.length;
      await page.click('#sec-nacional-geral [data-act="listen-section"]');
      await page.waitForSelector('#player:not([hidden]) .player-info');
      assert.match(await text(page, '#player .player-info strong'), /Geral & Política · NAC-GER/);
      assert.match(await text(page, '#player select[data-p="voice"] option:checked'), /Faber.*local/);
      await waitFor(() => p.ext.calls.falar.length > pedidos, { what: 'pedido de fala ao Piper' });
      assert.equal(p.ext.calls.falar.at(-1).voz, 'pt_BR-faber-medium');
      assert.ok(await page.$('#sections .tts-on'), 'trecho lido destacado');
      await page.click('#player [data-p="stop"]');
      await page.waitForSelector('#player[hidden]');
      assert.equal(await page.$('.tts-on'), null);
    } finally {
      await page.fechar();
    }
  });

  test('IDs e tema alternam pelos botões do topo', async () => {
    const page = await abrir();
    try {
      await page.click('#btn-ids');
      assert.equal(await page.$eval('body', (b) => b.classList.contains('no-ids')), true);
      await page.click('#btn-theme');
      assert.equal(await page.$eval('html', (h) => h.dataset.theme), 'light');
      assert.equal(await text(page, '#theme-label'), 'Claro');
    } finally {
      await page.fechar();
    }
  });

  test('Ao vivo lista as notícias e o clique leva ao card aberto', async () => {
    const page = await abrir();
    try {
      assert.equal(await text(page, '#live-list .live-item .uid'), 'LIVE-01');
      const item = await page.waitForSelector(`xpath///li[contains(@class,"live-item")][contains(., "Mercado reage")]`);
      await item.click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.card')].some((c) => c.querySelector('.card-title').textContent.includes('Mercado reage') && c.querySelector('.reader')),
      );
    } finally {
      await page.fechar();
    }
  });

  test('Atualizar busca de novo e avisa', async () => {
    const page = await abrir();
    try {
      await page.click('#btn-refresh');
      await page.waitForSelector('.toast');
      assert.match(await text(page, '.toast'), /nenhuma notícia nova|novas notícias/);
    } finally {
      await page.fechar();
    }
  });

  test('COTACOES: carrossel com os ativos, variação colorida e o que falhou', async () => {
    const page = await abrir();
    try {
      await page.waitForSelector('#quotes-bar:not([hidden]) .quote');
      assert.deepEqual(await texts(page, '.quotes-group:not([aria-hidden]) .quote .q-name'), ['Ibovespa', 'Dólar', 'Quebrada']);
      assert.equal(await page.$$eval('.quotes-group', (g) => g.length), 2, 'lista repetida para emendar a volta');
      const anda = await page.$eval('.quotes-track', (t) => getComputedStyle(t).animationName);
      assert.equal(anda, 'ticker');
      assert.equal(await text(page, '.quote.up .q-chg'), '▲ +1,01%');
      assert.equal(await text(page, '.quote.down .q-price'), 'R$ 5,040');
      assert.equal(await text(page, '.quote.err .q-price'), '—');
      assert.equal(await text(page, '.quotes-bar .uid'), 'COTACOES');
    } finally {
      await page.fechar();
    }
  });

  test('marcar como lida, "Esconder lidas" e leitura automática ao abrir', async () => {
    // Começa do zero: outros testes abrem matérias, o que já marca como lida
    const { items } = (await p.api('/api/feed')).body;
    const ids = items.map((i) => i.id);
    await Promise.all(ids.map((id) => p.api(`/api/reads/${id}`, { method: 'DELETE' })));
    const page = await abrir();
    try {
      const congresso = cardBy('Congresso discute');
      const lerBtn = async () => (await page.waitForSelector(congresso)).$('[data-act="read"]');
      await (await lerBtn()).click();
      await page.waitForFunction(() => [...document.querySelectorAll('.card.is-read')].some((c) => c.textContent.includes('Congresso discute')));
      assert.equal(await (await lerBtn()).evaluate((b) => b.getAttribute('aria-pressed')), 'true');
      assert.ok((await texts(page, '.section-head .count')).some((t) => /não lida/.test(t)));
      await waitFor(async () => (await p.api('/api/feed')).body.lidas.length === 1, { what: 'lida salva no servidor' });

      await page.click('#f-hide-read');
      await page.waitForFunction(() => ![...document.querySelectorAll('.card-title')].some((t) => t.textContent.includes('Congresso discute')));
      assert.equal(await page.$eval('#f-hide-read', (b) => b.getAttribute('aria-pressed')), 'true');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#sections .card');
      assert.ok(!(await texts(page, '.card-title')).some((t) => t.includes('Congresso discute')), 'escolha persiste');

      // Abrir a matéria marca como lida, mas o card fica na tela nesta visita
      const camara = await page.waitForSelector(cardBy('Câmara aprova'));
      await (await camara.$('.card-actions [data-act="toggle"]')).click();
      await page.waitForSelector('.reader .reader-body p');
      await page.waitForFunction(() => [...document.querySelectorAll('.card.is-read')].some((c) => c.textContent.includes('Câmara aprova')));

      await page.click('#f-hide-read');
      await (await lerBtn()).click();
      await page.waitForFunction(() => ![...document.querySelectorAll('.card.is-read')].some((c) => c.textContent.includes('Congresso discute')));
      await waitFor(async () => (await p.api('/api/feed')).body.lidas.length === 1, { what: 'desmarcar no servidor' });

      // Primeiro clique só pede confirmação; o segundo marca
      const sec = '#sec-nacional-geral';
      const lidasAntes = (await p.api('/api/feed')).body.lidas.length;
      await page.click(`${sec} [data-act="read-section"]`);
      await page.waitForSelector(`${sec} [data-act="read-section"].confirm`);
      assert.match(await text(page, `${sec} [data-act="read-section"]`), /^Confirmar: marcar \d+ como lidas?$/);
      assert.equal((await p.api('/api/feed')).body.lidas.length, lidasAntes, 'nada marcado antes de confirmar');
      await page.click(`${sec} [data-act="read-section"]`);
      await page.waitForFunction((s) => !document.querySelector(`${s} [data-act="read-section"]`), {}, sec);
      await page.waitForSelector('.toast button');
      assert.equal(await text(page, '.toast button'), 'Desfazer');
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });
});
