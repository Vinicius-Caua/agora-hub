/*
 * Container `ia`: gera lições de estudo com o Claude Code em modo -p (assinatura, não API).
 *   GET  /status  -> { pronto, motivo?, versao? }
 *   POST /licao   { titulo, link, resumo, fonte, tema, trechosDoc? } -> lição (JSON do esquema abaixo)
 *   POST /curar   { itens: [{ id, titulo, resumo, fonte, tema }] (até 20) } -> { itens: [{ id, resumo3, nota0a10 }] }
 *   POST /descobrir-fontes { temas, existentes: [url] } -> { fontes: [{ nome, url, tema, familia, motivo }] }
 * Sem dependências. Porta 5000 (PORT muda).
 *
 * Autenticação: CLAUDE_CODE_OAUTH_TOKEN (de `claude setup-token`). ANTHROPIC_API_KEY é removida do
 * ambiente do processo filho de propósito: em -p ela tem precedência e cobraria pela API.
 * IA_LOCAL_AUTH=1 considera pronto sem o token (teste fora do Docker, com o claude já logado).
 */
import { spawn } from 'node:child_process';
import http from 'node:http';

const PORT = Number(process.env.PORT || 5000);
const TIMEOUT_MS = Number(process.env.IA_TIMEOUT_MS || 300000);
const CLAUDE = process.env.CLAUDE_BIN || 'claude';
const MAX_BODY = 128 * 1024;

const str = { type: 'string' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo', 'nivel', 'conceito', 'porQueImporta', 'exemplo', 'passos', 'exercicio', 'quiz', 'fontes'],
  properties: {
    titulo: str,
    nivel: { type: 'string', enum: ['básico', 'intermediário', 'avançado'] },
    conceito: { type: 'string', description: 'Markdown simples, 2 a 5 parágrafos' },
    porQueImporta: str,
    exemplo: {
      type: 'object',
      additionalProperties: false,
      required: ['linguagem', 'codigo', 'explicacao'],
      properties: { linguagem: str, codigo: str, explicacao: str },
    },
    passos: { type: 'array', items: str, minItems: 3 },
    exercicio: {
      type: 'object',
      additionalProperties: false,
      required: ['enunciado', 'dicas', 'solucao'],
      properties: { enunciado: str, dicas: { type: 'array', items: str }, solucao: str },
    },
    quiz: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tipo', 'pergunta', 'codigo', 'opcoes', 'correta', 'comentarios', 'explicacao'],
        properties: {
          tipo: { type: 'string', enum: ['cenario', 'codigo', 'bug', 'comparacao', 'conceito'] },
          pergunta: str,
          codigo: str, // trecho que a pergunta analisa; "" quando não tem
          opcoes: { type: 'array', items: str, minItems: 4, maxItems: 4 },
          correta: { type: 'integer', minimum: 0, maximum: 3 },
          comentarios: { type: 'array', items: str, minItems: 4, maxItems: 4 }, // um por opção: por que está certa ou errada
          explicacao: str,
        },
      },
    },
    fontes: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['titulo', 'url'], properties: { titulo: str, url: str } },
    },
  },
};

