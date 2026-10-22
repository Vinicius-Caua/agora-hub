/*
 * Container `ia`: gera lições de estudo com o Claude Code em modo -p (assinatura, não API).
 *   GET  /status  -> { pronto, motivo?, versao? }
 *   POST /licao   { titulo, link, resumo, fonte, tema } -> lição (JSON do esquema abaixo)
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
const MAX_BODY = 64 * 1024;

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
      minItems: 3,
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['pergunta', 'opcoes', 'correta', 'explicacao'],
        properties: {
          pergunta: str,
          opcoes: { type: 'array', items: str, minItems: 4, maxItems: 4 },
          correta: { type: 'integer', minimum: 0, maximum: 3 },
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
- Quiz com exatamente 3 perguntas, 4 opções cada, "correta" é o índice (0 a 3) e a explicação diz por que.
- "conceito" em markdown simples: parágrafos, **negrito**, \`código\` e listas com "- ".`;

const lessonPrompt = ({ titulo, link, resumo, fonte, tema }) =>
  `Monte uma lição de estudo a partir deste item da Feira de Estudos.

Título: ${titulo}
Fonte: ${fonte || '?'}
Tema: ${tema || 'geral'}
Link: ${link}
Resumo do feed: ${resumo || '(sem resumo)'}

Leia o link com WebFetch antes de tudo. Responda só com o JSON do esquema.`;

/* ------------------------------- processos ------------------------------- */

/** Ambiente do filho sem a chave da API (para nunca cobrar pela API em vez da assinatura). */
function childEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  return env;
}

/** Roda o claude com args (nunca shell). Mata o filho no tempo esgotado. */
function run(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE, args, { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`o Claude passou de ${Math.round(timeoutMs / 1000)} s e foi interrompido`));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`não foi possível iniciar o claude (${e.message})`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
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

async function lesson(body) {
  const args = [
    '-p', lessonPrompt(body),
    '--output-format', 'json',
    '--model', 'sonnet',
    '--tools', 'WebFetch,WebSearch',
    '--allowedTools', 'WebFetch,WebSearch',
    '--permission-mode', 'dontAsk',
    '--max-turns', '12',
    '--no-session-persistence',
    '--append-system-prompt', MENTOR,
    '--json-schema', JSON.stringify(SCHEMA),
  ];
  const { code, out, err } = await run(args, TIMEOUT_MS);
  try {
    return parseLesson(out);
  } catch (e) {
    const detail = (err || out).trim().slice(-300) || e.message;
    throw new Error(`o Claude terminou (código ${code}) sem uma lição válida: ${detail}`);
  }
}

/* --------------------------------- HTTP ---------------------------------- */

const send = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) reject(new Error('pedido grande demais'));
      chunks.push(c);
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
    const licao = await lesson(body);
    console.log(`[ia] lição pronta em ${Math.round((Date.now() - started) / 1000)} s: ${body.titulo}`);
    send(res, 200, licao);
  } catch (e) {
    console.log(`[ia] falhou em ${Math.round((Date.now() - started) / 1000)} s: ${e.message}`);
    send(res, 502, { error: `Não foi possível gerar a lição: ${e.message}` });
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/status') return send(res, 200, status());
  if (req.method === 'POST' && req.url === '/licao') return void handleLesson(req, res);
  send(res, 404, { error: 'Rota não encontrada' });
});
server.requestTimeout = 0; // a lição pode levar minutos; o limite é o TIMEOUT_MS do filho

checkVersion().then(() => {
  server.listen(PORT, () => console.log(`[ia] ouvindo na porta ${PORT} (${version || 'claude indisponível'})`));
});
