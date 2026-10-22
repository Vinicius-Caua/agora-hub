import { hashId, normalizeLink } from './link.js';
import { fold, stripHtml, truncate } from './text.js';

const HOUR = 3600000;
const SUMMARY_MAX = 450;
const isHttp = (u) => /^https?:\/\//i.test(u || '');
const isImageEnclosure = (e) => e?.url && /image|jpe?g|png|webp/i.test(e.type || e.url);
const isImageMedia = (m) => m?.$?.url && (!m.$.medium || m.$.medium === 'image') && !/\.(mp4|mp3)$/i.test(m.$.url);

/** Primeira imagem utilizável do item do feed (enclosure, media:*, ou <img> no conteúdo). */
export function pickImage(entry) {
  const inlineHtml = `${entry.contentEncoded || ''} ${entry.content || ''}`;
  const candidates = [
    isImageEnclosure(entry.enclosure) ? entry.enclosure.url : null,
    ...(entry.mediaContent || []).filter(isImageMedia).map((m) => m.$.url),
    entry.mediaThumbnail?.$?.url,
    /<img[^>]+src=["']([^"']+)["']/i.exec(inlineHtml)?.[1],
  ];
  return candidates.find(isHttp) || null;
}

function summaryOf(entry, title) {
  const raw = entry.contentSnippet || stripHtml(entry.summary || entry.content || entry.contentEncoded || '');
  const summary = truncate(stripHtml(raw), SUMMARY_MAX);
  return summary.toLowerCase() === title.toLowerCase() ? '' : summary;
}

/** Data de publicação; datas inválidas ou no futuro viram "agora". */
function publishedAt(entry, now) {
  const published = Date.parse(entry.isoDate || entry.pubDate || '');
  const valid = Number.isFinite(published) && published <= now + HOUR;
  return new Date(valid ? published : now).toISOString();
}

const defaultLanguage = (fonte) => fonte.idioma || (fonte.regiao === 'nacional' ? 'pt' : 'en');

/** Converte um item cru do feed na notícia do painel, ou null se faltar link/título. */
export function createNewsItem(entry, fonte, { now, classify }) {
  const link = normalizeLink(entry.link || entry.guid || '');
  if (!isHttp(link) || !entry.title) return null; // javascript:, data: e afins nunca viram link no painel
  const title = stripHtml(entry.title);
  const summary = summaryOf(entry, title);
  const { tags, areas } = classify({ title, summary, area: fonte.area, sourceTags: fonte.tags || [] });
  return {
    id: hashId(link),
    sourceId: fonte.id,
    source: fonte.nome,
    regiao: fonte.regiao,
    idioma: defaultLanguage(fonte),
    area: fonte.area,
    areas,
    tags,
    title,
    summary,
    link,
    image: pickImage(entry),
    publishedAt: publishedAt(entry, now),
    firstSeenAt: new Date(now).toISOString(),
  };
}

/** Atualiza uma notícia já conhecida mantendo primeira aparição e traduções (se o título não mudou). */
export function mergeNewsItem(existing, fresh) {
  const merged = { ...existing, ...fresh, firstSeenAt: existing.firstSeenAt, titlePt: existing.titlePt, summaryPt: existing.summaryPt };
  if (existing.title !== fresh.title) {
    delete merged.titlePt;
    delete merged.resumo3; // curadoria do Claude (resumo3, notaIa) sobrevive à coleta, menos se o título mudou
    delete merged.notaIa;
    delete merged.curadoriaTentadaEm;
    delete merged.curadoriaTentativas;
  }
  return merged;
}

/** Mesmo veículo + mesmo título = mesma notícia, mesmo com outro endereço. */
export const titleKey = (item) => `${item.source}|${fold(item.title)}`;

/** Ids repetidos (mesmo titleKey), mantendo o visto primeiro. */
export function findDuplicateIds(items) {
  const seen = new Set();
  const dups = new Set();
  const byAge = [...items].sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt));
  for (const item of byAge) {
    const key = titleKey(item);
    if (seen.has(key)) dups.add(item.id);
    seen.add(key);
  }
  return dups;
}

/** Notícia salva com link num formato antigo (ex.: antes de desembrulhar redirecionadores). */
export const hasStaleLink = (item) => normalizeLink(item.link) !== item.link;

export const isExpired = (item, cutoff) => Date.parse(item.publishedAt || item.firstSeenAt) < cutoff;

export const needsTranslation = (item, target) => item.idioma !== target && !item.titlePt && !item.translateFailed;
