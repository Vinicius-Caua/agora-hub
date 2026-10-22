import { isEditionDue } from '../domain/edition.js';
import { zonedParts } from '../shared/zoned-time.js';

const EDITION_CHECK_MS = 30000;
const TRANSLATION_RETRY_MS = 120000;

/**
 * Relógios do painel:
 *  - edição da manhã: confere a cada 30 s (se o PC estava desligado às 06:00, sai ao subir);
 *  - "Ao vivo": coleta a cada N min, só enquanto houver painel aberto;
 *  - traduções pendentes: tenta de novo a cada 2 min (ex.: LibreTranslate ainda baixando modelos).
 */
export function startScheduler({ newsroom, news, hub, editionTime, liveIntervalMin, timezone, log = console.log }) {
  const failed = (what) => (err) => log(`[${what}] falhou: ${err?.message || err}`);

  setInterval(() => {
    const today = zonedParts(new Date(), timezone);
    if (isEditionDue(today, { editionTime, editionDate: news.meta().editionDate })) newsroom.publishEdition(today.date).catch(failed('edição'));
  }, EDITION_CHECK_MS);

  setInterval(() => hub.size() > 0 && newsroom.refresh('ao vivo').catch(failed('ao vivo')), liveIntervalMin * 60000);

  setInterval(newsroom.translatePending, TRANSLATION_RETRY_MS);
}
