import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { db, favs, prune, flushAll, readArticle } from './store.js';
import { fetchAll, isFetching, loadFontes } from './fetcher.js';
import { loadTags, tagList } from './tagger.js';
import { translatePending, translatorStatus } from './translator.js';
import { getArticle, translateArticle } from './article.js';
import { zonedParts } from './util.js';

loadTags();
const app = express();
app.use(express.json());

/* ----------------------------- tempo real (SSE) ----------------------------- */

const clients = new Set();

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(msg);
}

function metaPayload() {
  const m = db.data.meta;
  return {
    editionAt: m.editionAt,
    editionDate: m.editionDate,
    editionTime: config.editionTime,
    lastFetchAt: m.lastFetchAt,
    fetching: isFetching(),
    liveIntervalMin: config.liveIntervalMin,
    translator: translatorStatus(),
    now: new Date().toISOString(),
  };
}

/* ------------------------------- coleta ------------------------------------ */

async function runTranslations() {
  const items = Object.values(db.data.items);
  await translatePending(items, (chunk) => {
    db.save();
    broadcast(
      'traduzidas',
      chunk.map(({ id, titlePt, summaryPt }) => ({ id, titlePt, summaryPt })),
    );
  });
}

async function runFetch(reason) {
  const wasRunning = isFetching();
  const pending = fetchAll();
  if (!wasRunning) broadcast('status', { ...metaPayload(), fetching: true });
  const fresh = await pending;
  if (wasRunning) return fresh;
  prune();
  console.log(`[coleta:${reason}] ${fresh.length} novas notícias`);
  if (fresh.length) broadcast('novas', fresh);
  broadcast('status', metaPayload());
  runTranslations().catch(() => {});
  return fresh;
}

async function runEdition(today) {
  console.log(`[edição] montando edição de ${today}`);
  db.data.meta.editionDate = today; // marca antes para não disparar duas vezes
  await runFetch('edição');
  db.data.meta.editionAt = new Date().toISOString();
  db.save();
  broadcast('edicao', metaPayload());
}

// Verifica a cada 30s se já passou do horário da edição e ela ainda não saiu hoje
// (se o PC estava desligado às 06:00, a edição sai assim que o container subir).
setInterval(() => {
  const { date, time } = zonedParts();
  if (time >= config.editionTime && db.data.meta.editionDate !== date) runEdition(date);
}, 30000);

// "Ao vivo": só consulta as fontes enquanto o painel estiver aberto
setInterval(() => {
  if (clients.size > 0) runFetch('ao vivo');
}, config.liveIntervalMin * 60000);

// Tenta traduzir o que ficou pendente (ex.: LibreTranslate ainda baixando modelos)
setInterval(() => runTranslations().catch(() => {}), 120000);

/* --------------------------------- API ------------------------------------- */

const findItem = (id) => db.data.items[id] || favs.data.items[id]?.item;

app.get('/api/feed', (req, res) => {
  const hours = Math.min(Number(req.query.hours) || 48, 24 * config.retentionDays);
  const since = Date.now() - hours * 3600000;
  const items = Object.values(db.data.items)
    .filter((i) => Date.parse(i.publishedAt) >= since)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  res.json({ meta: metaPayload(), items, favoritos: Object.keys(favs.data.items) });
});

app.get('/api/tags', (_req, res) => res.json(tagList()));

app.get('/api/sources', (_req, res) => {
  const fontes = loadFontes();
  res.json(fontes.map((f) => ({ ...f, status: db.data.meta.sources[f.id] || null })));
});

app.post('/api/refresh', async (_req, res) => {
  const fresh = await runFetch('manual');
  res.json({ novas: fresh.length, meta: metaPayload() });
});

app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  res.write(`event: status\ndata: ${JSON.stringify(metaPayload())}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
  // Abriu o painel e os dados estão velhos? Busca agora.
  const last = Date.parse(db.data.meta.lastFetchAt || 0);
  if (Date.now() - last > 2 * 60000) runFetch('abertura');
});

app.get('/api/article/:id', async (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Notícia não encontrada' });
  try {
    res.json(await getArticle(item, { force: req.query.force === '1' }));
  } catch (err) {
    res.status(502).json({ error: `Não foi possível abrir a matéria (${err.message})` });
  }
});

app.post('/api/article/:id/translate', async (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Notícia não encontrada' });
  try {
    const upto = Number(req.query.ate) || Infinity;
    res.json(await translateArticle(item, { upto }));
  } catch (err) {
    res.status(502).json({ error: `Tradução indisponível (${err.message})` });
  }
});

/* Voz local (Piper): o painel fala com o container só por aqui */
app.get('/api/voz/vozes', async (_req, res) => {
  if (!config.vozUrl) return res.json([]);
  try {
    const r = await fetch(`${config.vozUrl}/vozes`, { signal: AbortSignal.timeout(3000) });
    res.json(r.ok ? await r.json() : []);
  } catch {
    res.json([]); // sem o container, o painel usa as vozes do navegador
  }
});

app.post('/api/voz/falar', async (req, res) => {
  if (!config.vozUrl) return res.status(503).json({ error: 'Voz local desligada' });
  try {
    const r = await fetch(`${config.vozUrl}/falar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(180000), // a primeira fala de uma voz inclui o download dela
    });
    const buf = Buffer.from(await r.arrayBuffer());
    res.status(r.status).type(r.headers.get('content-type') || 'application/octet-stream').send(buf);
  } catch (err) {
    res.status(502).json({ error: `Voz local indisponível (${err.message})` });
  }
});

app.get('/api/favorites', (_req, res) => {
  const list = Object.values(favs.data.items).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  res.json(list.map((f) => ({ ...f.item, savedAt: f.savedAt })));
});

app.put('/api/favorites/:id', async (req, res) => {
  const item = db.data.items[req.params.id];
  if (!item && !favs.data.items[req.params.id]) return res.status(404).json({ error: 'Notícia não encontrada' });
  if (!favs.data.items[req.params.id]) {
    favs.data.items[req.params.id] = { item: { ...item }, savedAt: new Date().toISOString() };
    favs.save();
  }
  res.json({ ok: true });
  // Guarda o texto completo para o favorito sobreviver à limpeza diária
  if (item && !readArticle(item.id)) getArticle(item).catch(() => {});
});

app.delete('/api/favorites/:id', (req, res) => {
  delete favs.data.items[req.params.id];
  favs.save();
  res.json({ ok: true });
});

app.use(
  express.static(path.join(config.root, 'public'), {
    setHeaders(res, file) {
      if (file.endsWith('sw.js')) res.set('Cache-Control', 'no-cache');
    },
  }),
);

/* -------------------------------- início ----------------------------------- */

app.listen(config.port, () => {
  console.log(`Feira de Notícias rodando em http://localhost:${config.port}`);
  prune();
  setTimeout(() => runFetch('início'), 1000);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    flushAll();
    process.exit(0);
  });
}
