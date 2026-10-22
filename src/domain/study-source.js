/**
 * Fonte do Radar (Feira de Estudos). O catálogo usa `tema`; o resto do código (item, tagger,
 * tela) usa `area`. A fonte é normalizada ao carregar: `area` = `tema`, e o schema antigo
 * (só `area`) continua valendo. Puro.
 */
const DEFAULT_INTERVAL_MIN = 60;
const REDDIT_INTERVAL_MIN = 120; // o Reddit limita pedidos sem login; o top da semana muda devagar

const hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

export const isReddit = (fonte) => /(^|\.)reddit\.com$/.test(hostOf(fonte.url));

/** Minutos entre duas coletas da fonte: o da fonte, senão 120 no Reddit, senão 60. */
export const intervalOf = (fonte) => fonte.intervalMin ?? (isReddit(fonte) ? REDDIT_INTERVAL_MIN : DEFAULT_INTERVAL_MIN);

export function normalizeStudySource(fonte) {
  const tema = fonte.tema ?? fonte.area ?? 'geral';
  return { ...fonte, tema, area: tema, regiao: 'estudos', tipo: fonte.tipo ?? 'rss' };
}

/** Catálogo (config/) + aprovadas depois (data/), sem repetir id (a primeira vence) e sem as desligadas. */
export function mergeStudySources(catalogo = [], extras = []) {
  const seen = new Set();
  const unique = [...catalogo, ...extras].filter((f) => !seen.has(f.id) && seen.add(f.id));
  return unique.filter((f) => f.ativo !== false).map(normalizeStudySource);
}
