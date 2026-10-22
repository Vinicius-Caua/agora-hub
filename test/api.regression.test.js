/**
 * Regressão da API: sobe o painel de verdade contra um "mundo externo" falso e confere
 * o contrato de cada rota. Não importa nada de src/, então vale para qualquer refatoração.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startPainel, waitFor } from './support/ambiente.js';

let p;
const byTitle = (items, start) => items.find((i) => i.title.startsWith(start));

before(async () => {
  p = await startPainel();
});
after(() => p?.stop());

describe('coleta e /api/feed', () => {
  test('devolve meta, itens normalizados e listas de favoritos e lidas', async () => {
    const { status, body } = await p.api('/api/feed');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ['favoritos', 'items', 'lidas', 'meta']);
    assert.ok(Array.isArray(body.favoritos));
    assert.ok(Array.isArray(body.lidas));
    for (const key of ['editionAt', 'editionDate', 'editionTime', 'lastFetchAt', 'fetching', 'liveIntervalMin', 'translator', 'now']) {
      assert.ok(key in body.meta, `meta.${key}`);
    }
    assert.equal(body.meta.editionTime, '24:00');
    assert.deepEqual(body.meta.translator, { enabled: true, ready: true, lastError: null });
    const it = byTitle(body.items, 'Congresso discute');
    for (const key of ['id', 'sourceId', 'source', 'regiao', 'idioma', 'area', 'areas', 'tags', 'title', 'summary', 'link', 'image', 'publishedAt', 'firstSeenAt']) {
      assert.ok(key in it, `item.${key}`);
    }
    assert.match(it.id, /^[a-f0-9]{16}$/);
  });

  test('lê RSS em latin1 sem estragar acentos e tira parâmetros de rastreamento do link', async () => {
    const it = byTitle((await p.api('/api/feed')).body.items, 'Congresso discute');
    assert.equal(it.title, 'Congresso discute regulação da inteligência artificial no país');
    assert.ok(!it.link.includes('utm_source'));
    assert.ok(it.image.endsWith('/img1.jpg'));
  });

  test('classifica tags e áreas cruzadas', async () => {
    const it = byTitle((await p.api('/api/feed')).body.items, 'Congresso discute');
    assert.ok(it.tags.includes('ia'));
    assert.ok(it.tags.includes('ia-politica'));
    assert.ok(it.areas.includes('geral') && it.areas.includes('tecnologia'));
    const drones = byTitle((await p.api('/api/feed')).body.items, 'Military drones');
    assert.ok(drones.tags.includes('tech-geopolitica'));
  });

  test('ordena do mais novo para o mais antigo', async () => {
    const { items } = (await p.api('/api/feed')).body;
    const dates = items.map((i) => i.publishedAt);
    assert.deepEqual(dates, [...dates].sort().reverse());
  });

  test('corta entretenimento pelos filtros e conta o corte na fonte', async () => {
    const { items } = (await p.api('/api/feed')).body;
    assert.equal(byTitle(items, '“A Fazenda”'), undefined);
    const src = (await p.api('/api/sources')).body.find((s) => s.id === 'teste-nac');
    assert.equal(src.status.blocked, 1);
  });

  test('não duplica: mesmo veículo em duas categorias e links embrulhados em redirecionamento', async () => {
    const { items } = (await p.api('/api/feed')).body;
    assert.equal(items.filter((i) => i.title.startsWith('Câmara aprova')).length, 1);
    const folha = items.filter((i) => i.title.startsWith('Mercado reage'));
    assert.equal(folha.length, 1);
    assert.match(folha[0].link, /\/artigo\/folha$/);
    assert.equal(new Set(items.map((i) => i.link)).size, items.length);
  });

  test('traduz título e resumo das notícias estrangeiras', async () => {
    const it = byTitle((await p.api('/api/feed')).body.items, 'Military drones');
    assert.equal(it.idioma, 'en');
    assert.equal(it.titlePt, 'PT Military drones guided by AI reshape the war in Ukraine');
    assert.equal(it.summaryPt, 'PT Engineers adapt commercial hardware.');
    const nac = byTitle((await p.api('/api/feed')).body.items, 'Congresso discute');
    assert.equal(nac.titlePt, undefined);
  });

  test('respeita a janela de horas pedida', async () => {
    const all = (await p.api('/api/feed?hours=72')).body.items.length;
    const recent = (await p.api('/api/feed?hours=1.5')).body.items;
    assert.ok(recent.length < all);
    assert.ok(recent.every((i) => Date.now() - Date.parse(i.publishedAt) <= 1.5 * 3600000));
  });
});

describe('/api/sources e /api/tags', () => {
  test('status por fonte, com erro na quebrada', async () => {
    const { body } = await p.api('/api/sources');
    assert.equal(body.length, 5);
    const ok = body.find((s) => s.id === 'teste-glo');
    assert.equal(ok.status.ok, true);
    assert.equal(ok.status.count, 2);
    assert.ok(Number.isFinite(ok.status.ms));
    const broken = body.find((s) => s.id === 'teste-quebrada');
    assert.equal(broken.status.ok, false);
    assert.ok(broken.status.error);
    assert.equal(broken.nome, 'Quebrada');
  });

  test('lista tags simples e combinadas', async () => {
    const { body } = await p.api('/api/tags');
    const ia = body.find((t) => t.id === 'ia');
    assert.deepEqual(Object.keys(ia).sort(), ['cor', 'id', 'nome']);
    assert.ok(body.some((t) => t.combinada === true && t.id === 'ia-politica'));
  });
});

describe('/api/refresh', () => {
  test('coleta de novo sem duplicar', async () => {
    const before = (await p.api('/api/feed')).body.items.length;
    const { status, body } = await p.api('/api/refresh', { method: 'POST' });
    assert.equal(status, 200);
    assert.equal(body.novas, 0);
    assert.ok(body.meta.lastFetchAt);
    assert.equal((await p.api('/api/feed')).body.items.length, before);
  });
});

describe('matéria completa', () => {
  test('extrai o texto em blocos e marca matérias curtas como parciais', async () => {
    const { items } = (await p.api('/api/feed')).body;
    const art = (await p.api(`/api/article/${byTitle(items, 'Congresso discute').id}`)).body;
    assert.ok(art.blocks.length >= 8);
    assert.ok(art.blocks.some((b) => b.type === 'h'));
    assert.ok(art.blocks.every((b) => ['p', 'h', 'quote', 'li'].includes(b.type) && b.text));
    assert.equal(art.partial, false);
    assert.ok(art.words > 120);
    const curta = (await p.api(`/api/article/${byTitle(items, 'Matéria com paywall').id}`)).body;
    assert.equal(curta.partial, true);
  });

  test('404 para notícia desconhecida', async () => {
    assert.equal((await p.api('/api/article/0000000000000000')).status, 404);
    assert.equal((await p.api('/api/article/0000000000000000/translate', { method: 'POST' })).status, 404);
  });

  test('tradução progressiva: parte pedida primeiro, depois o resto', async () => {
    const id = byTitle((await p.api('/api/feed')).body.items, 'Military drones').id;
    const first = (await p.api(`/api/article/${id}/translate?ate=6`, { method: 'POST' })).body;
    assert.equal(first.blocksPtPartial.length, 6);
    assert.equal(first.blocksPt, undefined);
    assert.match(first.blocksPtPartial[0].text, /^PT /);
    const full = (await p.api(`/api/article/${id}/translate?ate=999`, { method: 'POST' })).body;
    assert.equal(full.blocksPt.length, full.blocks.length);
    assert.equal(full.blocksPtPartial, undefined);
    assert.equal(full.blocksPt[3].type, full.blocks[3].type);
    // Pedido sem "ate" já traduzido volta do cache
    const again = (await p.api(`/api/article/${id}/translate`, { method: 'POST' })).body;
    assert.deepEqual(again.blocksPt, full.blocksPt);
  });
});

describe('favoritos', () => {
  test('salvar, listar com savedAt e remover', async () => {
    const id = byTitle((await p.api('/api/feed')).body.items, 'Chipmakers').id;
    assert.equal((await p.api(`/api/favorites/${id}`, { method: 'PUT' })).body.ok, true);
    const list = (await p.api('/api/favorites')).body;
    assert.equal(list.length, 1);
    assert.equal(list[0].id, id);
    assert.ok(list[0].savedAt);
    assert.deepEqual((await p.api('/api/feed')).body.favoritos, [id]);
    assert.equal((await p.api(`/api/favorites/${id}`, { method: 'DELETE' })).body.ok, true);
    assert.deepEqual((await p.api('/api/favorites')).body, []);
  });

  test('favoritar guarda o texto completo da matéria', async () => {
    const id = byTitle((await p.api('/api/feed')).body.items, 'Câmara aprova').id;
    await p.api(`/api/favorites/${id}`, { method: 'PUT' });
    await waitFor(async () => (await p.api(`/api/article/${id}`)).body.blocks?.length, { what: 'matéria salva' });
    await p.api(`/api/favorites/${id}`, { method: 'DELETE' });
  });

  test('404 ao favoritar notícia desconhecida', async () => {
    assert.equal((await p.api('/api/favorites/0000000000000000', { method: 'PUT' })).status, 404);
  });
});

describe('lidas', () => {
  test('marca várias, ignora desconhecidas, lista no feed e desmarca', async () => {
    const { items } = (await p.api('/api/feed')).body;
    const ids = [byTitle(items, 'Chipmakers').id, byTitle(items, 'Câmara aprova').id];
    const res = await p.api('/api/reads', { method: 'PUT', body: JSON.stringify({ ids: [...ids, '0000000000000000', ids[0]] }) });
    assert.deepEqual(res.body, { marcadas: 2 });
    assert.deepEqual((await p.api('/api/feed')).body.lidas.sort(), [...ids].sort());
    for (const id of ids) assert.equal((await p.api(`/api/reads/${id}`, { method: 'DELETE' })).body.ok, true);
    assert.deepEqual((await p.api('/api/feed')).body.lidas, []);
  });

  test('400 sem lista de ids', async () => {
    assert.equal((await p.api('/api/reads', { method: 'PUT', body: '{}' })).status, 400);
  });
});

describe('cotações', () => {
  test('preço, variação sobre o pregão anterior e direção; símbolo quebrado vem com erro', async () => {
    const { status, body } = await p.api('/api/quotes');
    assert.equal(status, 200);
    assert.deepEqual(body.map((q) => q.id), ['ibov', 'dolar', 'quebrada']);
    const [ibov, dolar, quebrada] = body;
    assert.equal(ibov.price, 130000);
    assert.equal(ibov.casas, 0);
    assert.equal(ibov.previousClose, 128700, 'antes do pregão usa o fechamento da véspera, não o chartPreviousClose');
    assert.equal(ibov.direction, 1);
    assert.ok(Math.abs(ibov.changePct - 1.0101) < 0.001);
    assert.equal(dolar.direction, -1);
    assert.equal(dolar.currency, 'BRL');
    assert.equal(dolar.time, new Date(1792674000 * 1000).toISOString());
    assert.match(quebrada.error, /HTTP 404/);
  });
});

describe('voz local', () => {
  test('lista as vozes do Piper', async () => {
    const { body } = await p.api('/api/voz/vozes');
    assert.deepEqual(body.map((v) => v.id), ['pt_BR-faber-medium', 'en_US-lessac-medium']);
  });

  test('repassa o pedido de fala e devolve o áudio', async () => {
    const pedido = { texto: 'Olá', voz: 'pt_BR-faber-medium', velocidade: 1.5 };
    const res = await p.api('/api/voz/falar', { method: 'POST', body: JSON.stringify(pedido) });
    assert.equal(res.status, 200);
    assert.match(res.type, /audio\/wav/);
    assert.equal(res.body.subarray(0, 4).toString(), 'RIFF');
    assert.deepEqual(p.ext.calls.falar.at(-1), pedido);
  });
});

describe('tempo real e arquivos', () => {
  test('SSE manda o status logo ao conectar', async () => {
    const ctrl = new AbortController();
    const res = await fetch(`${p.url}/api/stream`, { signal: ctrl.signal });
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    ctrl.abort();
    assert.match(text, /^event: status\ndata: \{/);
    assert.ok(JSON.parse(text.split('data: ')[1]).editionTime);
  });

  test('serve o painel e o service worker sem cache', async () => {
    const index = await p.api('/');
    assert.equal(index.status, 200);
    assert.match(index.body.toString(), /Ágora/);
    const sw = await p.api('/sw.js');
    assert.equal(sw.headers.get('cache-control'), 'no-cache');
    const manifest = await p.api('/manifest.webmanifest');
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.name, 'Ágora');
  });
});

describe('Radar (Feira de Estudos)', () => {
  test('feed traz score pelo perfil e agrupa a mesma história de duas fontes (líder = fonte de maior peso)', async () => {
    const q = await startPainel({ estudos: true });
    try {
      const { items } = await waitFor(
        async () => {
          const { body } = await q.api('/api/estudos/feed');
          return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body;
        },
        { what: 'a coleta de estudos' },
      );
      const drones = items.filter((i) => /drones/i.test(i.title) && i.sourceId.startsWith('teste-est-rss'));
      assert.equal(drones.length, 2);
      assert.equal(new Set(drones.map((i) => i.grupoId)).size, 1, 'mesmo grupo');
      assert.equal(drones[0].grupoId, drones.find((i) => i.sourceId === 'teste-est-rss2').id, 'líder: fonte de peso 2');
      const chips = items.find((i) => /chipmakers/i.test(i.title) && i.sourceId === 'teste-est-rss');
      assert.ok(chips.score > drones[0].score, 'palavra de maior peso no perfil vence o grupo');
      assert.ok(drones.every((d) => d.score > 0));
      assert.ok(items.every((i) => typeof i.score === 'number' && i.grupoId));
    } finally {
      await q.stop();
    }
  });

  test('fontes Stack Exchange e CISA KEV coletam com status ok e aparecem no feed', async () => {
    const q = await startPainel({ estudos: true });
    try {
      const body = await waitFor(
        async () => {
          const { body } = await q.api('/api/estudos/feed');
          return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body;
        },
        { what: 'a coleta de estudos' },
      );
      const status = Object.fromEntries(body.meta.fontes.map((f) => [f.id, f.status.ok]));
      assert.deepEqual(status, { 'teste-est-rss': true, 'teste-est-rss2': true, 'teste-se-php': true, 'teste-se-quebrada': false, 'teste-cisa-kev': true });
      const quebrada = body.meta.fontes.find((f) => f.id === 'teste-se-quebrada');
      assert.match(quebrada.status.error, /resposta não é JSON/, 'corpo HTML não vira ok com 0 itens');
      const se = body.items.find((i) => i.sourceId === 'teste-se-php');
      assert.equal(se.title, "Best way to structure a php monolith & why it's hard?");
      assert.equal(se.area, 'php', 'tema do catálogo vira a área do item');
      const kev = body.items.find((i) => i.sourceId === 'teste-cisa-kev');
      assert.equal(kev.link, 'https://nvd.nist.gov/vuln/detail/CVE-2026-0101');
      assert.equal(kev.area, 'seguranca');
      const pedido = q.ext.calls.stackexchange[0];
      assert.equal(pedido.tagged, 'php');
      assert.ok(Number(pedido.fromdate) > 0, 'janela de 30 dias');
      const fonteKev = body.meta.fontes.find((f) => f.id === 'teste-cisa-kev');
      assert.equal(fonteKev.intervalMin, 360);
      assert.equal(fonteKev.tema, 'seguranca');
    } finally {
      await q.stop();
    }
  });
});

describe('sem serviços opcionais', () => {
  test('sem tradutor, voz e cotações o painel continua funcionando', async () => {
    const q = await startPainel({ env: { LT_URL: '', VOZ_URL: '', COTACOES_URL: '' } });
    try {
      const { body } = await q.api('/api/feed');
      assert.deepEqual(body.meta.translator, { enabled: false, ready: false, lastError: null });
      assert.equal(byTitle(body.items, 'Military drones').titlePt, undefined);
      assert.deepEqual((await q.api('/api/voz/vozes')).body, []);
      assert.deepEqual((await q.api('/api/quotes')).body, []);
      assert.equal((await q.api('/api/voz/falar', { method: 'POST', body: '{}' })).status, 503);
      const id = byTitle(body.items, 'Military drones').id;
      assert.equal((await q.api(`/api/article/${id}/translate`, { method: 'POST' })).status, 502);
    } finally {
      await q.stop();
    }
  });
});

describe('Radar: lições em fila e Usar no trampo', () => {
  const feed = (q) =>
    waitFor(
      async () => {
        const { body } = await q.api('/api/estudos/feed');
        return body.meta.fontes.every((f) => f.status) && !body.meta.fetching && body;
      },
      { what: 'a coleta de estudos' },
    );

  test('POST licao enfileira (202 com posição), dedupe por item e por história, e o resultado vai para o cache', async () => {
    const q = await startPainel({ estudos: true, ia: true });
    try {
      const { items } = await feed(q);
      const drones = items.filter((i) => /drones/i.test(i.title));
      const chips = items.find((i) => /chipmakers/i.test(i.title));
      const kev = items.find((i) => i.sourceId === 'teste-cisa-kev');
      q.ext.ia.hold();
      const post = (id) => q.api(`/api/estudos/licao/${id}`, { method: 'POST' });
      const a = await post(chips.id);
      assert.equal(a.status, 202);
      assert.deepEqual(a.body, { status: 'running', posicao: 0 });
      const b = await post(kev.id);
      assert.deepEqual(b.body, { status: 'queued', posicao: 1 });
      assert.deepEqual((await post(kev.id)).body, { status: 'queued', posicao: 1 }, 'clique duplo');
      assert.deepEqual((await post(drones[0].id)).body, { status: 'queued', posicao: 2 });
      assert.deepEqual((await post(drones[1].id)).body, { status: 'queued', posicao: 2 }, 'mesma história, outra fonte');
      const st = await q.api(`/api/estudos/licao/${kev.id}`);
      assert.equal(st.status, 200);
      assert.deepEqual(st.body, { status: 'queued', posicao: 1 });
      assert.equal((await q.api('/api/estudos/licao/inexistente', { method: 'POST' })).status, 404);
      q.ext.ia.release();
      const lesson = await waitFor(async () => (await q.api(`/api/estudos/licao/${chips.id}`)).body.licao && true, { what: 'a lição pronta' });
      assert.ok(lesson);
      const again = await post(chips.id);
      assert.equal(again.status, 200, 'do cache');
      assert.equal(again.body.licao.titulo.startsWith('Lição:'), true);
      assert.equal(q.ext.ia.calls.filter((c) => c.link === chips.link).length, 1);
    } finally {
      await q.stop();
    }
  });

  test('?refazer=1 descarta a lição guardada e gera de novo', async () => {
    const q = await startPainel({ estudos: true, ia: true });
    try {
      const { items } = await feed(q);
      const chips = items.find((i) => /chipmakers/i.test(i.title));
      const post = (qs = '') => q.api(`/api/estudos/licao/${chips.id}${qs}`, { method: 'POST' });
      await post();
      await waitFor(async () => (await q.api(`/api/estudos/licao/${chips.id}`)).body.licao && true, { what: 'a primeira lição' });
      assert.equal((await post()).status, 200, 'sem refazer: vem do cache');
      assert.equal((await post('?refazer=1')).status, 202, 'refazer: volta para a fila');
      await waitFor(async () => (await q.api(`/api/estudos/licao/${chips.id}`)).body.licao && true, { what: 'a lição nova' });
      assert.equal(q.ext.ia.calls.filter((c) => c.link === chips.link).length, 2);
    } finally {
      await q.stop();
    }
  });

  test('história pedida primeiro por uma fonte que não é o líder: o líder e a outra fonte recebem a mesma lição, gerada uma vez', async () => {
    const q = await startPainel({ estudos: true, ia: true });
    try {
      const { items } = await feed(q);
      const drones = items.filter((i) => /drones/i.test(i.title));
      const lider = drones.find((i) => i.id === i.grupoId);
      const outro = drones.find((i) => i.id !== i.grupoId);
      const post = (id) => q.api(`/api/estudos/licao/${id}`, { method: 'POST' });
      q.ext.ia.hold();
      assert.equal((await post(outro.id)).status, 202);
      assert.equal((await post(lider.id)).status, 202, 'mesma história: mesmo job');
      q.ext.ia.release();
      const get = (id) => q.api(`/api/estudos/licao/${id}`);
      await waitFor(async () => (await get(lider.id)).body.licao, { what: 'a lição do líder' });
      const a = await get(lider.id);
      const b = await get(outro.id);
      assert.equal(a.status, 200);
      assert.equal(b.status, 200);
      assert.deepEqual(a.body, b.body);
      assert.equal((await post(lider.id)).status, 200, 'do cache, sem gerar de novo');
      assert.equal(q.ext.ia.calls.length, 1);
    } finally {
      await q.stop();
    }
  });

  test('guardados: PUT guarda com nota, GET lista, DELETE remove, nota vazia é 400, item desconhecido 404', async () => {
    const q = await startPainel({ estudos: true });
    try {
      const { items } = await feed(q);
      const id = items[0].id;
      const put = (i, body) => q.api(`/api/estudos/guardados/${i}`, { method: 'PUT', body: JSON.stringify(body) });
      assert.equal((await put(id, { nota: '  ' })).status, 400);
      assert.equal((await put('nao-existe', { nota: 'x' })).status, 404);
      for (const evil of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
        assert.equal((await put(evil, { nota: 'x' })).status, 404, evil);
        assert.equal((await q.api(`/api/estudos/guardados/${evil}`, { method: 'DELETE' })).status, 404, evil);
      }
      assert.deepEqual((await q.api('/api/estudos/guardados')).body, []);
      const ok = await put(id, { nota: 'aplicar na API de pedidos', projeto: 'Pedidos' });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.nota, 'aplicar na API de pedidos');
      const list = await q.api('/api/estudos/guardados');
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0].item.id, id);
      assert.equal(list.body[0].projeto, 'Pedidos');
      assert.equal((await q.api(`/api/estudos/guardados/${id}`, { method: 'DELETE' })).status, 204);
      assert.deepEqual((await q.api('/api/estudos/guardados')).body, []);
      assert.equal((await q.api(`/api/estudos/guardados/${id}`, { method: 'DELETE' })).status, 404);
    } finally {
      await q.stop();
    }
  });

  test('o feed marca os guardados (campo guardado) para o card mostrar o estado', async () => {
    const q = await startPainel({ estudos: true });
    try {
      const { items } = await feed(q);
      await q.api(`/api/estudos/guardados/${items[0].id}`, { method: 'PUT', body: JSON.stringify({ nota: 'n' }) });
      const { body } = await q.api('/api/estudos/feed');
      assert.deepEqual(body.guardados.map((g) => g.item.id), [items[0].id]);
    } finally {
      await q.stop();
    }
  });
});

describe('pedido de outro site (CSRF)', () => {
  const post = (headers) => fetch(`${p.url}/api/reads`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ ids: [] }) });

  test('POST/PUT/DELETE em /api com Origin de outro site ou Sec-Fetch-Site cross-site é 403', async () => {
    for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'http://localhost:1' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
      const res = await post(headers);
      assert.equal(res.status, 403, JSON.stringify(headers));
    }
    assert.equal((await fetch(`${p.url}/api/estudos/guardados/x`, { method: 'DELETE', headers: { Origin: 'https://evil.example' } })).status, 403);
  });

  test('mesmo site (Origin do próprio app, same-origin) ou sem Origin passam; GET nunca é barrado', async () => {
    assert.notEqual((await post({ Origin: p.url })).status, 403);
    assert.notEqual((await post({ 'Sec-Fetch-Site': 'same-origin', Origin: p.url })).status, 403);
    assert.notEqual((await post({})).status, 403);
    assert.equal((await fetch(`${p.url}/api/feed`, { headers: { Origin: 'https://evil.example' } })).status, 200);
  });
});
