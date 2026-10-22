/** Partes puras do front (rodam no Node, sem navegador). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Card } from '../../public/js/components/Card.js';
import { LiveItem } from '../../public/js/components/LiveList.js';
import { QuoteItem, QuotesTicker, formatPct, formatPrice } from '../../public/js/components/Quotes.js';
import { Reader } from '../../public/js/components/Reader.js';
import { Section } from '../../public/js/components/Section.js';
import { SourceRow, sourcesHealth } from '../../public/js/components/SourcesPanel.js';
import { Sidebar } from '../../public/js/components/Sidebar.js';
import { StudiesHot, StudyCard, itemLangOf } from '../../public/js/components/StudiesHot.js';
import { FEIRAS, savedSubs, sidebarCounts } from '../../public/js/state/feiras.js';
import { TABS, currentRoute, hashQuery, initialSubs, parseRoute, routeForTab, routeHash } from '../../public/js/state/routes.js';
import { markText, matchesQuery } from '../../public/js/lib/search.js';
import { splitSentences } from '../../public/js/player/sentences.js';
import { nativeRate, playerRate } from '../../public/js/player/speed.js';
import { DEFAULT_FILTERS } from '../../public/js/state/constants.js';
import { displayTitle, passFilters, readerBlocks, sectionLists } from '../../public/js/state/selectors.js';

const plain = (t) => t;
const item = {
  id: 'abc',
  title: 'Chips rally',
  titlePt: 'Chips sobem',
  summary: 'Shares rise',
  summaryPt: 'Ações sobem',
  source: 'CNBC',
  idioma: 'en',
  regiao: 'global',
  area: 'tecnologia',
  areas: ['tecnologia'],
  tags: ['ia'],
  link: 'https://x/a',
  publishedAt: new Date().toISOString(),
};

describe('busca', () => {
  test('marca o termo ignorando acento e caixa, sem quebrar o HTML', () => {
    assert.equal(markText('Ação da Petrobras sobe', 'acao'), '<mark>Ação</mark> da Petrobras sobe');
    assert.equal(markText('Meta e META', 'meta'), '<mark>Meta</mark> e <mark>META</mark>');
    assert.equal(markText('drones com IA', 'IA drones'), '<mark>drones</mark> com <mark>IA</mark>');
    assert.equal(markText('<b>x</b> & y', 'x'), '&lt;b&gt;<mark>x</mark>&lt;/b&gt; &amp; y');
    assert.equal(markText('inteligência', 'intel gencia'), '<mark>intel</mark>i<mark>gência</mark>');
    assert.equal(markText('emoji 😀 ação', 'acao'), 'emoji 😀 <mark>ação</mark>');
    assert.equal(markText('sem busca', ''), 'sem busca');
  });

  test('matchesQuery exige todas as palavras', () => {
    assert.equal(matchesQuery('Eleição no Senado', 'eleicao senado'), true);
    assert.equal(matchesQuery('Eleição no Senado', 'eleicao camara'), false);
  });
});

describe('seletores', () => {
  test('displayTitle usa a tradução só em português e só para estrangeiras', () => {
    assert.equal(displayTitle(item, 'pt'), 'Chips sobem');
    assert.equal(displayTitle(item, 'orig'), 'Chips rally');
    assert.equal(displayTitle({ ...item, idioma: 'pt' }, 'pt'), 'Chips rally');
  });

  test('passFilters combina período, fonte, tags e busca (inclusive na tradução)', () => {
    const f = DEFAULT_FILTERS();
    assert.equal(passFilters(f, item), true);
    assert.equal(passFilters({ ...f, source: 'BBC' }, item), false);
    assert.equal(passFilters({ ...f, tags: new Set(['mercado']) }, item), false);
    assert.equal(passFilters({ ...f, q: 'acoes' }, item), true);
    assert.equal(passFilters(f, { ...item, publishedAt: '2000-01-01T00:00:00Z' }), false);
  });

  test('sectionLists separa a aba nas três áreas com UIDs', () => {
    const state = { tab: 'global', items: [item], favItems: [], filters: DEFAULT_FILTERS() };
    const secs = sectionLists(state);
    assert.deepEqual(secs.map((s) => s.uidPrefix), ['GLO-TEC', 'GLO-GER', 'GLO-MER']);
    assert.deepEqual(secs.map((s) => s.list.length), [1, 0, 0]);
  });

  test('readerBlocks completa a tradução parcial com o original', () => {
    const article = { blocks: [{ text: 'a' }, { text: 'b' }], blocksPtPartial: [{ text: 'PT a' }] };
    assert.deepEqual(readerBlocks(article, 'pt').map((b) => b.text), ['PT a', 'b']);
    assert.deepEqual(readerBlocks(article, 'orig').map((b) => b.text), ['a', 'b']);
  });
});

describe('componentes', () => {
  const card = (extra = {}) =>
    Card({
      item,
      uid: 'GLO-TEC-01',
      key: 'global-tecnologia',
      title: 'Chips sobem',
      summary: '',
      tags: [{ id: 'ia', nome: 'IA', cor: 'violeta' }],
      badge: { foreign: true, translated: true, pending: false, tag: 'EN' },
      expanded: false,
      fav: false,
      isNew: false,
      reader: '<div class="reader">R</div>',
      highlight: plain,
      ...extra,
    });

  test('Card mostra UID, tag, selo de tradução e esconde o leitor fechado', () => {
    const html = card();
    assert.match(html, /<span class="uid">GLO-TEC-01<\/span>/);
    assert.match(html, /class="tag"[^>]*>IA</);
    assert.match(html, /<\/button><button class="lang-pill" data-act="card-lang" aria-pressed="true" title="Ver no original">EN→PT</);
    assert.doesNotMatch(html, /card-meta[^]*lang-pill/);
    assert.doesNotMatch(html, /card-summary/);
    assert.doesNotMatch(html, /class="reader"/);
    assert.match(card({ expanded: true }), /class="reader"/);
    assert.match(card({ fav: true }), /Favoritado/);
    assert.match(card(), /data-act="read" aria-pressed="false"[^>]*>.*Marcar como lida/);
    assert.doesNotMatch(card(), /is-read/);
  });

  test('Card: botão de idioma ao lado do título (original, pendente e matéria em português)', () => {
    const orig = card({ badge: { foreign: true, translated: false, pending: false, tag: 'EN' } });
    assert.match(orig, /data-act="card-lang" aria-pressed="false" title="Traduzir esta matéria">EN</);
    const pendente = card({ badge: { foreign: true, translated: false, pending: true, tag: 'EN' } });
    assert.match(pendente, /aria-pressed="false" title="Tradução pendente" disabled>EN</);
    assert.doesNotMatch(card({ badge: { foreign: false, translated: false, pending: false, tag: 'PT' } }), /card-lang/);
  });

  test('Card e Ao vivo lidos ficam marcados', () => {
    const html = card({ read: true });
    assert.match(html, /class="card\s+is-read"/);
    assert.match(html, /data-act="read" aria-pressed="true"[^>]*>.*Lida</);
    const li = LiveItem({ item, index: 0, title: 'T', isNew: false, isFresh: false, isRead: true, highlight: plain });
    assert.match(li, /live-item\s+is-read/);  });

  test('Reader: carregando, erro, aviso de paywall e de tradução', () => {
    const base = { item, uid: 'U', key: 'k', lang: 'pt', foreign: true, listenButton: '', highlight: plain };
    assert.match(Reader({ ...base, article: { loading: true }, blocks: [] }), /Abrindo a matéria/);
    assert.match(Reader({ ...base, article: { error: 'HTTP 403' }, blocks: [] }), /HTTP 403\. <a/);
    const article = { blocks: [{ type: 'p', text: 'x' }], blocksPtPartial: [], words: 1, partial: true };
    const html = Reader({ ...base, article, blocks: article.blocks });
    assert.match(html, /só parte do texto/);
    assert.match(html, /Traduzindo a matéria… 0 de 1/);
    assert.match(html, /U-LEITOR/);
    assert.match(html, /data-tts="art\|k\|abc\|0"/);
  });

  test('Section: contagem, Tradutor só com estrangeiras e "Mostrar mais"', () => {
    const section = { key: 'global-tecnologia', area: 'tecnologia', title: 'Tecnologia & IA', uidPrefix: 'GLO-TEC', list: [item], emptyMsg: 'vazio' };
    const html = Section({ section, cards: 'C', rest: 9, page: 8, lang: 'pt', hasForeign: true, listenButton: 'L' });
    assert.match(html, /1 notícia</);
    assert.match(html, /data-act="lang"[^>]*aria-pressed="true"[^>]*>.*Traduzido</);
    const orig = Section({ section, cards: 'C', rest: 0, page: 8, lang: 'orig', hasForeign: true, listenButton: 'L' });
    assert.match(orig, /data-act="lang"[^>]*aria-pressed="false"[^>]*>.*Original</);
    assert.match(html, /Mostrar mais 8 de 9/);
    assert.match(html, /data-act="read-section"/);
    const lidas = Section({ section: { ...section, list: [item, item] }, cards: 'C', rest: 0, page: 8, lang: 'pt', hasForeign: true, listenButton: 'L', unread: 1 });
    assert.match(lidas, /2 notícias · 1 não lida</);
    const confirmando = Section({ section, cards: 'C', rest: 0, page: 8, lang: 'pt', hasForeign: true, listenButton: 'L', unread: 3, confirming: true });
    assert.match(confirmando, /class="btn small confirm"[^>]*data-act="read-section"[^>]*>.*Confirmar: marcar 3 como lidas/);
    const tudoLido = Section({ section, cards: 'C', rest: 0, page: 8, lang: 'pt', hasForeign: true, listenButton: 'L', unread: 0 });
    assert.doesNotMatch(tudoLido, /data-act="read-section"/);
    const vazia = Section({ section: { ...section, list: [] }, cards: '', rest: 0, page: 8, lang: 'pt', hasForeign: false, listenButton: 'L' });
    assert.match(vazia, /class="empty">vazio/);
    assert.doesNotMatch(vazia, /data-act="lang"/);
  });

  test('painel Fontes: saúde e linhas com erro/filtradas', () => {
    const sources = [
      { id: 'a', nome: 'A', status: { ok: true, count: 3, blocked: 1 } },
      { id: 'b', nome: 'B', status: { ok: false, error: 'fetch failed' } },
      { id: 'c', nome: 'C', status: null },
    ];
    assert.equal(sourcesHealth(sources), '1/3 ok · 1 com erro');
    assert.match(SourceRow(sources[0]), /3 itens · 1 filtradas/);
    assert.match(SourceRow(sources[1]), /class="err".*fetch failed/);
    assert.match(SourceRow(sources[2]), /aguardando/);
  });
});

describe('leitor em voz alta', () => {
  test('splitSentences quebra em frases e corta as longas', () => {
    assert.deepEqual(splitSentences('Olá. Tudo bem? Sim!'), ['Olá.', 'Tudo bem?', 'Sim!']);
    const longa = `${'palavra '.repeat(60)}fim.`;
    assert.ok(splitSentences(longa).every((s) => s.length <= 220));
    assert.deepEqual(splitSentences('   '), []);
  });

  test('velocidade: Piper até 1,75 e o resto pelo tocador', () => {
    assert.equal(nativeRate(3), 1.75);
    assert.equal(nativeRate(0.75), 0.75);
    assert.equal(playerRate(1), 1);
    assert.equal(playerRate(0.75), 1);
    assert.ok(Math.abs(playerRate(3) - 3 / 1.48) < 1e-9);
    assert.ok(playerRate(1.5) > 1 && playerRate(1.5) < 1.5);
  });
});

describe('cotações', () => {
  test('preço com moeda, índice sem moeda e variação com sinal', () => {
    assert.equal(formatPrice({ price: 5.0415, casas: 3, currency: 'BRL', simbolo: 'BRL=X' }), 'R$ 5,042');
    assert.equal(formatPrice({ price: 130000.4, casas: 0, currency: 'BRL', simbolo: '^BVSP' }), '130.000');
    assert.equal(formatPrice({ price: 221.97, casas: 2, currency: 'USD', simbolo: 'NVDA' }), 'US$ 221,97');
    assert.equal(formatPct(1.234), '+1,23%');
    assert.equal(formatPct(-0.5), '−0,50%');
    assert.equal(formatPct(0), '0,00%');
  });

  test('QuoteItem: alta, queda e erro', () => {
    const base = { nome: 'Ibovespa', simbolo: '^BVSP', casas: 0, price: 130000, previousClose: 128700, currency: 'BRL', time: null };
    assert.match(QuoteItem({ ...base, changePct: 1.01, direction: 1 }), /class="quote up".*▲ \+1,01%/);
    assert.match(QuoteItem({ ...base, changePct: -2, direction: -1 }), /class="quote down".*▼ −2,00%/);
    assert.match(QuoteItem({ nome: 'X', simbolo: 'X', error: 'HTTP 404' }), /class="quote err" title="X: HTTP 404".*—/);
  });

  test('carrossel repete a lista (cópia escondida do leitor de tela) e ajusta a duração', () => {
    const quotes = [{ nome: 'X', simbolo: 'X', error: 'e' }, { nome: 'Y', simbolo: 'Y', error: 'e' }];
    const html = QuotesTicker(quotes);
    assert.equal((html.match(/class="quote err"/g) || []).length, 4);
    assert.match(html, /<ul class="quotes-group" aria-hidden="true">/);
    assert.match(html, /--ticker-s: 8s/);
  });
});

describe('lidas nos seletores', () => {
  const base = () => ({ tab: 'global', filters: DEFAULT_FILTERS(), items: [item], favItems: [], readIds: new Set(['abc']), keepVisible: new Set(), hideRead: false });

  test('"Esconder lidas" tira da seção, menos as abertas nesta visita', () => {
    const tec = (state) => sectionLists(state).find((s) => s.key === 'global-tecnologia');
    assert.equal(tec(base()).list.length, 1, 'desligado: lida aparece');
    const escondendo = { ...base(), hideRead: true };
    assert.equal(tec(escondendo).list.length, 0);
    assert.match(tec(escondendo).emptyMsg, /Tudo lido/);
    escondendo.keepVisible.add('abc');
    assert.equal(tec(escondendo).list.length, 1);
  });
});

describe('rotas', () => {
  const salvo = (aba) => ({ noticias: aba });

  test('lê as rotas conhecidas', () => {
    assert.deepEqual(parseRoute('#/noticias/global', salvo('nacional')), { feira: 'noticias', sub: 'global' });
    assert.deepEqual(parseRoute('#/noticias/favoritos', salvo('nacional')), { feira: 'noticias', sub: 'favoritos' });
    assert.deepEqual(parseRoute('#/estudos', salvo('global')), { feira: 'estudos', sub: 'radar' });
    assert.deepEqual(parseRoute('#/estudos/radar', salvo('global')), { feira: 'estudos', sub: 'radar' });
  });

  test('vazio, desconhecido ou antigo cai na aba salva; aba salva inválida cai em nacional', () => {
    for (const hash of ['', '#', '#/', '#/foo', '#/noticias/xyz', '#card-abc', '#/noticias']) {
      assert.deepEqual(parseRoute(hash, salvo('global')), { feira: 'noticias', sub: 'global' }, hash);
    }
    for (const saved of ['estudos', '', undefined, 'lixo', 'constructor']) {
      assert.deepEqual(parseRoute('', salvo(saved)), { feira: 'noticias', sub: 'nacional' }, String(saved));
    }
    assert.deepEqual(parseRoute(''), { feira: 'noticias', sub: 'nacional' }, 'sem nada salvo');
  });

  test('nome herdado de Object cai na aba salva', () => {
    for (const hash of ['#/constructor', '#/__proto__', '#/toString', '#/hasOwnProperty', '#/noticias/constructor', '#/noticias/__proto__']) {
      assert.deepEqual(parseRoute(hash, salvo('global')), { feira: 'noticias', sub: 'global' }, hash);
    }
  });

  test('subgrupo inválido de Estudos cai no Radar', () => {
    assert.deepEqual(parseRoute('#/estudos/qualquer', salvo('global')), { feira: 'estudos', sub: 'radar' });
  });

  test('endereço antigo (apelido) cai no subgrupo novo, mesmo com outro salvo', () => {
    assert.deepEqual(parseRoute('#/estudos/em-alta', salvo('global')), { feira: 'estudos', sub: 'radar' });
    const comApelido = [{ id: 'x', subgrupos: [{ id: 'a' }, { id: 'b', apelidos: ['velho'] }] }];
    assert.deepEqual(parseRoute('#/x/velho', { x: 'a' }, comApelido), { feira: 'x', sub: 'b' });
  });

  test('routeHash e routeForTab são o inverso de parseRoute', () => {
    assert.equal(routeHash({ feira: 'noticias', sub: 'global' }), '#/noticias/global');
    assert.equal(routeHash({ feira: 'estudos' }), '#/estudos');
    for (const tab of TABS) assert.deepEqual(parseRoute(routeHash(routeForTab(tab)), salvo('nacional')), { feira: 'noticias', sub: tab });
    assert.deepEqual(TABS, ['nacional', 'global', 'favoritos']);
  });

  test('currentRoute lê a rota a partir do estado', () => {
    assert.deepEqual(currentRoute({ feira: 'noticias', subs: { noticias: 'global' } }), { feira: 'noticias', sub: 'global' });
    assert.deepEqual(currentRoute({ feira: 'estudos', subs: { noticias: 'global', estudos: 'radar' } }), { feira: 'estudos', sub: 'radar' });
  });

  test('preferências salvas por feira (Notícias continua em "aba")', () => {
    const lidas = [];
    const get = (key) => (lidas.push(key), 'global');
    assert.deepEqual(savedSubs(get), { noticias: 'global' });
    assert.deepEqual(lidas, ['aba']);
  });
});

/** Registro só de teste: prova que feira nova com subgrupos não exige mudar rotas nem lateral. */
const OFICINA = {
  id: 'oficina',
  nome: 'Feira de Teste',
  uid: 'TESTE',
  pref: 'oficina-sub',
  subgrupos: [
    { id: 'nacional', nome: 'Mesmo id de Notícias', count: () => 5 },
    { id: 'pratica', nome: 'Prática' },
  ],
  view: ({ sub }) => `<p>${sub}</p>`,
};
const COM_OFICINA = [...FEIRAS, OFICINA];

