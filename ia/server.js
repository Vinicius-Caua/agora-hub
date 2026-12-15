/*
 * Container `ia`: lições de estudo, curadoria e descoberta de fontes com a API do Gemini (Google AI Studio).
 *   GET  /status  -> { pronto, motivo?, versao?, busca }
 *   POST /licao   { titulo, link, resumo, fonte, tema, trechosDoc? } -> lição (JSON do esquema abaixo)
 *   POST /curar   { itens: [{ id, titulo, resumo, fonte, tema }] (até 20) } -> { itens: [{ id, resumo3, nota0a10 }] }
 *   POST /descobrir-fontes { temas, existentes: [url] } -> { fontes: [{ nome, url, tema, familia, motivo }] }
 * Toda resposta de POST leva o cabeçalho X-IA-Uso: JSON (com encodeURIComponent) de uma lista com cada
 * chamada feita ao Gemini, com modelo, tokens, buscas e erro. O app soma isso no painel de uso.
 * Sem dependências (fetch do Node 22). Porta 5000 (PORT muda).
 *
 * Configuração (variáveis de ambiente):
 *   GEMINI_API_KEY      chave do Google AI Studio. Vai no cabeçalho x-goog-api-key, nunca na URL.
 *   GEMINI_MODELO       lição e descoberta (padrão gemini-3.6-flash)
 *   GEMINI_MODELO_RESERVA  lição e descoberta quando o principal está sobrecarregado (503), sem cota (429) ou passa
 *                       de IA_TIMEOUT_PRINCIPAL_MS (padrão 200 s); padrão gemini-3.5-flash-lite. Vazio desliga.
 *   GEMINI_MODELO_LEVE  curadoria, sem ferramentas (padrão gemini-3.5-flash-lite)
 *   GEMINI_BUSCA=1      liga a Busca Google nas lições e na descoberta. No plano gratuito ela não existe;
 *                       no pago, cada busca é cobrada à parte. Sem ela, o Gemini ainda lê os links (contexto de URL).
 *   GEMINI_URL          outro endereço da API (só para os testes)
 */
import http from 'node:http';

const PORT = Number(process.env.PORT || 5000);
const TIMEOUT_MS = Number(process.env.IA_TIMEOUT_MS || 300000);
const API = (process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const KEY = process.env.GEMINI_API_KEY || '';
const MODELO = process.env.GEMINI_MODELO || 'gemini-3.6-flash';
const RESERVA = process.env.GEMINI_MODELO_RESERVA ?? 'gemini-3.5-flash-lite';
const PRINCIPAL_MS = Number(process.env.IA_TIMEOUT_PRINCIPAL_MS || 200000); // o resto dos 300 s fica para a reserva
const MODELO_LEVE = process.env.GEMINI_MODELO_LEVE || 'gemini-3.5-flash-lite';
const BUSCA = process.env.GEMINI_BUSCA === '1';
const MAX_BODY = 128 * 1024;
const RETRY_MAX_MS = 30000; // espera maior que isso (cota do dia acabou) não vale a pena: falha já
const TRANSIENT = new Set([429, 500, 503, 504]);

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

const PESQUISA = BUSCA
  ? 'Primeiro leia o link do post. Se precisar, complemente com a Busca Google em documentação oficial, RFCs, livros e autores reconhecidos.'
  : 'Primeiro leia o link do post. Para completar, use o que você sabe de documentação oficial, RFCs, livros e autores reconhecidos, sem inventar links.';

const MENTOR = `Você é um mentor sênior de engenharia de software ensinando um desenvolvedor júnior: o Vinicius.
Ele trabalha no dia a dia com PHP 7.1 (código legado, sem os recursos do PHP 8) e quer se especializar em arquitetura de software.

Como ensinar:
- Primeiro a teoria (o conceito, com as palavras certas e sem enrolação), depois a prática (exemplo de código e passo a passo).
- Ligue tudo à realidade dele: PHP 7.1 em produção, sistemas legados, decisões de arquitetura. Se o assunto for de outra stack, mostre o paralelo com PHP ou com arquitetura.
- Use fontes confiáveis. ${PESQUISA} Liste em "fontes" só o que você realmente consultou, com a URL da própria página (nunca um link de redirecionamento da busca).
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

// Mesmos conjuntos de src/application/source-discovery.js (o app valida de novo: a IA é remota)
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
${BUSCA ? 'Use a Busca Google para achar candidatos.' : 'Proponha fontes que você conhece bem e que continuam ativas.'} O app confere cada feed antes de mostrar, então não invente endereço.
Proponha de 3 a 6 fontes com feed RSS/Atom (ou feed de canal do YouTube) público e gratuito, ativo e em temas do pedido.
Nada de fonte só para assinantes (paywall) nem de pirataria. Não repita nenhuma URL da lista "existentes". "url" é o endereço do próprio feed (nunca um link de redirecionamento da busca).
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

Leia o link antes de tudo. Responda só com o JSON do esquema.`;
};

