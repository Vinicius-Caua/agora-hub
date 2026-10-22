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

const DESKTOP = { width: 1440, height: 900 };

/** Abre o painel numa janela anônima e espera os cards aparecerem. */
async function abrir({ aba, viewport = DESKTOP } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport(viewport); // o hub (lateral + notícias + Ao vivo) é pensado para tela larga
  page.on('pageerror', (err) => (page.erros ||= []).push(err.message));
  await page.goto(p.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#sections .card');
  if (aba) {
    await page.click(`#lateral a[href="#/noticias/${aba}"]`);
    await page.waitForSelector(`#sec-${aba === 'favoritos' ? 'favoritos' : `${aba}-tecnologia`}`);
  }
  page.fechar = () => ctx.close();
  return page;
}

/** Espera o layout assentar: miniatura que falha se remove (onerror) e empurra o conteúdo. */
const settled = (page) =>
  page.waitForFunction(() => [...document.images].every((i) => i.complete));
const lateralBox = (page) =>
  page.$eval('#lateral', (e) => {
    const r = e.getBoundingClientRect();
    return { right: r.right, left: r.left, visible: getComputedStyle(e).visibility !== 'hidden' && r.width > 0 };
  });

const texts = (page, sel) => page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const countOf = (aba) => `#lateral a[href="#/noticias/${aba}"] .count`;
const NAC_COUNT = countOf('nacional');
const FAV_COUNT = countOf('favoritos');
const cardBy = (titulo) =>
  `xpath///article[contains(@class,"card")][.//h3[contains(normalize-space(.), "${titulo}")]]`;

describe('interface', { skip }, () => {
  test('abre na aba Nacional com as três seções, IDs visíveis e contagens', async () => {
    const page = await abrir();
    try {
      assert.ok(await page.$('#lateral a[href="#/noticias/nacional"][aria-current="page"]'), 'Nacional ativa');
      assert.deepEqual(await texts(page, '.section-head .uid'), ['NAC-TEC', 'NAC-GER', 'NAC-MER']);
      assert.deepEqual(await texts(page, '.section h2'), ['Tecnologia & IA', 'Geral & Política', 'Mercado']);
      const uids = await texts(page, '#sec-nacional-geral .card-top .uid');
      assert.equal(uids[0], 'NAC-GER-01');
      assert.ok(Number(await text(page, NAC_COUNT)) >= 4);
      assert.equal(await text(page, FAV_COUNT), '0');
      assert.ok(!(await texts(page, '.card-title [data-act="toggle"]')).some((t) => t.includes('A Fazenda')), 'filtrada não aparece');
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('Global: traduzido por padrão; Tradutor mostra o original e a escolha fica salva', async () => {
    const page = await abrir({ aba: 'global' });
    try {
      const sec = '#sec-global-tecnologia';
      assert.ok((await texts(page, `${sec} .card-title [data-act="toggle"]`)).includes('PT Military drones guided by AI reshape the war in Ukraine'));
      assert.ok((await texts(page, `${sec} .lang-pill`)).every((t) => t === 'EN→PT'));
      const btn = `${sec} [data-act="lang"]`;
      assert.equal(await page.$eval(btn, (b) => b.getAttribute('aria-pressed')), 'true');

      await page.click(btn);
      await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-pressed') === 'false', {}, btn);
      assert.ok((await texts(page, `${sec} .card-title [data-act="toggle"]`)).includes('Military drones guided by AI reshape the war in Ukraine'));
      assert.ok((await texts(page, `${sec} .lang-pill`)).every((t) => t === 'EN'));
      assert.ok((await texts(page, '#live-list .t')).includes('Military drones guided by AI reshape the war in Ukraine'));

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector(sec);
      assert.equal(await page.$eval(btn, (b) => b.getAttribute('aria-pressed')), 'false', 'escolha persiste');
    } finally {
      await page.fechar();
    }
  });

  test('Global: botão ao lado do título traduz só uma matéria, o leitor acompanha e o da seção zera tudo', async () => {
    const page = await abrir({ aba: 'global' });
    try {
      const sec = '#sec-global-tecnologia';
      const btn = `${sec} [data-act="lang"]`;
      const pills = () => page.$$eval(`${sec} .lang-pill`, (els) => els.map((e) => e.getAttribute('aria-pressed')));
      await page.click(btn);
      await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-pressed') === 'false', {}, btn);
      assert.ok((await pills()).every((v) => v === 'false'));

      const card = await page.waitForSelector(cardBy('Military drones guided'));
      await (await card.$('.lang-pill')).click();
      await page.waitForFunction((s) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim() === 'EN→PT'), {}, `${sec} .lang-pill`);
      assert.deepEqual((await pills()).filter((v) => v === 'true').length, 1, 'só uma matéria traduzida');
      assert.ok((await texts(page, `${sec} .card-title [data-act="toggle"]`)).includes('PT Military drones guided by AI reshape the war in Ukraine'));
      assert.equal(await page.$eval(btn, (b) => b.getAttribute('aria-pressed')), 'false', 'a seção segue no original');

      await (await (await page.waitForSelector(cardBy('PT Military drones'))).$('.card-actions [data-act="toggle"]')).click();
      await page.waitForFunction(() => {
        const ps = [...document.querySelectorAll('.reader-body p')];
        return ps.length > 0 && ps.every((p) => p.textContent.startsWith('PT '));
      });
      assert.equal(await text(page, '.reader [data-act="translate-article"]'), 'Ver no original');

      await page.click(btn);
      await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-pressed') === 'true', {}, btn);
      assert.ok((await pills()).every((v) => v === 'true'), 'seção traduzida: tudo traduzido');
      await page.click(btn);
      await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-pressed') === 'false', {}, btn);
      assert.ok((await pills()).every((v) => v === 'false'), 'seção original: escolhas individuais zeradas');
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
      await page.waitForFunction(() => document.querySelector('#lateral a[href="#/noticias/favoritos"] .count').textContent === '1');
      assert.equal(await (await fav()).evaluate((b) => b.getAttribute('aria-pressed')), 'true');
      await page.click('#lateral a[href="#/noticias/favoritos"]');
      await page.waitForSelector('#sec-favoritos .card');
      assert.deepEqual(await texts(page, '#sec-favoritos .card-top .uid'), ['FAV-01']);
      await page.click('#sec-favoritos [data-act="fav"]');
      await page.waitForFunction(() => document.querySelector('#lateral a[href="#/noticias/favoritos"] .count').textContent === '0');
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
      assert.ok(!(await texts(page, '.card-title [data-act="toggle"]')).some((t) => t.includes('Congresso discute')), 'escolha persiste');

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

  test('lateral: grupos, contagens e endereço de cada aba', async () => {
    const page = await abrir();
    try {
      assert.ok(page.url().endsWith('#/noticias/nacional'), page.url());
      const uids = await texts(page, '#lateral .uid');
      for (const uid of ['LATERAL', 'NOTICIAS', 'ESTUDOS']) assert.ok(uids.includes(uid), uid);
      assert.ok(Number(await text(page, NAC_COUNT)) >= 4);
      await page.click('#lateral a[href="#/noticias/global"]');
      await page.waitForSelector('#sec-global-tecnologia');
      assert.ok(page.url().endsWith('#/noticias/global'), page.url());
      assert.equal(await page.$('.tabs-bar'), null);
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('voltar e avançar do navegador trocam a aba', async () => {
    const page = await abrir({ aba: 'global' });
    try {
      await page.click('#lateral a[href="#/noticias/favoritos"]');
      await page.waitForSelector('#sec-favoritos');
      await page.goBack();
      await page.waitForSelector('#lateral a[href="#/noticias/global"][aria-current="page"]');
      await page.waitForSelector('#sec-global-tecnologia');
      assert.ok(page.url().endsWith('#/noticias/global'), page.url());
      await page.goForward();
      await page.waitForSelector('#lateral a[href="#/noticias/favoritos"][aria-current="page"]');
      await page.waitForSelector('#sec-favoritos');
      assert.ok(page.url().endsWith('#/noticias/favoritos'), page.url());
    } finally {
      await page.fechar();
    }
  });

  test('Radar: "Para você" ordena pelo score, "Mais recentes" pela data, e a mesma história é um card só com "também em"', async () => {
    const q = await startPainel({ estudos: true });
    const ctx = await browser.createBrowserContext();
    try {
      await waitFor(
        async () => {
          const { body } = await q.api('/api/estudos/feed');
          return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body.items.length;
        },
        { what: 'a coleta de estudos' },
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      await page.setViewport(DESKTOP);
      await page.goto(`${q.url}/#/estudos/radar`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#feira-estudos .est-card');
      // O card do "Outro Blog" (líder, peso 2) traz o "também em" e é o de drones; o do "Blog Teste" sozinho é o chipmakers.
      const ordem = () =>
        page.$$eval('#feira-estudos .est-card', (cards) =>
          cards.map((c) => (c.querySelector('.est-also') ? 'drones' : c.querySelector('.tag').textContent === 'Blog Teste' ? 'chips' : 'outro')).filter((k) => k !== 'outro'),
        );
      assert.deepEqual(await ordem(), ['chips', 'drones'], 'Para você: chipmakers pesa mais no perfil, apesar de mais antigo');
      const tambem = await page.$eval('#feira-estudos .est-also', (e) => e.textContent);
      assert.equal(tambem, 'também em: Blog Teste');
      assert.equal(await page.$$eval('#feira-estudos .est-card .est-also', (e) => e.length), 1, 'a mesma história é um card só');
      await page.click('#feira-estudos [data-aba="recentes"]');
      await page.waitForSelector('#feira-estudos [data-aba="recentes"][aria-selected="true"]');
      assert.deepEqual(await ordem(), ['drones', 'chips'], 'Mais recentes: drones (2 h) antes de chipmakers (4 h)');

      // EST-TEMAS a partir de "Para você": troca para "Mais recentes" e chega na seção do tema
      await page.click('#feira-estudos [data-aba="perfil"]');
      await page.waitForSelector('#feira-estudos [data-aba="perfil"][aria-selected="true"]');
      const alvo = await page.$eval('.est-temas a[data-act="est-jump"]', (a) => a.dataset.target);
      await page.click('.est-temas a[data-act="est-jump"]');
      await page.waitForSelector('#feira-estudos [data-aba="recentes"][aria-selected="true"]');
      await page.waitForFunction((id) => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        return r && r.top >= -2 && r.top < window.innerHeight;
      }, {}, alvo);

      // EST-FONTES rola dentro da caixa em vez de esticar a página
      const fontes = await page.$eval('.est-aside .src-list:not(.est-temas)', (ul) => { const c = getComputedStyle(ul); return { overflowY: c.overflowY, maxHeight: c.maxHeight }; });
      assert.equal(fontes.overflowY, 'auto');
      assert.equal(fontes.maxHeight, '360px');
    } finally {
      await ctx.close();
      await q.stop();
    }
  });

  test('Radar: "Usar no trampo" guarda com nota e projeto, e "Estudar isto" mostra a posição na fila', async () => {
    const q = await startPainel({ estudos: true, ia: true });
    const ctx = await browser.createBrowserContext();
    try {
      await waitFor(
        async () => {
          const { body } = await q.api('/api/estudos/feed');
          return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body.items.length;
        },
        { what: 'a coleta de estudos' },
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      await page.setViewport(DESKTOP);
      await page.goto(`${q.url}/#/estudos/radar`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#feira-estudos .est-card');
      const cards = () => page.$$eval('#feira-estudos .est-card', (c) => c.map((e) => e.dataset.id));
      const [id1, id2] = await cards();

      // Usar no trampo
      await page.click(`#est-${id1} [data-act="est-trampo"]`);
      await page.type(`#est-${id1} textarea[name="nota"]`, 'aplicar no checkout');
      await page.type(`#est-${id1} input[name="projeto"]`, 'Loja');
      await page.click(`#est-${id1} [data-act="est-trampo-save"]`);
      await page.waitForSelector(`#est-${id1} .est-trampo-nota`);
      assert.match(await text(page, `#est-${id1} .est-trampo-nota`), /aplicar no checkout/);
      assert.match(await text(page, `#est-${id1} .est-trampo-nota`), /Loja/);
      assert.equal(await page.$eval(`#est-${id1} [data-act="est-trampo"]`, (b) => b.getAttribute('aria-pressed')), 'true');
      const guardados = (await q.api('/api/estudos/guardados')).body;
      assert.equal(guardados.length, 1);
      assert.equal(guardados[0].item.id, id1);
      await page.click(`#est-${id1} [data-act="est-trampo-remove"]`);
      await page.waitForSelector(`#est-${id1} .est-trampo-nota`, { hidden: true });
      assert.deepEqual((await q.api('/api/estudos/guardados')).body, []);

      // Cancelar não guarda
      await page.click(`#est-${id1} [data-act="est-trampo"]`);
      await page.click(`#est-${id1} [data-act="est-trampo-cancel"]`);
      await page.waitForSelector(`#est-${id1} .est-trampo-form`, { hidden: true });

      // Rascunho sobrevive ao redesenho (trocar de aba e voltar redesenha a feira toda, como o poll da tradução)
      await page.click(`#est-${id1} [data-act="est-trampo"]`);
      await page.type(`#est-${id1} textarea[name="nota"]`, 'meio escrito');
      await page.type(`#est-${id1} input[name="projeto"]`, 'Proj');
      await page.click('[data-act="est-aba"][data-aba="recentes"]');
      await page.click('[data-act="est-aba"][data-aba="perfil"]');
      assert.equal(await page.$eval(`#est-${id1} textarea[name="nota"]`, (t) => t.value), 'meio escrito');
      assert.equal(await page.$eval(`#est-${id1} input[name="projeto"]`, (t) => t.value), 'Proj');
      await page.click(`#est-${id1} [data-act="est-trampo-cancel"]`);
      await page.waitForSelector(`#est-${id1} .est-trampo-form`, { hidden: true });
      await page.click(`#est-${id1} [data-act="est-trampo"]`);
      assert.equal(await page.$eval(`#est-${id1} textarea[name="nota"]`, (t) => t.value), '', 'Cancelar descarta o rascunho');
      await page.click(`#est-${id1} [data-act="est-trampo-cancel"]`);

      // Fila: ia lenta
      q.ext.ia.hold();
      await page.click(`#est-${id1} [data-act="est-study"]`);
      await page.waitForSelector(`#est-${id1} .est-queue`);
      assert.match(await text(page, `#est-${id1} .est-queue`), /Gerando/);
      await page.click(`#est-${id2} [data-act="est-study"]`);
      await page.waitForSelector(`#est-${id2} .est-queue`);
      assert.match(await text(page, `#est-${id2} .est-queue`), /Na fila.*posição 1/);
      q.ext.ia.release();
      await page.waitForSelector(`#est-${id2} .les-title`, { timeout: 20000 });
      assert.match(await text(page, `#est-${id2} .les-title`), /^Lição:/);
      await page.waitForSelector(`#est-${id1} .les-title`);
    } finally {
      await ctx.close();
      await q.stop();
    }
  });

  test('Feira de Estudos: Radar e esconde o que é das notícias', async () => {
    const page = await abrir();
    try {
      await page.click('#lateral a[href="#/estudos/radar"]');
      await page.waitForSelector('#feira-estudos:not([hidden])');
      const visivel = (sel) => page.$eval(sel, (e) => e.offsetParent !== null);
      assert.equal(await visivel('#feira-estudos'), true);
      await page.waitForSelector('#feira-estudos .est-head'); // carregou (sem fontes de estudo no teste: seções vazias)
      assert.match(await text(page, '#feira-estudos'), /EST-RADAR/);
      assert.equal(await page.$eval('#feira-estudos .est-tab[aria-selected="true"]', (e) => e.textContent), 'Para você');
      await page.click('#feira-estudos [data-aba="recentes"]');
      await page.waitForSelector('#feira-estudos [data-aba="recentes"][aria-selected="true"]');
      assert.match(await text(page, '#feira-estudos'), /EST-PHP/);
      assert.equal(await page.evaluate(() => localStorage.getItem('feira:radar-aba')), 'recentes', 'aba lembrada nas preferências');
      assert.ok(page.url().endsWith('#/estudos/radar'), page.url());
      for (const sel of ['#feira-noticias', '#btn-refresh', '#dateline', '#conn']) assert.equal(await visivel(sel), false, sel);
      for (const sel of ['#btn-ids', '#btn-theme']) assert.equal(await visivel(sel), true, sel);
      assert.ok(await page.$('#lateral a[href="#/estudos/radar"][aria-current="page"]'));
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('endereço antigo #/estudos/em-alta cai no Radar', async () => {
    const page = await abrir();
    try {
      await page.goto(`${p.url}/#/estudos/em-alta`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#feira-estudos:not([hidden]) .est-head');
      await page.waitForFunction(() => location.hash === '#/estudos/radar');
      assert.ok(await page.$('#lateral a[href="#/estudos/radar"][aria-current="page"]'));
      assert.match(await text(page, '#feira-estudos'), /EST-RADAR/);
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('ida e volta para Estudos preserva busca e leitor, sem recarregar', async () => {
    const page = await abrir();
    try {
      await page.evaluate(() => (window.__marca = 1));
      await page.type('#f-q', 'regulacao');
      await page.waitForFunction(() => document.querySelector('#sections mark')); // busca (com atraso) já aplicada
      const card = await page.waitForSelector(cardBy('Congresso discute'));
      await (await card.$('.card-actions [data-act="toggle"]')).click();
      await page.waitForSelector('.reader .reader-body p'); // matéria carregada: o card não muda mais sozinho
      await page.evaluate(() => {
        document.querySelector('.reader').__marca = 1;
        document.querySelector('#sections .card').__marca = 1;
      });

      await page.click('#lateral a[href="#/estudos/radar"]');
      await page.waitForSelector('#feira-noticias[hidden]');
      await page.click('#lateral a[href="#/noticias/nacional"]');
      await page.waitForSelector('#feira-noticias:not([hidden])');
      assert.equal(await page.evaluate(() => window.__marca), 1, 'sem recarregar');
      assert.equal(await page.$eval('#f-q', (i) => i.value), 'regulacao');
      assert.ok(await page.$('.reader'), 'leitor continua aberto');
      assert.equal(await page.evaluate(() => document.querySelector('.reader').__marca), 1, 'mesmo nó do leitor, sem redesenhar');
      assert.equal(await page.evaluate(() => document.querySelector('#sections .card').__marca), 1, 'mesmo nó do card, sem redesenhar');

      const id = await page.$eval('#live-list .live-item', (li) => li.dataset.id);
      const { items } = (await p.api('/api/feed')).body;
      const regiao = items.find((i) => i.id === id).regiao;
      await page.click('#live-list .live-item');
      await page.waitForFunction((r) => location.hash === `#/noticias/${r}`, {}, regiao);
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('ida e volta para Estudos devolve a rolagem das notícias (lateral e voltar)', async () => {
    const page = await abrir();
    try {
      await settled(page);
      await page.$eval('#sections', (e) => (e.style.minHeight = '5000px')); // página alta o bastante para rolar
      const rolar = async (y) => {
        await page.evaluate((v) => scrollTo(0, v), y);
        await page.waitForFunction((v) => Math.abs(scrollY - v) <= 1, {}, y);
      };
      const perto = (y) => page.waitForFunction((v) => Math.abs(scrollY - v) <= 4, { timeout: 2000 }, y).then(() => true, () => false);

      await rolar(1500);
      await page.click('#lateral a[href="#/estudos/radar"]');
      await page.waitForSelector('#feira-noticias[hidden]');
      await page.click('#lateral a[href="#/noticias/nacional"]');
      await page.waitForSelector('#feira-noticias:not([hidden])');
      assert.ok(await perto(1500), `pela lateral: scrollY ${await page.evaluate(() => scrollY)}`);

      await rolar(2200);
      await page.click('#lateral a[href="#/estudos/radar"]');
      await page.waitForSelector('#feira-noticias[hidden]');
      await page.goBack();
      await page.waitForSelector('#feira-noticias:not([hidden])');
      assert.ok(page.url().endsWith('#/noticias/nacional'), page.url());
      assert.ok(await perto(2200), `pelo voltar: scrollY ${await page.evaluate(() => scrollY)}`);
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('aba salva e endereço sobrevivem ao F5', async () => {
    const page = await abrir({ aba: 'favoritos' });
    try {
      assert.ok(page.url().endsWith('#/noticias/favoritos'), page.url());
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#lateral a[href="#/noticias/favoritos"][aria-current="page"]');
      await page.waitForSelector('#sec-favoritos');
      await page.goto(`${p.url}/#/rota-que-nao-existe`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => location.hash === '#/noticias/favoritos');
      await page.waitForSelector('#sec-favoritos');
    } finally {
      await page.fechar();
    }
  });

  test('a lateral mantém o foco do teclado ao navegar', async () => {
    const page = await abrir();
    try {
      const global = '#lateral a[href="#/noticias/global"]';
      await page.focus(global);
      await page.keyboard.press('Enter');
      await page.waitForSelector('#sec-global-tecnologia');
      await page.waitForSelector(`${global}[aria-current="page"]`);
      assert.equal(await page.evaluate((s) => document.activeElement === document.querySelector(s), global), true);
    } finally {
      await page.fechar();
    }
  });

  test('1920 px: cards não ficam mais estreitos que antes', async () => {
    const page = await abrir({ viewport: { width: 1920, height: 1080 } });
    try {
      assert.ok((await page.$eval('#sections', (e) => e.getBoundingClientRect().width)) >= 904);
      assert.equal((await lateralBox(page)).visible, true);
      assert.equal(await page.$eval('#btn-menu', (e) => e.offsetParent === null), true);
      const wrapOf = (sel) => page.$eval(sel, (e) => e.scrollWidth <= e.clientWidth);
      assert.equal(await wrapOf('#lateral .side-group'), true);
      // título "FEIRA DE NOTÍCIAS" e o ID ficam numa linha só
      const head = await page.$eval('#lateral .side-head', (h) => h.getBoundingClientRect().height);
      assert.ok(head < 30, String(head));
    } finally {
      await page.fechar();
    }
  });

  test('tela estreita: lateral vira gaveta pelo ☰', async () => {
    const page = await abrir({ viewport: { width: 900, height: 900 } });
    try {
      await settled(page);
      assert.ok((await lateralBox(page)).right <= 0);
      const menu = await page.waitForSelector('#btn-menu');
      await menu.click();
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right > 100);
      assert.equal(await page.$eval('#btn-menu', (e) => e.getAttribute('aria-expanded')), 'true');
      assert.equal((await lateralBox(page)).visible, true);
      // Esc fecha
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right <= 0);
      assert.equal(await page.$eval('#btn-menu', (e) => e.getAttribute('aria-expanded')), 'false');
      // backdrop fecha
      await (await page.$('#btn-menu')).click();
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right > 100);
      await page.mouse.click(880, 450);
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right <= 0);
      // navegar fecha
      await (await page.$('#btn-menu')).click();
      const global = await page.waitForSelector('#lateral a[href="#/noticias/global"]', { visible: true });
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right > 100);
      await global.click();
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right <= 0);
      assert.ok(page.url().endsWith('#/noticias/global'), page.url());
      assert.equal(await page.$eval('#btn-menu', (e) => e.getAttribute('aria-expanded')), 'false');
      assert.deepEqual(page.erros || [], []);
    } finally {
      await page.fechar();
    }
  });

  test('tela estreita: ☰ continua no topo da tela depois de rolar', async () => {
    const page = await abrir({ viewport: { width: 900, height: 900 } });
    try {
      await settled(page);
      await page.$eval('#sections', (e) => (e.style.minHeight = '5000px'));
      await page.evaluate(() => scrollTo(0, 2000));
      await page.waitForFunction(() => scrollY === 2000);
      const naTela = await page.$eval('#btn-menu', (b) => {
        const r = b.getBoundingClientRect();
        const alvo = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.top >= 0 && r.bottom <= innerHeight && b.contains(alvo);
      });
      assert.equal(naTela, true, '☰ visível e sem nada por cima');
      await page.click('#btn-menu');
      await page.waitForFunction(() => document.querySelector('#lateral').getBoundingClientRect().right > 100);
      assert.equal(await page.$eval('#btn-menu', (e) => e.getAttribute('aria-expanded')), 'true');
      assert.equal(await page.evaluate(() => scrollY), 2000, 'abrir a gaveta não rola a página');
    } finally {
      await page.fechar();
    }
  });
});