const MENTOR = `Você é um mentor sênior de engenharia de software ensinando um desenvolvedor júnior: o Vinicius.
Ele trabalha no dia a dia com PHP 7.1 (código legado, sem os recursos do PHP 8) e quer se especializar em arquitetura de software.

Como ensinar:
- Primeiro a teoria (o conceito, com as palavras certas e sem enrolação), depois a prática (exemplo de código e passo a passo).
- Ligue tudo à realidade dele: PHP 7.1 em produção, sistemas legados, decisões de arquitetura. Se o assunto for de outra stack, mostre o paralelo com PHP ou com arquitetura.
- Use fontes confiáveis. Primeiro use WebFetch no link do post. Se precisar, complemente com WebSearch em documentação oficial, RFCs, livros e autores reconhecidos. Liste em "fontes" só o que você realmente consultou.
- Escreva tudo em português do Brasil (termos técnicos consagrados podem ficar em inglês). O código pode ter identificadores em inglês.
- Seja honesto: se o post for raso, só um anúncio ou uma discussão sem conteúdo, diga isso no conceito e ensine o tema de fundo que vale a pena aprender a partir dele.
- O exemplo de código deve rodar em PHP 7.1 quando for PHP. Exercício com dicas progressivas (da mais sutil para a mais direta) e solução completa.
- Quiz com exatamente 5 perguntas de 4 opções ("correta" é o índice de 0 a 3). O quiz tem que fazer ele PENSAR, não reconhecer a resposta:
  - Cobre aplicar e analisar, não decorar definição. Use no máximo 1 pergunta do tipo "conceito".
  - Pelo menos 2 perguntas com trecho de código em "codigo" (tipo "codigo": o que acontece/imprime/retorna; tipo "bug": onde está o problema ou qual a causa). Fora delas, "codigo" é "".
  - Pelo menos 1 pergunta "cenario" ligada à realidade dele (PHP 7.1, Laravel 5.6, legado, microsserviços em Node, Azure) com trade-off real, em que mais de uma opção parece razoável e só uma é a melhor naquele contexto.
  - Distratores plausíveis: cada opção errada é um erro que um júnior comete de verdade (conceito vizinho confundido, versão errada do PHP/Laravel, efeito colateral esquecido, otimização no lugar errado). Nada de opção absurda, piada, "todas/nenhuma das anteriores".
  - As 4 opções têm o mesmo formato, tamanho e tom. A correta não pode ser a mais longa nem a única que repete palavras do enunciado. Varie a posição da correta entre as perguntas.
  - Calibre: quem só leu o conceito por cima deve errar pelo menos 2 das 5.
  - "comentarios" tem 4 itens, um por opção, na mesma ordem: diz por que aquela opção está certa ou exatamente onde ela erra. "explicacao" fecha com a ideia que a pergunta queria testar.
- "conceito" em markdown simples: parágrafos, **negrito**, \`código\` e listas com "- ".`;

const CURAR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['itens'],
  properties: {
    itens: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'resumo3', 'nota0a10'],
        properties: { id: str, resumo3: { type: 'string', description: 'Resumo em português em até 3 linhas curtas' }, nota0a10: { type: 'number', minimum: 0, maximum: 10 } },
      },
    },
  },
};

// Mesmos conjuntos de src/application/source-discovery.js (o app valida de novo: Claude é remoto)
const TEMAS = ['php', 'arquitetura', 'ia', 'azure', 'seguranca', 'web', 'dados', 'devops', 'carreira', 'geral'];
const FAMILIAS = ['azure', 'comunidade', 'docs-oficiais', 'engenharia', 'ferramentas', 'gov-seguranca', 'ia', 'padroes-pesquisa', 'pt-br', 'video'];

const DESCOBRIR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['fontes'],
  properties: {
    fontes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'url', 'tema', 'familia', 'idioma', 'motivo'],
        properties: {
          nome: str,
          url: str,
          tema: { type: 'string', enum: TEMAS },
          familia: { type: 'string', enum: FAMILIAS },
          idioma: { type: 'string', enum: ['pt', 'en'] },
          motivo: str,
        },
      },
    },
  },
};

const CURADOR = `Você é o curador do Radar de estudos do Vinicius, desenvolvedor que trabalha com PHP 7.1 (legado, Laravel 5.6) e quer se especializar em arquitetura de software.
Para cada item: escreva "resumo3" em português do Brasil, em até 3 linhas curtas (o que é e por que importa para ele), e dê "nota0a10" (0 = ruído, anúncio ou conteúdo raso; 10 = leitura imperdível para o perfil dele).
Use só o título e o resumo recebidos, sem inventar fatos. Devolva todos os ids recebidos, sem mudar o id. Responda só com o JSON do esquema.`;

const DESCOBRIDOR = `Você ajuda o Vinicius (PHP 7.1 legado, Laravel 5.6, arquitetura de software) a achar boas fontes de leitura para o Radar dele.
Use WebSearch e confira com WebFetch. Proponha de 3 a 6 fontes com feed RSS/Atom (ou feed de canal do YouTube) público e gratuito, ativo e em temas do pedido.
Nada de fonte só para assinantes (paywall) nem de pirataria. Não repita nenhuma URL da lista "existentes". "url" é o endereço do próprio feed.
"tema" e "familia" só podem ser valores do esquema; "idioma" é o idioma do feed (pt ou en). "motivo" em português, uma frase. Responda só com o JSON do esquema.`;