const curarPrompt = (itens) => `Itens do Radar para curar:\n${JSON.stringify(itens.map((i) => ({ id: i.id, titulo: i.titulo, resumo: String(i.resumo || '').slice(0, 450), fonte: i.fonte, tema: i.tema })))}\n\nResponda só com o JSON do esquema.`;

const descobrirPrompt = ({ temas, existentes }) => `Temas de interesse: ${(temas || []).join(', ') || 'geral'}.\nExistentes (não repita): ${JSON.stringify(existentes || [])}\n\nResponda só com o JSON do esquema.`;

/* --------------------------------- Gemini --------------------------------- */

// Leitura de URL é gratuita; a Busca Google só com GEMINI_BUSCA=1 (não existe no plano gratuito).
const WEB_TOOLS = [{ url_context: {} }, ...(BUSCA ? [{ google_search: {} }] : [])];

// Combinações (modelo + ferramentas) em que a API recusou o esquema JSON: dali em diante o esquema vai no texto.
const semEsquema = new Set();
const esquemaKey = (model, tools) => `${model}|${tools.length}`;
const RECUSA_ESQUEMA = /schema|json|mime|tool|response/i;

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

function payload({ prompt, system, schema, tools, comEsquema }) {
  const instrucao = comEsquema ? system : `${system}\n\nResponda só com um objeto JSON válido neste esquema, sem texto fora dele:\n${JSON.stringify(schema)}`;
  return {
    systemInstruction: { parts: [{ text: instrucao }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    ...(tools.length ? { tools } : {}),
    ...(comEsquema ? { generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } } : {}),
  };
}

/** "RetryInfo" do erro (ex.: "13s") em ms; null quando não veio. */
function retryDelayMs(data) {
  const info = (data.error?.details || []).find((d) => d.retryDelay);
  const s = parseFloat(info?.retryDelay);
  return Number.isFinite(s) ? Math.ceil(s * 1000) : null;
}

function apiError(status, data) {
  const kind = data.error?.status ? ` ${data.error.status}` : '';
  const err = new Error(`Gemini respondeu ${status}${kind}: ${String(data.error?.message || 'sem detalhe').slice(0, 300)}`);
  err.status = status;
  err.retryMs = retryDelayMs(data);
  return err;
}

/** Registro de uma chamada para o cabeçalho X-IA-Uso (o app soma no painel de uso). */
function usageRecord({ model, tipo, started, status, data, err }) {
  const u = data?.usageMetadata || {};
  const record = {
    em: new Date(started).toISOString(),
    modelo: model,
    tipo,
    ok: !err,
    status,
    ms: Date.now() - started,
    entrada: u.promptTokenCount || 0,
    saida: u.candidatesTokenCount || 0,
    pensamento: u.thoughtsTokenCount || 0,
    ferramenta: u.toolUsePromptTokenCount || 0,
    buscas: data?.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length || 0,
  };
  return err ? { ...record, erro: err.message.slice(0, 300), ...(status === 429 ? { cota: true } : {}) } : record;
}

/** Uma chamada ao generateContent. Registra o uso (deu certo ou não) em `uso`. */
async function callGemini(model, body, { signal, uso, tipo }) {
  const started = Date.now();
  let status = 0;
  try {
    const res = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify(body),
      signal,
    });
    status = res.status;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw apiError(res.status, data);
    uso.push(usageRecord({ model, tipo, started, status, data }));
    return data;
  } catch (err) {
    // o cliente que desistiu não lê o uso; o tempo esgotado sim (o Google pode cobrar a chamada interrompida)
    if (!signal.aborted || signal.reason?.name === 'TimeoutError') uso.push(usageRecord({ model, tipo, started, status, err }));
    if (!signal.aborted) console.log(`[ia] ${tipo} · ${model}: ${err.message} (${Math.round((Date.now() - started) / 1000)} s)`);
    throw err;
  }
}

/**
 * 429 e 5xx tentam de novo (ctx.attempts, padrão 3), respeitando o retryDelay da API (até 30 s).
 * Chamada que falha também conta na cota do dia (RPD): o modelo com reserva tenta uma vez só.
 */
