import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export const config = {
  root: ROOT,
  port: num(process.env.PORT, 8787),
  timezone: process.env.TZ || 'America/Sao_Paulo',
  // Horário da edição da manhã (HH:MM, fuso acima)
  editionTime: process.env.EDITION_TIME || '06:00',
  // Intervalo do "Ao vivo" enquanto o painel está aberto
  liveIntervalMin: num(process.env.LIVE_INTERVAL_MIN, 5),
  // Quantos dias de notícias manter (favoritos nunca são apagados)
  retentionDays: num(process.env.RETENTION_DAYS, 3),
  // LibreTranslate (deixe vazio para desligar a tradução)
  ltUrl: (process.env.LT_URL ?? 'http://translate:5000').replace(/\/$/, ''),
  ltApiKey: process.env.LT_API_KEY || '',
  ltTarget: process.env.LT_TARGET || 'pt',
  // Voz local (Piper) para o leitor em voz alta (deixe vazio para usar só as vozes do navegador)
  vozUrl: (process.env.VOZ_URL ?? 'http://voz:5000').replace(/\/$/, ''),
  dataDir: process.env.DATA_DIR || path.join(ROOT, 'data'),
  fontesFile: process.env.FONTES_FILE || path.join(ROOT, 'config', 'fontes.json'),
  tagsFile: process.env.TAGS_FILE || path.join(ROOT, 'config', 'tags.json'),
  filtrosFile: process.env.FILTROS_FILE || path.join(ROOT, 'config', 'filtros.json'),
  fetchConcurrency: num(process.env.FETCH_CONCURRENCY, 6),
  fetchTimeoutMs: num(process.env.FETCH_TIMEOUT_MS, 15000),
  userAgent:
    process.env.USER_AGENT ||
    'Mozilla/5.0 (X11; Linux x86_64) FeiraDeNoticias/0.1 (leitor pessoal de RSS)',
};
