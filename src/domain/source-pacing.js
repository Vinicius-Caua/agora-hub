/** Ritmo por fonte do Radar: quem coletar agora. Puro. */
import { intervalOf, isReddit } from './study-source.js';

const MIN = 60000;
const REDDIT_FRESH_MS = 30 * MIN; // Atualizar não repete o Reddit buscado há menos de 30 min

const lastFetch = (status) => Date.parse(status?.lastFetchAt ?? '');
const retryTime = (status) => Date.parse(status?.retryAt ?? '');
const stillLimited = (status, now) => retryTime(status) > now;

/** Devida: nunca coletada; 429 com liberação conhecida só depois dela; senão, intervalo vencido. */
function isDue(fonte, status, now) {
  if (!Number.isFinite(lastFetch(status))) return true;
  if (Number.isFinite(retryTime(status))) return now >= retryTime(status);
  return now - lastFetch(status) >= intervalOf(fonte) * MIN;
}

export const dueSources = (fontes, statusById = {}, now = Date.now()) => fontes.filter((f) => isDue(f, statusById[f.id], now));

/** Atualizar (manual): todas, menos o Reddit recente e quem ainda está limitado (429). */
function canForce(fonte, status, now) {
  if (stillLimited(status, now)) return false;
  return !isReddit(fonte) || !(now - lastFetch(status) < REDDIT_FRESH_MS);
}

export const forcedSources = (fontes, statusById = {}, now = Date.now()) => fontes.filter((f) => canForce(f, statusById[f.id], now));