async function callWithRetry(model, body, ctx) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callGemini(model, body, ctx);
    } catch (err) {
      const delay = err.retryMs ?? 2000 * 2 ** attempt;
      if (!TRANSIENT.has(err.status) || attempt >= (ctx.attempts ?? 3) || delay > RETRY_MAX_MS) throw err;
      await wait(delay, ctx.signal);
    }
  }
}

/** Com esquema JSON na API; se ela recusar o esquema (ex.: junto das ferramentas), pede o JSON no texto. */
async function generate({ prompt, system, schema, model, tools }, ctx) {
  const key = esquemaKey(model, tools);
  if (semEsquema.has(key)) return callWithRetry(model, payload({ prompt, system, schema, tools, comEsquema: false }), ctx);
  try {
    return await callWithRetry(model, payload({ prompt, system, schema, tools, comEsquema: true }), ctx);
  } catch (err) {
    if (err.status !== 400 || !RECUSA_ESQUEMA.test(err.message)) throw err;
    semEsquema.add(key);
    console.log(`[ia] ${model} recusou o esquema JSON (${err.message}); segue com o JSON pedido no texto`);
    return callWithRetry(model, payload({ prompt, system, schema, tools, comEsquema: false }), ctx);
  }
}

/** Texto da resposta, sem as partes de raciocínio. */
function answerText(data) {
  const cand = data.candidates?.[0];
  if (!cand) throw new Error(`o Gemini não respondeu (${data.promptFeedback?.blockReason || 'sem candidato'})`);
  if (cand.finishReason === 'MAX_TOKENS') throw new Error('a resposta passou do limite de tokens e veio cortada');
  const text = (cand.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
  if (!text) throw new Error(`o Gemini terminou sem texto (${cand.finishReason || '?'})`);
  return text;
}

/** JSON da resposta, com ou sem cerca ```json e texto em volta. */
function parseJson(text) {
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

function checkRequired(data, schema) {
  const missing = schema.required.filter((k) => !Object.hasOwn(data, k));
  if (missing.length) throw new Error(`faltam campos no JSON: ${missing.join(', ')}`);
  return data;
}

function reason(err, timeoutMs) {
  if (err?.name === 'TimeoutError') return `o Gemini passou de ${Math.round(timeoutMs / 1000)} s e o pedido foi cancelado`;
  if (err?.name === 'AbortError') return 'o cliente desistiu do pedido';
  if (err instanceof SyntaxError) return `JSON inválido (${err.message})`;
  return err?.message || String(err);
}

/** Sobrecarga (5xx), sem cota (429, que é por modelo) ou tempo do principal esgotado: vale tentar a reserva. */
const tryReserve = (err) => err?.name === 'TimeoutError' || TRANSIENT.has(err?.status);

/** Uma geração com saída estruturada, no primeiro modelo da lista que responder. `tools` vazio = sem ferramentas. */
async function ask({ prompt, system, schema, models, tools = [], tipo, what, timeoutMs = TIMEOUT_MS, signal, uso }) {
  const total = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let lastErr;
  for (const [i, model] of models.entries()) {
    const last = i === models.length - 1;
    const limit = last ? total : AbortSignal.any([total, AbortSignal.timeout(PRINCIPAL_MS)]);
    try {
      const data = await generate({ prompt, system, schema, model, tools }, { signal: limit, uso, tipo, attempts: last ? 3 : 1 });
      return checkRequired(parseJson(answerText(data)), schema);
    } catch (err) {
      lastErr = err;
      if (last || total.aborted || !tryReserve(err)) break;
      console.log(`[ia] ${tipo}: ${model} indisponível (${reason(err, PRINCIPAL_MS)}); tentando ${models[i + 1]}`);
    }
  }
  throw new Error(`o Gemini não devolveu ${what} válido: ${reason(lastErr, timeoutMs)}`);
}

const WEB_MODELS = [...new Set([MODELO, RESERVA].filter(Boolean))];
const lesson = (body, signal, uso) => ask({ prompt: lessonPrompt(body), system: MENTOR, schema: SCHEMA, models: WEB_MODELS, tools: WEB_TOOLS, tipo: 'licao', what: 'uma lição', signal, uso });
const curate = (body, signal, uso) => ask({ prompt: curarPrompt(body.itens), system: CURADOR, schema: CURAR_SCHEMA, models: [MODELO_LEVE], tipo: 'curadoria', what: 'uma curadoria', timeoutMs: 80000, signal, uso });
const discover = (body, signal, uso) => ask({ prompt: descobrirPrompt(body), system: DESCOBRIDOR, schema: DESCOBRIR_SCHEMA, models: WEB_MODELS, tools: WEB_TOOLS, tipo: 'descoberta', what: 'uma lista de fontes', signal, uso });

/* --------------------------------- status --------------------------------- */

let recusa = null; // motivo quando a API recusou a chave ou um modelo na subida

/** GET do modelo: confere chave e nome sem gastar cota de geração. Sem rede, não bloqueia (o erro aparece no uso). */
async function checkModel(model) {
  const res = await fetch(`${API}/models/${encodeURIComponent(model)}`, { headers: { 'x-goog-api-key': KEY }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res || res.ok || res.status === 429 || res.status >= 500) return null;
  const data = await res.json().catch(() => ({}));
  const detail = String(data.error?.message || res.status).slice(0, 200);
  if (res.status === 404) return `O Gemini não conhece o modelo "${model}" (${detail}). Troque GEMINI_MODELO, GEMINI_MODELO_RESERVA ou GEMINI_MODELO_LEVE no .env.`;
  return `O Gemini recusou a chave (${detail}). Confira GEMINI_API_KEY no .env.`;
}

async function checkKey() {
  if (!KEY) return;
  for (const model of new Set([MODELO, RESERVA, MODELO_LEVE].filter(Boolean))) {
    recusa = await checkModel(model);
    if (recusa) return;
  }
}

const versao = `Gemini ${MODELO}${RESERVA && RESERVA !== MODELO ? ` (reserva ${RESERVA})` : ''} · ${MODELO_LEVE}${BUSCA ? ' · com Busca Google' : ''}`;

// Qual modelo faz o quê (o painel Uso da IA mostra a cota de cada um com o papel dele)
const modelos = { principal: MODELO, reserva: RESERVA && RESERVA !== MODELO ? RESERVA : null, leve: MODELO_LEVE };

function status() {
  if (!KEY) return { pronto: false, motivo: 'Falta a chave: crie uma em aistudio.google.com/apikey e cole em GEMINI_API_KEY no .env.', busca: BUSCA, modelos };
  if (recusa) return { pronto: false, motivo: recusa, versao, busca: BUSCA, modelos };
  return { pronto: true, versao, busca: BUSCA, modelos };
}

/* --------------------------------- HTTP ---------------------------------- */

const send = (res, code, data, uso = []) => {
  if (res.destroyed) return; // o cliente já foi embora
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'X-IA-Uso': encodeURIComponent(JSON.stringify(uso)) });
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

/** POST genérico: confere o pedido, chama o Gemini e devolve o JSON ou { error }, sempre com o uso. */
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
  const uso = [];
  const secs = () => Math.round((Date.now() - started) / 1000);
  try {
    const data = await work(body, abortOnClose(res), uso);
    console.log(`[ia] ${label(body)} em ${secs()} s`);
    send(res, 200, data, uso);
  } catch (e) {
    console.log(`[ia] ${label(body)} falhou em ${secs()} s: ${e.message}`);
    send(res, 502, { error: `${fail}: ${e.message}` }, uso);
  }
}

const handleLesson = (req, res) =>
  handleAsk(req, res, {
    check: (b) => (!b.titulo || !/^https?:\/\//.test(b.link || '') ? 'Envie pelo menos { titulo, link } (link http/https).' : null),
    work: lesson,
    label: (b) => `lição: ${b.titulo}`,
    fail: 'Não foi possível gerar a lição',
  });

const handleCurate = (req, res) =>
  handleAsk(req, res, {
    check: (b) => (!Array.isArray(b.itens) || !b.itens.length || b.itens.length > 20 ? 'Envie { itens } com 1 a 20 itens.' : null),
    work: curate,
    label: () => 'curadoria',
    fail: 'Não foi possível curar',
  });

const handleDiscover = (req, res) =>
  handleAsk(req, res, {
    check: (b) => (!Array.isArray(b.temas) || !Array.isArray(b.existentes) ? 'Envie { temas, existentes } (listas).' : null),
    work: discover,
    label: () => 'descoberta de fontes',
    fail: 'Não foi possível procurar fontes',
  });

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/status') return send(res, 200, status());
  if (req.method === 'POST' && req.url === '/licao') return void handleLesson(req, res);
  if (req.method === 'POST' && req.url === '/curar') return void handleCurate(req, res);
  if (req.method === 'POST' && req.url === '/descobrir-fontes') return void handleDiscover(req, res);
  send(res, 404, { error: 'Rota não encontrada' });
});
server.requestTimeout = 0; // a lição pode levar minutos; o limite é o TIMEOUT_MS de cada pedido

checkKey().then(() => {
  server.listen(PORT, () => console.log(`[ia] ouvindo na porta ${PORT} (${status().pronto ? versao : status().motivo})`));
});
