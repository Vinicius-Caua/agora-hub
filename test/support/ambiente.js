/**
 * Ambiente de teste de ponta a ponta: um servidor "mundo externo" falso (feeds, matérias,
 * LibreTranslate, Piper, cotações, API do Stack Exchange e catálogo KEV da CISA) e o painel rodando de verdade (`node src/server.js`) apontado para ele.
 * Os testes de regressão só falam com o painel por HTTP/navegador, então valem para qualquer
 * organização interna do código.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const hoursAgo = (h) => new Date(Date.now() - h * 3600000);
const PARAGRAFO_PT =
  'O texto completo da matéria segue com detalhes sobre a votação, os bastidores das negociações no Congresso e o que muda para empresas e consumidores nos próximos meses.';
const PARAGRAPH_EN =
  'Officials said the new systems are being deployed along the front line, where engineers adapt commercial hardware with software that can identify targets without a human operator.';

/** Matérias servidas em /artigo/<slug>: título + parágrafos (longas o bastante para não serem "parciais"). */
const ARTIGOS = {
  regulacao: { title: 'Congresso discute regulação da IA', paragraphs: Array(8).fill(PARAGRAFO_PT) },
  eleicao: { title: 'Câmara aprova pacote', paragraphs: Array(8).fill(PARAGRAFO_PT) },
  folha: { title: 'Mercado reage a juros', paragraphs: Array(8).fill(PARAGRAFO_PT) },
  drones: { title: 'Drones and AI', paragraphs: Array(14).fill(PARAGRAPH_EN) },
  chips: { title: 'Chipmakers rally', paragraphs: Array(8).fill(PARAGRAPH_EN) },
  curta: { title: 'Paywall', paragraphs: ['Assine para continuar lendo.'] },
};

function rss(items, { latin1 = false } = {}) {
  const enc = latin1 ? 'ISO-8859-1' : 'UTF-8';
  const body = items
    .map(
      (i) => `<item><title>${i.title}</title><link>${i.link}</link><description>${i.summary}</description>` +
        `<pubDate>${i.date.toUTCString()}</pubDate>${i.image ? `<enclosure url="${i.image}" type="image/jpeg"/>` : ''}</item>`,
    )
    .join('');
  const xml = `<?xml version="1.0" encoding="${enc}"?><rss version="2.0"><channel><title>t</title>${body}</channel></rss>`;
  return { type: `application/rss+xml; charset=${enc}`, body: latin1 ? Buffer.from(xml, 'latin1') : xml };
}

function atom(items) {
  const body = items
    .map(
      (i) => `<entry><title>${i.title}</title><link href="${i.link}"/><id>${i.link}</id>` +
        `<updated>${i.date.toISOString()}</updated><summary>${i.summary}</summary></entry>`,
    )
    .join('');
  return { type: 'application/atom+xml', body: `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>${body}</feed>` };
}

