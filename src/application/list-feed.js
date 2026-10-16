const HOUR = 3600000;

/** Notícias das últimas `hours` horas (limitado à retenção), da mais nova para a mais antiga. */
export function createListFeed({ news, retentionDays, now = Date.now }) {
  return function listFeed({ hours } = {}) {
    const window = Math.min(Number(hours) || 48, 24 * retentionDays);
    const since = now() - window * HOUR;
    return news
      .all()
      .filter((item) => Date.parse(item.publishedAt) >= since)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  };
}