const lessonPrompt = ({ titulo, link, resumo, fonte, tema, trechosDoc }) => {
  const docs = Array.isArray(trechosDoc) ? trechosDoc.slice(0, 3) : [];
  const bloco = docs.length
    ? `\n\nTrechos da documentação local do Vinicius (Biblioteca):\n${docs.map((d, i) => `[${i + 1}] ${d.docset} · ${d.titulo} (página ${d.path})\n${String(d.texto || '').slice(0, 1200)}`).join('\n\n')}\n\nPrefira a versão da documentação que bate com o perfil dele (Laravel 5.6, PHP 7.1) e cite as páginas usadas (docset e página) em "fontes" e no texto.`
    : '';
  return `Monte uma lição de estudo a partir deste item da Feira de Estudos.

Título: ${titulo}
Fonte: ${fonte || '?'}
Tema: ${tema || 'geral'}
Link: ${link}
Resumo do feed: ${resumo || '(sem resumo)'}${bloco}

Leia o link com WebFetch antes de tudo. Responda só com o JSON do esquema.`;
};

const curarPrompt = (itens) => `Itens do Radar para curar:\n${JSON.stringify(itens.map((i) => ({ id: i.id, titulo: i.titulo, resumo: String(i.resumo || '').slice(0, 450), fonte: i.fonte, tema: i.tema })))}\n\nResponda só com o JSON do esquema.`;

const descobrirPrompt = ({ temas, existentes }) => `Temas de interesse: ${(temas || []).join(', ') || 'geral'}.\nExistentes (não repita): ${JSON.stringify(existentes || [])}\n\nResponda só com o JSON do esquema.`;

/* ------------------------------- processos ------------------------------- */

/** Ambiente do filho sem a chave da API (para nunca cobrar pela API em vez da assinatura). */
function childEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  return env;
}

/**
 * Roda o claude com args (nunca shell). Mata o filho no tempo esgotado ou quando `signal` aborta
 * (o cliente desistiu: sem isso, um reinício do app faz a fila pedir a mesma lição Sonnet duas vezes).
 */
function run(args, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE, args, { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const stop = (message) => {
      child.kill('SIGKILL');
      reject(new Error(message));
    };
    const timer = setTimeout(() => stop(`o Claude passou de ${Math.round(timeoutMs / 1000)} s e foi interrompido`), timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      stop('o cliente desistiu do pedido');
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`não foi possível iniciar o claude (${e.message})`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ code, out, err });
    });
  });
}

let version = null;
async function checkVersion() {
  try {
    const { code, out } = await run(['--version'], 20000);
    version = code === 0 ? out.trim() : null;
  } catch {
    version = null;
  }
}

function status() {
  const hasAuth = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) || process.env.IA_LOCAL_AUTH === '1';
  if (!version) return { pronto: false, motivo: 'O Claude Code não respondeu a "claude --version" no container.' };
  if (!hasAuth)
    return { pronto: false, motivo: 'Falta o token: rode "claude setup-token" no seu terminal e cole em CLAUDE_CODE_OAUTH_TOKEN no .env.', versao: version };
  return { pronto: true, versao: version };
}

/** structured_output do resultado; se faltar, tenta o texto de `result` (com ou sem cerca ```json). */
function parseLesson(stdout) {
  const data = JSON.parse(stdout);
  if (data.is_error) throw new Error(data.result || data.subtype || 'erro do Claude');
  if (data.structured_output) return data.structured_output;
  const text = String(data.result || '').replace(/^```(?:json)?\s*|\s*```$/g, '');
  const start = text.indexOf('{');
  return JSON.parse(text.slice(start, text.lastIndexOf('}') + 1));
}

/** Uma chamada do claude -p com saída estruturada. `tools` vazio = sem ferramentas (mais barato). */
async function ask({ prompt, system, schema, model, tools, maxTurns, what, timeoutMs = TIMEOUT_MS, signal }) {
  const args = [
    '-p', prompt,
    '--output-format', 'json',
    '--model', model,
    '--tools', tools,
    ...(tools ? ['--allowedTools', tools] : []),
    '--permission-mode', 'dontAsk',
    '--max-turns', String(maxTurns),
    '--no-session-persistence',
    '--append-system-prompt', system,
    '--json-schema', JSON.stringify(schema),
  ];
  const { code, out, err } = await run(args, timeoutMs, signal);
  try {
    return parseLesson(out);
  } catch (e) {
    const detail = (err || out).trim().slice(-300) || e.message;
    throw new Error(`o Claude terminou (código ${code}) sem ${what} válido: ${detail}`);
  }
}