describe('registro de feiras genérico', () => {
  test('rota de uma feira registrada com subgrupos', () => {
    assert.deepEqual(parseRoute('#/oficina/pratica', {}, COM_OFICINA), { feira: 'oficina', sub: 'pratica' });
    assert.deepEqual(parseRoute('#/oficina/xyz', {}, COM_OFICINA), { feira: 'oficina', sub: 'nacional' }, 'inválido: primeiro subgrupo');
    assert.deepEqual(parseRoute('#/oficina', { oficina: 'pratica' }, COM_OFICINA), { feira: 'oficina', sub: 'pratica' }, 'salvo');
    assert.deepEqual(parseRoute('#/oficina', {}, FEIRAS), { feira: 'noticias', sub: 'nacional' }, 'fora do registro');
    assert.deepEqual(parseRoute('#/__proto__', {}, COM_OFICINA), { feira: 'noticias', sub: 'nacional' });
  });

  test('routeHash é o inverso de parseRoute para toda feira e subgrupo', () => {
    for (const feira of COM_OFICINA) {
      const routes = feira.subgrupos.length ? feira.subgrupos.map((s) => ({ feira: feira.id, sub: s.id })) : [{ feira: feira.id }];
      for (const route of routes) assert.deepEqual(parseRoute(routeHash(route), {}, COM_OFICINA), route, routeHash(route));
    }
    assert.equal(routeHash({ feira: 'oficina', sub: 'pratica' }), '#/oficina/pratica');
  });

  test('currentRoute e preferências seguem o registro', () => {
    const state = { feira: 'oficina', subs: { noticias: 'global', oficina: 'pratica' } };
    assert.deepEqual(currentRoute(state, COM_OFICINA), { feira: 'oficina', sub: 'pratica' });
    assert.deepEqual(savedSubs((key) => key, COM_OFICINA), { noticias: 'aba', oficina: 'oficina-sub' });
  });

  test('cada feira com subgrupos começa no salvo, senão no primeiro', () => {
    assert.deepEqual(initialSubs({ noticias: 'global', oficina: 'lixo' }, COM_OFICINA), { noticias: 'global', estudos: 'radar', oficina: 'nacional' });
    assert.deepEqual(initialSubs({ noticias: undefined }), { noticias: 'nacional', estudos: 'radar' });
  });

  test('contagens por feira não colidem entre subgrupos de mesmo id', () => {
    const state = { items: [], favIds: new Set(['a', 'b']), filters: DEFAULT_FILTERS(), readIds: new Set(), keepVisible: new Set(), hideRead: false };
    const counts = sidebarCounts(state, COM_OFICINA);
    assert.deepEqual(counts.oficina, { nacional: 5 });
    assert.equal(counts.noticias.favoritos, 2);
    assert.equal(counts.noticias.nacional, 0);
    assert.deepEqual(counts.estudos, { radar: undefined }, 'Radar sem dados ainda: sem número');
  });

  test('a lateral desenha a feira nova com hrefs de routeHash e contagens da própria feira', () => {
    const counts = { noticias: { nacional: 650 }, oficina: { nacional: 5 } };
    const html = Sidebar({ feiras: COM_OFICINA, route: { feira: 'oficina', sub: 'pratica' }, counts });
    assert.match(html, /Feira de Teste[\s\S]*TESTE/);
    assert.match(html, /href="#\/oficina\/nacional"[^>]*>Mesmo id de Notícias <span class="count">5<\/span>/);
    assert.match(html, /href="#\/noticias\/nacional"[^>]*>Nacional <span class="count">650<\/span>/);
    assert.match(html, /href="#\/oficina\/pratica"[^>]*aria-current="page"[^>]*>Prática<\/a>/, 'sem contagem: sem número');
    assert.equal((html.match(/aria-current/g) || []).length, 1);
  });

  test('a view vem do registro: Estudos monta o Radar, Notícias é HTML fixo', () => {
    const byId = Object.fromEntries(FEIRAS.map((f) => [f.id, f]));
    assert.equal(byId.estudos.view({ sub: 'radar' }), StudiesHot({ sub: 'radar' }));
    assert.match(byId.estudos.view({ sub: 'radar' }), /EST-RADAR/);
    assert.equal(byId.noticias.view, undefined);
    assert.equal(byId.noticias.pref, 'aba');
  });
});