function feeds(base) {
  const art = (slug) => `${base}/artigo/${slug}`;
  const folhaReal = art('folha');
  return {
    nacional: rss(
      [
        {
          title: 'Congresso discute regulação da inteligência artificial no país',
          link: `${art('regulacao')}?utm_source=rss`,
          summary: 'Projeto de lei sobre IA avança no Senado e preocupa big techs.',
          date: hoursAgo(1),
          image: `${base}/img1.jpg`,
        },
        { title: 'Câmara aprova pacote econômico antes da eleição', link: art('eleicao'), summary: 'Votação ocorreu na madrugada.', date: hoursAgo(2) },
        // Mesma matéria, mesmo veículo, publicada em outra categoria: deve contar uma vez só
        { title: 'Câmara aprova pacote econômico antes da eleição', link: `${base}/outra-categoria/eleicao`, summary: 'Votação ocorreu na madrugada.', date: hoursAgo(2) },
        // Entretenimento: cortado por config/filtros.json (urlContem "cnnbrasil.com.br/pop/")
        { title: '“A Fazenda”: peão é eliminado', link: `${base}/cnnbrasil.com.br/pop/realities/fazenda`, summary: 'Reality.', date: hoursAgo(1) },
        { title: 'Matéria com paywall', link: art('curta'), summary: 'Só assinantes.', date: hoursAgo(3) },
      ],
      { latin1: true },
    ),
    // Dois feeds da "Folha" embrulham o mesmo link real num redirecionamento diferente
    'folha-tec': rss([{ title: 'Mercado reage à alta dos juros', link: `${base}/redir/online/tec/rss091/*${folhaReal}`, summary: 'Bolsa cai.', date: hoursAgo(1) }]),
    'folha-mercado': rss([{ title: 'Mercado reage à alta dos juros', link: `${base}/redir/online/mercado/rss091/*${folhaReal}`, summary: 'Bolsa cai.', date: hoursAgo(1) }]),
    global: atom([
      { title: 'Military drones guided by AI reshape the war in Ukraine', link: art('drones'), summary: 'Engineers adapt commercial hardware.', date: hoursAgo(1) },
      { title: 'Chipmakers rally as AI demand grows', link: art('chips'), summary: 'Nvidia and TSMC shares rise.', date: hoursAgo(4) },
    ]),
    // Outro veículo, mesma história (título quase igual, endereço próprio): vira "também em" no Radar
    // Só a descoberta de fontes do `ia` falso aponta para cá: um feed legível que não está no catálogo
    sugerida: atom([{ title: 'Hexagonal architecture in legacy PHP', link: `${base}/sugerida/hexagonal`, summary: 'Ports and adapters.', date: hoursAgo(5) }]),
    'global-b': atom([{ title: 'Military drones guided by AI reshape war in Ukraine', link: `${base}/outro-veiculo/drones`, summary: 'Same story, another outlet.', date: hoursAgo(2) }]),
  };
}

/** WAV curtinho (0,2 s de silêncio) para o Piper falso. */
function wav() {
  const rate = 8000;
  const samples = rate / 5;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf;
}

const VOZES = [
  { id: 'pt_BR-faber-medium', lang: 'pt-BR', nome: 'Faber (português BR)', pronta: true },
  { id: 'en_US-lessac-medium', lang: 'en-US', nome: 'Lessac (inglês EUA)', pronta: true },
];

/**
 * Cotações do Yahoo falso. O Ibovespa imita a manhã antes do pregão: `chartPreviousClose`
 * igual ao último preço e o fechamento de verdade só nas barras diárias.
 */
const ULTIMO_PREGAO = 1792613760; // 21/10/2026 17:16 em São Paulo
const DIA = 86400;
const MERCADO = {
  '^BVSP': {
    meta: { regularMarketPrice: 130000, chartPreviousClose: 130000, currency: 'BRL', gmtoffset: -10800, regularMarketTime: ULTIMO_PREGAO },
    timestamp: [ULTIMO_PREGAO - 2 * DIA, ULTIMO_PREGAO - DIA, ULTIMO_PREGAO, ULTIMO_PREGAO + DIA],
    indicators: { quote: [{ close: [127000, 128700, 130000, null] }] },
  },
  'BRL=X': { meta: { regularMarketPrice: 5.04, chartPreviousClose: 5.1, currency: 'BRL', regularMarketTime: 1792674000 } },
};

/** API do Stack Exchange falsa (/se/2.3/questions): mesmo formato da real, títulos com entidades HTML. */
const stackExchange = (tagged) => ({
  items: [
    { title: `Best way to structure a ${tagged} monolith &amp; why it&#39;s hard?`, link: `https://stackoverflow.com/questions/1001/${tagged}`, creation_date: Math.floor(hoursAgo(5) / 1000), score: 57, tags: [tagged, 'architecture'], answer_count: 4 },
  ],
  has_more: false,
  quota_max: 300,
  quota_remaining: 299,
});

/** Catálogo KEV da CISA falso (/cisa/kev.json). */
const cisaKev = () => ({
  title: 'CISA Catalog of Known Exploited Vulnerabilities',
  vulnerabilities: [
    { cveID: 'CVE-2026-0101', vendorProject: 'PHP Group', product: 'PHP', vulnerabilityName: 'PHP CGI Argument Injection Vulnerability', dateAdded: hoursAgo(30).toISOString().slice(0, 10), shortDescription: 'PHP CGI contains an argument injection vulnerability.' },
  ],
});

