import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feira-test-'));
let server;

before(async () => {
  server = http.createServer((req, res) => {
    const file = req.url.includes('nacional') ? 'nacional-latin1.xml' : 'global-atom.xml';
    const body = fs.readFileSync(path.join(here, 'fixtures', file));
    res.writeHead(200, {
      'Content-Type': file.includes('latin1') ? 'application/rss+xml; charset=ISO-8859-1' : 'application/atom+xml',
    });
    // a fixture está em UTF-8 no repositório; convertemos para latin1 para simular feeds brasileiros
    res.end(file.includes('latin1') ? Buffer.from(body.toString('utf8'), 'latin1') : body);
  });
  await new Promise((r) => server.listen(0, r));
  const { port } = server.address();
  const fontes = {
    fontes: [
      { id: 'teste-nac', nome: 'Teste BR', regiao: 'nacional', area: 'geral', idioma: 'pt', url: `http://127.0.0.1:${port}/nacional` },
      { id: 'teste-glo', nome: 'Teste Global', regiao: 'global', area: 'geral', idioma: 'en', url: `http://127.0.0.1:${port}/global` },
      { id: 'teste-quebrada', nome: 'Quebrada', regiao: 'global', area: 'geral', url: `http://127.0.0.1:1/nada` },
    ],
  };
  fs.writeFileSync(path.join(tmp, 'fontes.json'), JSON.stringify(fontes));
  process.env.FONTES_FILE = path.join(tmp, 'fontes.json');
  process.env.DATA_DIR = tmp;
  process.env.RETENTION_DAYS = '36500';
  process.env.LT_URL = '';
});

after(() => server.close());

test('stripHtml e truncate', async () => {
  const { stripHtml, truncate, normalizeLink } = await import('../src/util.js');
  assert.equal(stripHtml('<p>Olá &amp; <b>mundo</b>&#33;</p>'), 'Olá & mundo !');
  assert.ok(truncate('palavra '.repeat(100), 50).endsWith('…'));
  assert.equal(normalizeLink('https://a.com/x?utm_source=rss&id=2#top'), 'https://a.com/x?id=2');
  // A Folha embrulha o link real num redirecionamento diferente para cada feed
  const real = 'https://www1.folha.uol.com.br/tec/2026/10/a-eleicao.shtml';
  assert.equal(normalizeLink(`https://redir.folha.com.br/redir/online/tec/rss091/*${real}`), real);
  assert.equal(normalizeLink(`https://redir.folha.com.br/redir/online/mercado/rss091/*${real}`), real);
});

test('tags: siglas e nomes respeitam a caixa', async () => {
  const { classify } = await import('../src/tagger.js');
  const a = classify({ title: 'A meta fiscal e o que muda aí', area: 'geral' });
  assert.ok(!a.tags.includes('ia'));
  assert.ok(!a.tags.includes('big-tech'));
  const b = classify({ title: 'Meta lança novo modelo de IA', area: 'tecnologia' });
  assert.ok(b.tags.includes('ia') && b.tags.includes('big-tech'));
  const c = classify({ title: 'AI-guided drones change the war in Ukraine', area: 'geral' });
  assert.ok(c.tags.includes('tech-geopolitica'));
  assert.deepEqual(c.areas.sort(), ['geral', 'tecnologia']);
});

test('busca: marca o termo ignorando acento e caixa, sem quebrar o HTML', async () => {
  const { markText } = await import('../public/busca.js');
  assert.equal(markText('Ação da Petrobras sobe', 'acao'), '<mark>Ação</mark> da Petrobras sobe');
  assert.equal(markText('Meta e META', 'meta'), '<mark>Meta</mark> e <mark>META</mark>');
  assert.equal(markText('drones com IA', 'IA drones'), '<mark>drones</mark> com <mark>IA</mark>');
  assert.equal(markText('<b>x</b> & y', 'x'), '&lt;b&gt;<mark>x</mark>&lt;/b&gt; &amp; y');
  assert.equal(markText('inteligência', 'intel gencia'), '<mark>intel</mark>i<mark>gência</mark>');
  assert.equal(markText('sem busca', ''), 'sem busca');
});

test('filtro: corta entretenimento e publicidade sem pegar notícia séria', async () => {
  const { blockReason } = await import('../src/filtro.js');
  const no = (link, title = 'x') => assert.equal(blockReason({ link, title }), null, title);
  const yes = (link, title = 'x') => assert.ok(blockReason({ link, title }), title);
  yes('https://www.cnnbrasil.com.br/pop/realities/a-fazenda-lexa-rebate/', '“A Fazenda”: Lexa rebate Jottapê');
  yes('https://tecnoblog.net/achados/galaxy-watch-8/', 'Galaxy Watch 8 despenca 64%');
  yes('https://canaltech.com.br/carros/chevrolet-faz-queima/', 'Chevrolet faz queima e vende SUV');
  yes('https://exemplo.com/x', 'Quem sai do BBB hoje?');
  no('https://g1.globo.com/economia/noticia/x.ghtml', 'Fazenda prevê déficit menor em 2027');
  no('https://www1.folha.uol.com.br/mercado/x.shtml', 'A Fazenda divulgou nova meta fiscal');
  no('https://canaltech.com.br/inteligencia-artificial/x/', 'Agente de IA apaga temporada de reality show');
  no('https://www.nytimes.com/2026/10/16/us/x.html', 'State-Sponsored Hackers Hit Water Utilities');
});

test('coleta: lê RSS latin1 e Atom, deduplica e registra falhas', async () => {
  const { fetchAll } = await import('../src/fetcher.js');
  const { db } = await import('../src/store.js');
  const fresh = await fetchAll();
  assert.equal(fresh.length, 4, 'mesma matéria do mesmo veículo em outra URL conta uma vez só');
  const titles = fresh.map((i) => i.title);
  assert.ok(titles.includes('Congresso discute regulação da inteligência artificial no país'));
  const regul = fresh.find((i) => i.title.startsWith('Congresso'));
  assert.equal(regul.link, 'http://localhost/noticia-1');
  assert.equal(regul.image, 'http://localhost/img1.jpg');
  assert.ok(regul.tags.includes('ia-politica'));
  assert.ok(regul.areas.includes('tecnologia'));
  const again = await fetchAll();
  assert.equal(again.length, 0, 'segunda coleta não deve duplicar');
  assert.equal(db.data.meta.sources['teste-quebrada'].ok, false);
  assert.equal(db.data.meta.sources['teste-nac'].ok, true);
});
