import fs from 'node:fs';
import { config } from './config.js';
import { compileTerms, matchTerms } from './tagger.js';

let compiled = null;

/** Lê config/filtros.json (relido a cada coleta). Sem arquivo, nada é bloqueado. */
export function loadFiltros() {
  let cfg = {};
  try {
    cfg = JSON.parse(fs.readFileSync(config.filtrosFile, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  compiled = { urls: (cfg.urlContem || []).map((u) => u.toLowerCase()), terms: compileTerms(cfg.termos) };
  return compiled;
}

/** Motivo do bloqueio (para o log), ou null se a notícia passa. */
export function blockReason({ link = '', title = '', summary = '' }) {
  if (!compiled) loadFiltros();
  const url = link.toLowerCase();
  const hit = compiled.urls.find((u) => url.includes(u));
  if (hit) return `url ${hit}`;
  const term = matchTerms(compiled.terms, `${title} ${summary}`);
  return term ? `termo "${term}"` : null;
}