/** DevDocs falso: catálogo (docs.json) e um docset de 3 páginas (index.json, db.json). */
const DEVDOCS_CATALOGO = [
  { name: 'Mini', slug: 'mini', type: 'mini', version: '', release: '1.0', mtime: 1780000000, db_size: 1024, links: { home: 'https://example.com' } },
  { name: 'Laravel', slug: 'laravel~5.6', type: 'laravel', version: '5.6', release: '5.6.0', mtime: 1780000000, db_size: 2048 },
];
const DEVDOCS_MINI = {
  index: {
    entries: [
      { name: 'Introdução ao Mini', path: 'intro', type: 'Guia' },
      { name: 'Instalação', path: 'intro#instalacao', type: 'Guia' },
      { name: 'Rotas', path: 'rotas', type: 'Guia' },
      { name: 'Segurança', path: 'seguranca', type: 'Guia' },
    ],
    types: [{ name: 'Guia', count: 4, slug: 'guia' }],
  },
  db: {
    intro: '<h1>Introdução ao Mini</h1><p>O Mini é um framework pequeno.</p><script>alert(1)</script><a href="rotas#basicas" onclick="x()">rotas</a>',
    rotas: '<h1>Rotas</h1><p>Defina rotas com middleware e controladores. Use eager loading para evitar consultas repetidas. Chipmakers também usam rotas.</p><style>p{}</style><a href="https://example.com/x">fora</a>',
    seguranca: '<h1>Segurança</h1><p>Use gate e policy.</p><a href="javascript:alert(1)">mal</a><img src="x" onerror="y()">',
  },
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data ? JSON.parse(data) : {}));
  });

/** Lição mínima no formato do container `ia`. */
const licaoFalsa = (req) => ({
  titulo: `Lição: ${req.titulo}`,
  nivel: 'iniciante',
  conceito: 'Conceito de teste.',
  porQueImporta: 'Importa nos testes.',
  passos: ['Passo um'],
  quiz: [],
  fontes: [],
});

/** Curadoria falsa: resumo e nota por item (drones = 10, chipmakers = 0, o resto = 5). */
const curadoriaFalsa = (req) => ({
  itens: req.itens.map((i) => ({ id: i.id, resumo3: `Resumo da IA: ${i.titulo}`, nota0a10: /drones/i.test(i.titulo) ? 10 : /chipmakers/i.test(i.titulo) ? 0 : 5 })),
});

/** Feeds propostos pelo `ia` falso: um legível, um repetido do catálogo, um 404 e uma página que não é feed. */
const fontesFalsas = (base) => ({
  fontes: [
    { nome: 'Blog Hexagonal', url: `${base}/rss/sugerida`, tema: 'arquitetura', familia: 'engenharia', idioma: 'en', motivo: 'Ports and adapters com exemplos em PHP.' },
    { nome: 'Repetido', url: `${base}/rss/global`, tema: 'arquitetura', familia: 'engenharia', motivo: 'já existe' },
    { nome: 'Feed morto', url: `${base}/rss/nao-existe`, tema: 'php', familia: 'comunidade', motivo: 'quebrado' },
    { nome: 'Não é feed', url: `${base}/artigo/folha`, tema: 'php', familia: 'comunidade', motivo: 'página comum' },
  ],
});

/** Cabeçalho X-IA-Uso como o do container `ia`: uma chamada ao modelo leve, com os campos dados. */
const usoFalso = (fields) => ({
  'X-IA-Uso': encodeURIComponent(JSON.stringify([{ em: new Date().toISOString(), modelo: 'gemini-3.5-flash-lite', tipo: 'curadoria', entrada: 0, saida: 0, pensamento: 0, ferramenta: 0, buscas: 0, ...fields }])),
});

/**
 * Container `ia` falso, lento e controlável: com `hold()` cada geração espera o `release()`.
 * Sem `hold()`, responde na hora. `calls` guarda os pedidos de lição; `curar` e `descobrir` guardam os
 * corpos de /curar e /descobrir-fontes. `modo` ('ok' | 'malformado' | 'erro') muda a resposta delas.
 */
