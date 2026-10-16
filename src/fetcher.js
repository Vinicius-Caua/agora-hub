import fs from 'node:fs';
import Parser from 'rss-parser';
import { config } from './config.js';
import { blockReason, loadFiltros } from './filtro.js';
import { db, prune } from './store.js';
import { classify, loadTags } from './tagger.js';
import { fetchText, fold, hashId, normalizeLink, pool, stripHtml, truncate } from './util.js';

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

export function loadFontes() {
  const cfg = JSON.parse(fs.readFileSync(config.fontesFile, 'utf8'));
  return cfg.fontes.filter((f) => f.ativo !== false);
}

function pickImage(entry) {
  const candidates = [];
  if (entry.enclosure?.url && /image|jpe?g|png|webp/i.test(entry.enclosure.type || entry.enclosure.url)) {
    candidates.push(entry.enclosure.url);
  }
  for (const m of entry.mediaContent || []) {
    const u = m?.$?.url;
    if (u && (!m.$.medium || m.$.medium === 'image') && !/\.(mp4|mp3)$/i.test(u)) candidates.push(u);
  }
  if (entry.mediaThumbnail?.$?.url) candidates.push(entry.mediaThumbnail.$.url);
  const html = `${entry.contentEncoded || ''} ${entry.content || ''}`;
  const img = /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1];
  if (img) candidates.push(img);
  return candidates.find((u) => /^https?:\/\//.test(u)) || null;
}

function normalizeEntry(entry, fonte, now) {
  const link = normalizeLink(entry.link || entry.guid || '');
  if (!link || !entry.title) return null;
  const title = stripHtml(entry.title);
  const rawSummary =
    entry.contentSnippet || stripHtml(entry.summary || entry.content || entry.contentEncoded || '');
  let summary = truncate(stripHtml(rawSummary), 450);
  if (summary.toLowerCase() === title.toLowerCase()) summary = '';
  const published = Date.parse(entry.isoDate || entry.pubDate || '');
  const { tags, areas } = classify({ title, summary, area: fonte.area, sourceTags: fonte.tags || [] });
  return {
    id: hashId(link),
    sourceId: fonte.id,
    source: fonte.nome,
    regiao: fonte.regiao,
    idioma: fonte.idioma || (fonte.regiao === 'nacional' ? 'pt' : 'en'),
    area: fonte.area,
    areas,
    tags,
    title,
    summary,
    link,
    image: pickImage(entry),
    publishedAt: new Date(Number.isFinite(published) && published <= now + 3600000 ? published : now).toISOString(),
    firstSeenAt: new Date(now).toISOString(),
  };
}

async function fetchFonte(fonte) {
  const started = Date.now();
  const status = (db.data.meta.sources[fonte.id] ||= {});
  try {
    const { text } = await fetchText(fonte.url);
    const feed = await parser.parseString(text);
    const now = Date.now();
    const fresh = [];
    let blocked = 0;
    for (const entry of feed.items || []) {
      const item = normalizeEntry(entry, fonte, now);
      if (!item) continue;
      if (blockReason(item)) {
        blocked++;
        continue;
      }
      const existing = db.data.items[item.id];
      if (existing) {
        // Mantém traduções/primeira aparição, atualiza o resto
        Object.assign(existing, { ...item, firstSeenAt: existing.firstSeenAt, titlePt: existing.titlePt, summaryPt: existing.summaryPt });
        if (existing.title !== item.title) delete existing.titlePt;
        continue;
      }
      // Ignora itens muito antigos que reaparecem no feed
      if (Date.parse(item.publishedAt) < now - config.retentionDays * 86400000) continue;
      // Mesmo veículo, mesmo título com outro endereço (ex.: matéria em duas categorias): é a mesma notícia
      if (byTitle.has(titleKey(item))) continue;
      byTitle.set(titleKey(item), item.id);
      db.data.items[item.id] = item;
      fresh.push(item);
    }
    Object.assign(status, {
      ok: true,
      error: null,
      count: feed.items?.length || 0,
      blocked,
      lastFetchAt: new Date().toISOString(),
      ms: Date.now() - started,
    });
    return fresh;
  } catch (err) {
    Object.assign(status, {
      ok: false,
      error: err.name === 'TimeoutError' ? 'Tempo esgotado' : err.message,
      lastFetchAt: new Date().toISOString(),
      ms: Date.now() - started,
    });
    return [];
  }
}

let running = null;

const titleKey = (item) => `${item.source}|${fold(item.title)}`;
let byTitle = new Map(); // titleKey -> id, montado a cada coleta

/** Ids repetidos do mesmo veículo com o mesmo título (fica o visto primeiro). */
function duplicateIds() {
  const keep = new Map();
  const dups = new Set();
  const items = Object.values(db.data.items).sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt));
  for (const it of items) {
    const k = titleKey(it);
    if (keep.has(k)) dups.add(it.id);
    else keep.set(k, it.id);
  }
  return dups;
}

/** Busca todas as fontes. Chamadas simultâneas reaproveitam a mesma execução. */
export function fetchAll() {
  if (running) return running;
  running = (async () => {
    loadTags(); // relê config/tags.json e config/filtros.json (permite ajustar sem reiniciar)
    loadFiltros();
    // Remove o que passou a ser filtrado e o que foi salvo com link antigo (volta já com o link certo)
    const dups = duplicateIds();
    const purged = prune((item) => dups.has(item.id) || blockReason(item) || normalizeLink(item.link) !== item.link);
    byTitle = new Map(Object.values(db.data.items).map((it) => [titleKey(it), it.id]));
    if (purged) console.log(`[limpeza] ${purged} notícias removidas (antigas ou filtradas)`);
    const fontes = loadFontes();
    const known = new Set(fontes.map((f) => f.id));
    for (const id of Object.keys(db.data.meta.sources)) if (!known.has(id)) delete db.data.meta.sources[id];
    const results = await pool(fontes, config.fetchConcurrency, fetchFonte);
    const fresh = results.flat().filter((r) => r && r.id);
    db.data.meta.lastFetchAt = new Date().toISOString();
    db.save();
    return fresh;
  })().finally(() => {
    running = null;
  });
  return running;
}

export const isFetching = () => Boolean(running);