describe('lateral', () => {
  const counts = { noticias: { nacional: 650, global: 422, favoritos: 0 } };

  test('grupos, subgrupos com contagem e IDs', () => {
    const html = Sidebar({ feiras: FEIRAS, route: { feira: 'noticias', sub: 'global' }, counts });
    assert.match(html, /<span class="uid">LATERAL<\/span>/);
    assert.match(html, /Feira de Notícias[\s\S]*NOTICIAS[\s\S]*Feira de Estudos[\s\S]*ESTUDOS/);
    assert.match(html, /href="#\/noticias\/nacional"[^>]*>Nacional <span class="count">650<\/span>/);
    assert.match(html, /href="#\/noticias\/favoritos"[^>]*>Favoritos <span class="count">0<\/span>/);
    assert.match(html, /href="#\/noticias\/global"[^>]*aria-current="page"/);
    assert.doesNotMatch(html, /href="#\/noticias\/nacional"[^>]*aria-current/);
    assert.match(html, /href="#\/estudos\/radar"[^>]*>Radar<\/a>/);
  });

  test('Estudos ativa marca o subgrupo Radar', () => {
    const html = Sidebar({ feiras: FEIRAS, route: { feira: 'estudos', sub: 'radar' }, counts });
    assert.match(html, /href="#\/estudos\/radar"[^>]*aria-current="page"/);
    assert.equal((html.match(/aria-current/g) || []).length, 1);
  });

  test('Radar: botão de idioma no card, a escolha do item vence a do tema', () => {
    const base = { item, uid: 'EST-IA-01', ia: { pronto: false }, open: false, lesson: '', fetching: false };
    assert.match(StudyCard({ ...base, lang: 'pt' }), /<\/a><button class="lang-pill" data-act="est-card-lang" aria-pressed="true"[^>]*>EN→PT</);
    assert.match(StudyCard({ ...base, lang: 'orig' }), /data-act="est-card-lang" aria-pressed="false" title="Traduzir esta matéria">EN</);
    assert.doesNotMatch(StudyCard({ ...base, item: { ...item, idioma: 'pt' }, lang: 'pt' }), /est-card-lang/);
    const estudos = { langOf: () => 'pt', overrides: new Map([['abc', 'orig']]) };
    assert.equal(itemLangOf(estudos, item), 'orig');
    assert.equal(itemLangOf({ ...estudos, overrides: new Map() }, item), 'pt');
  });

  test('Radar antes de carregar: aviso, sem botões', () => {
    const html = StudiesHot({ sub: 'radar' });
    assert.match(html, /EST-RADAR/);
    assert.doesNotMatch(html, /<button|data-act=/);
  });

  test('Radar: uma seção por tema, com nome em português, e tema desconhecido vai para Geral', () => {
    const itens = [
      { ...item, id: 's1', area: 'seguranca' },
      { ...item, id: 'd1', area: 'devops' },
      { ...item, id: 'x1', area: 'astrologia' },
    ];
    const estudos = { items: itens, meta: { fontes: [] }, ia: { pronto: false }, open: new Set(), lessons: new Map(), views: new Map(), limits: {}, aba: 'recentes' };
    const html = StudiesHot({ sub: 'radar', estudos });
    for (const nome of ['PHP', 'Arquitetura', 'IA &amp; Claude', 'Azure', 'Segurança', 'Web', 'Dados', 'DevOps', 'Carreira', 'Geral']) assert.match(html, new RegExp(`<h2>${nome}</h2>`), nome);
    for (const uid of ['EST-PHP', 'EST-ARQ', 'EST-IA', 'EST-AZ', 'EST-GER', 'EST-SEG-01', 'EST-DEVOPS-01', 'EST-GER-01']) assert.match(html, new RegExp(uid), uid);
    assert.match(html, /<h2>Radar<\/h2>/);
  });

  describe('abas do Radar', () => {
    const mk = (id, source, title, hours, score, extra = {}) => ({ ...item, id, sourceId: source, source, title, titlePt: undefined, idioma: 'pt', area: 'php', link: `https://${source}.dev/${id}`, publishedAt: new Date(Date.UTC(2026, 9, 22, 12 - hours)).toISOString(), score, grupoId: id, ...extra });
    const items = [
      mk('novo', 'Blog A', 'Notícia nova sem peso', 1, 0.5),
      mk('quente', 'Blog B', 'Laravel quente de ontem', 20, 9),
      mk('lider', 'Blog C', 'Mesma história', 5, 4),
      mk('irmao1', 'Blog D', 'Mesma história outra fonte', 6, 3, { grupoId: 'lider' }),
      mk('irmao2', 'Blog E', 'Mesma história terceira fonte', 7, 3, { grupoId: 'lider' }),
    ];
    const props = (aba) => ({ items, meta: { fontes: [] }, ia: { pronto: false }, open: new Set(), lessons: new Map(), views: new Map(), limits: {}, aba });
    const order = (html) => [...html.matchAll(/class="card est-card" id="est-(\w+)"/g)].map((m) => m[1]);

    test('Para você ordena pelo score e é a aba padrão; irmãos do grupo não viram card', () => {
      assert.deepEqual(order(StudiesHot({ estudos: props('perfil') })), ['quente', 'lider', 'novo']);
      assert.deepEqual(order(StudiesHot({ estudos: props(undefined) })), ['quente', 'lider', 'novo']);
      assert.match(StudiesHot({ estudos: props('perfil') }), /EST-RADAR-01/);
    });

    test('Mais recentes ordena pela data, dentro de cada tema', () => {
      assert.deepEqual(order(StudiesHot({ estudos: props('recentes') })), ['novo', 'lider', 'quente']);
    });

    test('as duas abas aparecem, com a escolhida marcada', () => {
      const html = StudiesHot({ estudos: props('recentes') });
      assert.match(html, /data-act="est-aba" data-aba="perfil" aria-selected="false">Para você</);
      assert.match(html, /data-act="est-aba" data-aba="recentes" aria-selected="true">Mais recentes</);
    });

    test('card agrupado mostra o líder e "também em" com links; sem grupo, sem a linha', () => {
      const html = StudiesHot({ estudos: props('perfil') });
      assert.match(html, /também em: <a href="https:\/\/Blog D\.dev\/irmao1"[^>]*>Blog D<\/a>, <a href="https:\/\/Blog E\.dev\/irmao2"[^>]*>Blog E<\/a>/);
      assert.equal(html.match(/também em/g).length, 1);
    });
  });
});

describe('rotas com query (Biblioteca)', () => {
  test('ignora ?query ao ler a rota e a devolve por hashQuery', () => {
    assert.deepEqual(parseRoute('#/estudos/biblioteca?doc=php&p=function.strlen'), { feira: 'estudos', sub: 'biblioteca' });
    assert.deepEqual(parseRoute('#/estudos/radar?x=1'), { feira: 'estudos', sub: 'radar' });
    assert.deepEqual(parseRoute('#/estudos?doc=a'), { feira: 'estudos', sub: 'radar' });
    assert.equal(hashQuery('#/estudos/biblioteca?doc=php&p=function.strlen').get('p'), 'function.strlen');
    assert.equal(hashQuery('#/estudos/biblioteca').get('doc'), null);
  });
});