function fakeIa() {
  const ia = { calls: [], curar: [], descobrir: [], modo: 'ok', gate: null, release: () => {} };
  ia.hold = () => {
    ia.gate = new Promise((resolve) => (ia.release = () => ((ia.gate = null), resolve())));
  };
  return ia;
}

/** Sobe o "mundo externo" falso. Guarda as chamadas recebidas para os testes conferirem. */
async function startExternal() {
  const calls = { translate: [], falar: [], stackexchange: [] };
  const ia = fakeIa();
  let base = '';
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': type, ...headers });
      res.end(body);
    };
    const feed = /^\/rss\/(.+)$/.exec(url.pathname)?.[1];
    if (feed) {
      const f = feeds(base)[feed];
      return f ? send(200, f.type, f.body) : send(404, 'text/plain', 'x');
    }
    const slug = /^\/artigo\/(\w+)$/.exec(url.pathname)?.[1];
    if (slug && ARTIGOS[slug]) {
      const a = ARTIGOS[slug];
      const html = `<!doctype html><html><head><title>${a.title}</title></head><body><article><h1>${a.title}</h1>${a.paragraphs
        .map((p, i) => (i === 2 ? `<h2>Subtítulo ${i}</h2><p>${p}</p>` : `<p>${p}</p>`))
        .join('')}</article></body></html>`;
      return send(200, 'text/html; charset=utf-8', html);
    }
    if (url.pathname === '/lt/translate' && req.method === 'POST') {
      const body = await readBody(req);
      calls.translate.push(body);
      const q = Array.isArray(body.q) ? body.q : [body.q];
      return send(200, 'application/json', JSON.stringify({ translatedText: q.map((t) => (t ? `PT ${t}` : '')) }));
    }
    const simbolo = /^\/yahoo\/v8\/finance\/chart\/(.+)$/.exec(url.pathname)?.[1];
    if (simbolo) {
      const result = MERCADO[decodeURIComponent(simbolo)];
      if (!result) return send(404, 'application/json', JSON.stringify({ chart: { result: null, error: { code: 'Not Found' } } }));
      return send(200, 'application/json', JSON.stringify({ chart: { result: [result], error: null } }));
    }
    if (url.pathname === '/se/2.3/questions') {
      calls.stackexchange.push(Object.fromEntries(url.searchParams));
      return send(200, 'application/json; charset=utf-8', JSON.stringify(stackExchange(url.searchParams.get('tagged'))));
    }
    if (url.pathname === '/se/quebrada') return send(200, 'text/html', '<html><body>Access denied</body></html>');
    if (url.pathname === '/cisa/kev.json') return send(200, 'application/json', JSON.stringify(cisaKev()));
    if (url.pathname === '/ia/status') return send(200, 'application/json', JSON.stringify({ pronto: true, modelos: { principal: 'gemini-3.6-flash', reserva: 'gemini-3.5-flash-lite', leve: 'gemini-3.5-flash-lite' } }));
    if (url.pathname === '/ia/licao' && req.method === 'POST') {
      const body = await readBody(req);
      ia.calls.push(body);
      await ia.gate;
      return send(200, 'application/json', JSON.stringify(licaoFalsa(body)));
    }
    if (url.pathname === '/ia/curar' && req.method === 'POST') {
      const body = await readBody(req);
      ia.curar.push(body);
      if (ia.modo === 'erro') return send(502, 'application/json', JSON.stringify({ error: 'Não foi possível curar: tempo esgotado' }), usoFalso({ ok: false, status: 429, cota: true, erro: 'Gemini respondeu 429 RESOURCE_EXHAUSTED: cota do dia' }));
      if (ia.modo === 'malformado') return send(200, 'application/json', JSON.stringify({ itens: [{ id: body.itens[0].id, resumo3: 42 }, null, { nota0a10: 'alta' }] }));
      return send(200, 'application/json', JSON.stringify(curadoriaFalsa(body)), usoFalso({ ok: true, status: 200, entrada: 1000000, saida: 100000 }));
    }
    if (url.pathname === '/ia/descobrir-fontes' && req.method === 'POST') {
      ia.descobrir.push(await readBody(req));
      if (ia.modo === 'erro') return send(502, 'application/json', JSON.stringify({ error: 'Não foi possível procurar fontes: tempo esgotado' }));
      if (ia.modo === 'malformado') return send(200, 'application/json', JSON.stringify({ fontes: 'nada' }));
      return send(200, 'application/json', JSON.stringify(fontesFalsas(base)));
    }
    if (url.pathname === '/devdocs/docs.json') return send(200, 'application/json', JSON.stringify(DEVDOCS_CATALOGO));
    const doc = /^\/devdocs-docs\/([\w~.-]+)\/(index|db)\.json$/.exec(url.pathname);
    if (doc && doc[1] === 'mini') return send(200, 'application/json', JSON.stringify(doc[2] === 'index' ? DEVDOCS_MINI.index : DEVDOCS_MINI.db));
    if (url.pathname === '/voz/vozes') return send(200, 'application/json', JSON.stringify(VOZES));
    if (url.pathname === '/voz/falar' && req.method === 'POST') {
      calls.falar.push(await readBody(req));
      return send(200, 'audio/wav', wav());
    }
    if (url.pathname.endsWith('.jpg')) return send(200, 'image/jpeg', Buffer.alloc(10));
    send(404, 'text/plain', 'não encontrado');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, calls, ia };
}

