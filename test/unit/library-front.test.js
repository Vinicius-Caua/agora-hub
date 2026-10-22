/** Componentes puros da Biblioteca (rodam no Node, sem navegador). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DocReader, DocsCatalog, DocsInstalled, Fontes, Guardados, Library, SearchResults, libraryHref } from '../../public/js/components/Library.js';
import { FEIRAS } from '../../public/js/state/feiras.js';
import { Lesson } from '../../public/js/components/Lesson.js';

const base = () => ({ q: '', tipos: ['docs', 'radar', 'licoes', 'noticias'], resultados: null, buscando: false, docs: null, filtro: '', reader: null, guardados: null });

describe('Biblioteca: componentes', () => {
  test('o registro tem o subgrupo biblioteca e a view troca por sub', () => {
    const estudos = FEIRAS.find((f) => f.id === 'estudos');
    assert.ok(estudos.subgrupos.some((s) => s.id === 'biblioteca'));
    const html = estudos.view({ sub: 'biblioteca', estudos: { items: [], meta: { fontes: [] } }, biblioteca: base() });
    for (const uid of ['EST-BIB', 'EST-BIB-BUSCA', 'EST-BIB-DOCS', 'EST-BIB-GUARD', 'EST-BIB-FONTES']) assert.ok(html.includes(uid), uid);
    assert.ok(estudos.view({ sub: 'radar', estudos: { items: [], meta: { fontes: [] } } }).includes('EST-RADAR'));
  });

  test('busca vazia mostra dica; resultados agrupam por tipo com contagem e escapam o título', () => {
    assert.match(SearchResults(base()), /Digite/);
    const resultados = [
      { kind: 'docs', ref: 'rotas#a', titulo: '<b>Rotas</b>', trecho: 'use <mark>eager</mark>', docset: 'mini' },
      { kind: 'radar', ref: 'abc', titulo: 'Chips', trecho: 'x' },
      { kind: 'radar', ref: 'def', titulo: 'Drones', trecho: 'y' },
    ];
    const html = SearchResults({ ...base(), q: 'eager', resultados });
    assert.match(html, /Documentação[^<]*<[^>]*>1/);
    assert.match(html, /Radar[^<]*<[^>]*>2/);
    assert.ok(html.includes('&lt;b&gt;Rotas&lt;/b&gt;'));
    assert.ok(html.includes('<mark>eager</mark>'));
    assert.ok(html.includes('href="#/estudos/biblioteca?doc=mini&amp;p=rotas%23a"'));
    assert.match(SearchResults({ ...base(), q: 'zzz', resultados: [] }), /Nada encontrado/);
  });

  test('libraryHref codifica o caminho', () => {
    assert.equal(libraryHref('php', 'function.strlen'), '#/estudos/biblioteca?doc=php&p=function.strlen');
    assert.equal(libraryHref('a~b', 'x y#z'), '#/estudos/biblioteca?doc=a~b&p=x%20y%23z');
  });

  test('leitor: vazio fica escondido; página entra como HTML; erro e carregando', () => {
    assert.match(DocReader(base()), /hidden/);
    const ok = DocReader({ ...base(), reader: { doc: 'mini', p: 'rotas', html: '<h1>Rotas</h1>' } });
    assert.ok(ok.includes('EST-BIB-LEITOR') && ok.includes('<h1>Rotas</h1>'));
    assert.match(DocReader({ ...base(), reader: { doc: 'mini', p: 'x', error: 'Página <não> encontrada' } }), /bib-erro[^>]*>[^<]*Página &lt;não&gt;/);
    assert.match(DocReader({ ...base(), reader: { doc: 'mini', p: 'x', loading: true } }), /Carregando/);
  });

  test('docs: instalados com status e catálogo com Baixar só para o que falta, filtrado', () => {
    const docs = {
      catalogo: [
        { name: 'Mini', slug: 'mini', release: '1.0' },
        { name: 'Laravel', slug: 'laravel~5.6', version: '5.6' },
        { name: 'PHP', slug: 'php' },
      ],
      instalados: [{ slug: 'mini', status: 'indexing' }, { slug: 'php', status: 'error', error: 'falhou' }],
    };
    const inst = DocsInstalled({ ...base(), docs });
    assert.match(inst, /Mini[\s\S]*Indexando/);
    assert.match(inst, /falhou/);
    assert.ok(inst.includes('data-act="bib-remove"'));
    const cat = DocsCatalog({ ...base(), docs });
    assert.ok(cat.includes('data-slug="laravel~5.6"'));
    assert.ok(!cat.includes('data-act="bib-install" data-slug="mini"'));
    assert.ok(!DocsCatalog({ ...base(), docs, filtro: 'zzz' }).includes('data-slug='));
    assert.match(DocsCatalog({ ...base(), docs: null }), /Carregando/);
  });

  test('guardados e fontes', () => {
    // Mesmo formato da resposta de PUT /api/estudos/guardados/:id: o item do Radar tem `link` (não `url`).
    const g = [{ item: { id: 'a', title: '<i>T</i>', link: 'https://x.dev/a', source: 'S' }, nota: 'nota', projeto: 'Loja', savedAt: '2026-10-22T10:00:00Z' }];
    const html = Guardados({ ...base(), guardados: g });
    assert.ok(html.includes('href="https://x.dev/a"'), 'Guardados linka o item pelo link');
    assert.ok(html.includes('&lt;i&gt;T&lt;/i&gt;') && html.includes('Loja') && html.includes('data-id="a"'));
    assert.match(Guardados({ ...base(), guardados: [] }), /Nada guardado/);
    const fontes = [{ id: 'f', nome: 'Fonte', familia: 'reddit', tipo: 'rss', intervalMin: 60, status: { ok: true, count: 3, lastFetchAt: '2026-10-22T10:00:00Z' } }, { id: 'g', nome: 'Falha', familia: 'hn', intervalMin: 30, status: { ok: false, error: 'HTTP 500' } }];
    const f = Fontes({ meta: { fontes } });
    assert.ok(f.includes('3 itens') && f.includes('HTTP 500') && f.includes('reddit') && f.includes('60 min'));
    assert.equal((f.match(/<tr/g) || []).length, 3);
  });
});

describe('Claude no Radar e nas Fontes: componentes', () => {
  const ruim = '<img src=x onerror=alert(1)>';
  const sug = { id: 'ia-1', nome: ruim, url: 'https://x.example/f?a=1&b=2', tema: 'php', familia: '<b>f</b>', motivo: `<script>alert(1)</script>` };

  test('card do Radar mostra o resumo do Claude escapado só quando existe', async () => {
    const { StudyCard } = await import('../../public/js/components/StudiesHot.js');
    const item = { id: 'a', title: 'T', source: 'S', link: 'https://x.example/a', publishedAt: new Date().toISOString(), summary: 's', area: 'php' };
    assert.ok(!StudyCard({ item, uid: 'U', ia: { pronto: true } }).includes('Resumo do Claude'));
    const html = StudyCard({ item: { ...item, resumo3: ruim }, uid: 'U', ia: { pronto: true } });
    assert.ok(html.includes('Resumo do Claude'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;') && !html.includes(ruim));
  });

  test('Sugeridas lista com Aprovar e Recusar e escapa tudo que vem do Claude', () => {
    const html = Fontes({ meta: { fontes: [] }, ia: { pronto: true }, sugeridas: { lista: [sug] } });
    assert.ok(html.includes('Sugeridas pelo Claude'));
    for (const act of ['bib-fonte-aprovar', 'bib-fonte-recusar', 'bib-fonte-buscar']) assert.ok(html.includes(`data-act="${act}"`), act);
    assert.ok(!html.includes('<script>') && !html.includes(ruim) && !html.includes('<b>f</b>'));
    assert.ok(html.includes('href="https://x.example/f?a=1&amp;b=2"'));
  });

  test('sem IA pronta o botão fica desabilitado com a dica; o erro aparece só ali', () => {
    const off = Fontes({ meta: { fontes: [] }, ia: { pronto: false, motivo: 'IA desligada (IA_URL vazio).' }, sugeridas: { lista: [] } });
    assert.match(off, /est-disabled" title="IA desligada[^"]*"><button[^>]*disabled>Procurar fontes novas/);
    assert.ok(!off.includes('data-act="bib-fonte-buscar"'));
    const err = Fontes({ meta: { fontes: [] }, ia: { pronto: true }, sugeridas: { lista: [], erro: 'Não foi possível: <x>' } });
    assert.ok(err.includes('role="alert"') && err.includes('&lt;x&gt;'));
    assert.ok(!Fontes({ meta: { fontes: [] }, ia: { pronto: true }, sugeridas: { lista: [] } }).includes('role="alert"'));
  });
});

describe('links remotos só http(s) (safeHref)', () => {
  const evil = ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', '//evil.example/x', '', null, undefined];

  test('safeHref devolve a URL só se for http(s); o resto vira #', async () => {
    const { safeHref } = await import('../../public/js/core/html.js');
    assert.equal(safeHref('https://x.dev/a?b=1'), 'https://x.dev/a?b=1');
    assert.equal(safeHref('HTTP://x.dev'), 'HTTP://x.dev');
    for (const u of evil) assert.equal(safeHref(u), '#', String(u));
  });

  test('Card, StudyCard, Lesson, Guardados, Sugeridas e o leitor nunca põem javascript: num href', async () => {
    const { Card } = await import('../../public/js/components/Card.js');
    const { StudyCard } = await import('../../public/js/components/StudiesHot.js');
    const { Lesson } = await import('../../public/js/components/Lesson.js');
    const { Reader } = await import('../../public/js/components/Reader.js');
    const bad = 'javascript:alert(1)';
    const item = { id: 'a', title: 'T', source: 'S', link: bad, publishedAt: new Date().toISOString(), summary: 's', area: 'php' };
    const htmls = [
      Card({ item, uid: 'U', key: 'k', title: 'T', summary: '', tags: [], badge: { foreign: false }, expanded: false, fav: false, isNew: false, reader: '', highlight: (t) => t }),
      StudyCard({ item, uid: 'U', ia: { pronto: true }, also: [{ ...item, id: 'b', source: 'O' }] }),
      Lesson({ uid: 'U', entry: { licao: { titulo: 'L', nivel: 'x', fontes: [{ url: bad, titulo: 'f' }] } }, view: {} }),
      Guardados({ ...base(), guardados: [{ item, nota: 'n', projeto: '', savedAt: '2026-10-22T10:00:00Z' }] }),
      Fontes({ meta: { fontes: [] }, ia: { pronto: true }, sugeridas: { lista: [{ id: 's', nome: 'n', url: bad, tema: 't', familia: 'f', motivo: 'm' }] } }),
      Reader({ item, uid: 'U', key: 'k', article: { error: 'x' }, lang: 'pt', blocks: [], foreign: false, listenButton: '', highlight: (t) => t }),
    ];
    for (const html of htmls) assert.ok(!/href="\s*javascript:/i.test(html), html.slice(0, 300));
  });
});

describe('"Usar no trampo": rascunho', () => {
  test('o formulário mostra o rascunho (escapado) por cima do que estava guardado', async () => {
    const { StudyCard } = await import('../../public/js/components/StudiesHot.js');
    const item = { id: 'a', title: 'T', source: 'S', link: 'https://x.example/a', publishedAt: new Date().toISOString(), summary: 's', area: 'php' };
    const guardado = { nota: 'antiga', projeto: 'P0' };
    const html = StudyCard({ item, uid: 'U', ia: { pronto: true }, guardado, formOpen: true, draft: { nota: 'meio <b>escrito</b>', projeto: 'P"1' } });
    assert.ok(html.includes('meio &lt;b&gt;escrito&lt;/b&gt;</textarea>') && html.includes('value="P&quot;1"'));
    assert.ok(StudyCard({ item, uid: 'U', ia: { pronto: true }, guardado, formOpen: true }).includes('antiga</textarea>'));
  });
});

describe('Lição: quiz que faz pensar', () => {
  const pergunta = { tipo: 'bug', pergunta: 'Onde está o problema?', codigo: '<?php $x = [];', opcoes: ['A', 'B', 'C', 'D'], correta: 2, comentarios: ['erra no A', 'erra no B', 'certo no C', 'erra no D'], explicacao: 'ideia' };
  const licao = { titulo: 'L', nivel: 'intermediário', quiz: [pergunta] };

  test('mostra o tipo, o código escapado e o botão Gerar de novo', () => {
    const html = Lesson({ uid: 'U', entry: { licao }, view: { answers: {} } });
    assert.match(html, /Ache o problema/);
    assert.match(html, /&lt;\?php \$x = \[\];/);
    assert.match(html, /data-act="est-study-redo"/);
    assert.doesNotMatch(html, /erra no A/, 'comentários só depois de responder');
  });

  test('depois de responder, cada opção explica por que está certa ou onde erra', () => {
    const html = Lesson({ uid: 'U', entry: { licao }, view: { answers: { 0: 1 } } });
    for (const c of pergunta.comentarios) assert.match(html, new RegExp(c));
  });

  test('lição antiga, sem tipo, código nem comentários, continua funcionando', () => {
    const antiga = { titulo: 'L', nivel: 'x', quiz: [{ pergunta: 'P', opcoes: ['a', 'b', 'c', 'd'], correta: 0, explicacao: 'e' }] };
    const html = Lesson({ uid: 'U', entry: { licao: antiga }, view: { answers: { 0: 0 } } });
    assert.match(html, /Certo!/);
    assert.doesNotMatch(html, /les-q-tipo|les-opt-note/);
  });
});