const lesson = (body, signal) => ask({ prompt: lessonPrompt(body), system: MENTOR, schema: SCHEMA, model: 'sonnet', tools: 'WebFetch,WebSearch', maxTurns: 12, what: 'uma lição', signal });
const curate = (itens, signal) => ask({ prompt: curarPrompt(itens), system: CURADOR, schema: CURAR_SCHEMA, model: 'haiku', tools: '', maxTurns: 3, what: 'uma curadoria', timeoutMs: 80000, signal });
const discover = (body, signal) => ask({ prompt: descobrirPrompt(body), system: DESCOBRIDOR, schema: DESCOBRIR_SCHEMA, model: 'sonnet', tools: 'WebFetch,WebSearch', maxTurns: 15, what: 'uma lista de fontes', signal });

/* --------------------------------- HTTP ---------------------------------- */

const send = (res, status, data) => {
  if (res.destroyed) return; // o cliente já foi embora
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

/** Sinal que aborta se a conexão fechar antes da resposta (o app reiniciou ou desistiu). */
function abortOnClose(res) {
  const ctrl = new AbortController();
  res.on('close', () => !res.writableFinished && ctrl.abort());
  return ctrl.signal;
}

/** Corpo JSON até MAX_BODY; passou disso, para de guardar e corta a conexão. */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size <= MAX_BODY) return void chunks.push(c);
      chunks.length = 0;
      req.removeAllListeners('data');
      reject(new Error('pedido grande demais'));
      req.destroy(); // nada de continuar recebendo (nem de responder) um corpo desse tamanho
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

async function handleLesson(req, res) {
  const ready = status();
  if (!ready.pronto) return send(res, 503, { error: ready.motivo });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, 400, { error: `Pedido inválido: ${e.message}` });
  }
  if (!body.titulo || !/^https?:\/\//.test(body.link || '')) return send(res, 400, { error: 'Envie pelo menos { titulo, link } (link http/https).' });
  const started = Date.now();
  try {
    const licao = await lesson(body, abortOnClose(res));
    console.log(`[ia] lição pronta em ${Math.round((Date.now() - started) / 1000)} s: ${body.titulo}`);
    send(res, 200, licao);
  } catch (e) {
    console.log(`[ia] falhou em ${Math.round((Date.now() - started) / 1000)} s: ${e.message}`);
    send(res, 502, { error: `Não foi possível gerar a lição: ${e.message}` });
  }
}

/** POST genérico: confere o pedido, roda o Claude e devolve o JSON ou { error }. */
async function handleAsk(req, res, { check, work, label, fail }) {
  const ready = status();
  if (!ready.pronto) return send(res, 503, { error: ready.motivo });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(res, 400, { error: `Pedido inválido: ${e.message}` });
  }
  const invalid = check(body);
  if (invalid) return send(res, 400, { error: invalid });
  const started = Date.now();
  try {
    const data = await work(body, abortOnClose(res));
    console.log(`[ia] ${label} em ${Math.round((Date.now() - started) / 1000)} s`);
    send(res, 200, data);
  } catch (e) {
    console.log(`[ia] ${label} falhou em ${Math.round((Date.now() - started) / 1000)} s: ${e.message}`);
    send(res, 502, { error: `${fail}: ${e.message}` });
  }
}

const handleCurate = (req, res) =>
  handleAsk(req, res, {
    check: (b) => (!Array.isArray(b.itens) || !b.itens.length || b.itens.length > 20 ? 'Envie { itens } com 1 a 20 itens.' : null),
    work: (b, signal) => curate(b.itens, signal),
    label: 'curadoria',
    fail: 'Não foi possível curar',
  });

const handleDiscover = (req, res) =>
  handleAsk(req, res, {
    check: (b) => (!Array.isArray(b.temas) || !Array.isArray(b.existentes) ? 'Envie { temas, existentes } (listas).' : null),
    work: discover,
    label: 'descoberta de fontes',
    fail: 'Não foi possível procurar fontes',
  });

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/status') return send(res, 200, status());
  if (req.method === 'POST' && req.url === '/licao') return void handleLesson(req, res);
  if (req.method === 'POST' && req.url === '/curar') return void handleCurate(req, res);
  if (req.method === 'POST' && req.url === '/descobrir-fontes') return void handleDiscover(req, res);
  send(res, 404, { error: 'Rota não encontrada' });
});
server.requestTimeout = 0; // a lição pode levar minutos; o limite é o TIMEOUT_MS do filho

checkVersion().then(() => {
  server.listen(PORT, () => console.log(`[ia] ouvindo na porta ${PORT} (${version || 'claude indisponível'})`));
});