function writeFontes(dir, base) {
  const fontes = [
    { id: 'teste-nac', nome: 'Teste BR', regiao: 'nacional', area: 'geral', idioma: 'pt', url: `${base}/rss/nacional` },
    { id: 'teste-folha-tec', nome: 'Folha Teste', regiao: 'nacional', area: 'tecnologia', idioma: 'pt', url: `${base}/rss/folha-tec` },
    { id: 'teste-folha-mercado', nome: 'Folha Teste', regiao: 'nacional', area: 'mercado', idioma: 'pt', url: `${base}/rss/folha-mercado` },
    { id: 'teste-glo', nome: 'Teste Global', regiao: 'global', area: 'tecnologia', idioma: 'en', url: `${base}/rss/global` },
    { id: 'teste-quebrada', nome: 'Quebrada', regiao: 'global', area: 'geral', url: 'http://127.0.0.1:1/nada' },
  ];
  const file = path.join(dir, 'fontes.json');
  fs.writeFileSync(file, JSON.stringify({ fontes }));
  return file;
}

/** Fontes de estudo (opção `estudos`): uma de cada tipo, no schema novo (tema, família, tipo). */
function writeEstudosFontes(dir, base) {
  const fontes = [
    { id: 'teste-est-rss', nome: 'Blog Teste', familia: 'engenharia', tema: 'arquitetura', idioma: 'en', url: `${base}/rss/global` },
    { id: 'teste-est-rss2', nome: 'Outro Blog', familia: 'engenharia', tema: 'arquitetura', idioma: 'en', peso: 2, url: `${base}/rss/global-b` },
    { id: 'teste-se-php', nome: 'Stack Overflow (php)', familia: 'comunidade', tema: 'php', tipo: 'stackexchange', idioma: 'en', url: `${base}/se/2.3/questions?order=desc&sort=votes&tagged=php&site=stackoverflow&pagesize=30` },
    { id: 'teste-se-quebrada', nome: 'SE quebrada', familia: 'comunidade', tema: 'php', tipo: 'stackexchange', idioma: 'en', url: `${base}/se/quebrada` },
    { id: 'teste-cisa-kev', nome: 'CISA KEV', familia: 'gov-seguranca', tema: 'seguranca', tipo: 'cisa-kev', idioma: 'en', url: `${base}/cisa/kev.json`, intervalMin: 360 },
  ];
  const file = path.join(dir, 'estudos-fontes.json');
  fs.writeFileSync(file, JSON.stringify({ fontes }));
  return file;
}

/** Perfil de teste (opção `estudos`): chipmakers (mais antigo) pesa mais que drones (mais novo, em dois veículos). */
function writePerfil(dir) {
  const file = path.join(dir, 'perfil.json');
  fs.writeFileSync(file, JSON.stringify({ temas: { arquitetura: 1 }, palavras: { chipmakers: 10, drones: 2 } }));
  return file;
}

function writeCotacoes(dir) {
  const cotacoes = [
    { id: 'ibov', nome: 'Ibovespa', simbolo: '^BVSP', casas: 0 },
    { id: 'dolar', nome: 'Dólar', simbolo: 'BRL=X', casas: 3 },
    { id: 'quebrada', nome: 'Quebrada', simbolo: 'NADA' },
    { id: 'desligada', nome: 'Desligada', simbolo: 'BRL=X', ativo: false },
  ];
  const file = path.join(dir, 'cotacoes.json');
  fs.writeFileSync(file, JSON.stringify({ cotacoes }));
  return file;
}

const freePort = () =>
  new Promise((resolve) => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(check, { timeout = 20000, every = 150, what = 'condição' } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (err) {
      last = err;
    }
    await sleep(every);
  }
  throw new Error(`Tempo esgotado esperando ${what} (último: ${last})`);
}

/**
 * Sobe tudo e espera a primeira coleta e as traduções terminarem.
 * `options.env` sobrescreve variáveis (ex.: { VOZ_URL: '' }); `options.estudos` liga fontes de estudo falsas; `options.ia` liga o `ia` falso (`options.iaModo`: 'malformado' | 'erro').
 */
export async function startPainel(options = {}) {
  const ext = await startExternal();
  if (options.iaModo) ext.ia.modo = options.iaModo; // ver fakeIa: vale já na primeira curadoria
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feira-e2e-'));
  const port = await freePort();
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: path.join(dir, 'data'),
    FONTES_FILE: writeFontes(dir, ext.base),
    LT_URL: `${ext.base}/lt`,
    VOZ_URL: `${ext.base}/voz`,
    COTACOES_URL: `${ext.base}/yahoo`,
    COTACOES_FILE: writeCotacoes(dir),
    EDITION_TIME: '24:00', // nunca dispara sozinha durante o teste
    FETCH_TIMEOUT_MS: '3000',
    // sem `estudos`, o arquivo não existe: a Feira de Estudos fica sem fontes
    ESTUDOS_FONTES_FILE: options.estudos ? writeEstudosFontes(dir, ext.base) : path.join(dir, 'sem-fontes-de-estudo.json'),
    PERFIL_FILE: options.estudos ? writePerfil(dir) : path.join(dir, 'sem-perfil.json'),
    DEVDOCS_URL: `${ext.base}/devdocs`,
    DEVDOCS_DOCS_URL: `${ext.base}/devdocs-docs`,
    BIBLIOTECA_PRESELECAO: '', // sem download automático nos testes
    IA_URL: options.ia ? `${ext.base}/ia` : '', // `options.ia` liga o `ia` falso (ext.ia); sem ele, lições desligadas
    IA_CURADORIA_LOTE_MIN: '1', // as fontes falsas trazem poucos itens
    DESCOBERTA_HOSTS_PERMITIDOS: '127.0.0.1', // as fontes sugeridas pelo `ia` falso moram no servidor falso
    ...options.env,
  };
  fs.mkdirSync(env.DATA_DIR, { recursive: true });
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}`;
  const api = async (p, opts = {}) => {
    const res = await fetch(`${url}${p}`, { headers: { 'Content-Type': 'application/json' }, ...opts });
    const type = res.headers.get('content-type') || '';
    const body = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, type, body, headers: res.headers };
  };

  await waitFor(() => log.includes('rodando'), { what: 'o painel subir', timeout: 15000 });
  await waitFor(
    async () => {
      const { body } = await api('/api/sources');
      return body.every((s) => s.status) && body;
    },
    { what: 'a primeira coleta' },
  );
  if (env.LT_URL) {
    await waitFor(
      async () => (await api('/api/feed')).body.items.filter((i) => i.idioma === 'en').every((i) => i.titlePt),
      { what: 'as traduções dos títulos' },
    );
  }

  const stop = async () => {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    await new Promise((r) => ext.server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { url, api, ext, dir, env, stop, log: () => log };
}

/** Caminho do Chrome para os testes de navegador (CHROME_PATH ou instalações comuns). */
export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}
