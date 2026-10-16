import fs from 'node:fs';
import { config } from './config.js';
import { fold } from './util.js';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let compiled = null;

/**
 * Lê config/tags.json e monta as expressões.
 * Termos com alguma letra MAIÚSCULA (ex.: "IA", "AI", "Meta", "Fed") casam respeitando a caixa,
 * para não confundir com palavras comuns ("aí", "meta").
 */
export function loadTags() {
  const cfg = JSON.parse(fs.readFileSync(config.tagsFile, 'utf8'));
  const tags = cfg.tags.map((t) => {
    const exact = [];
    const loose = [];
    for (const term of t.termos) {
      if (/[A-Z]/.test(term)) exact.push(escapeRe(term));
      else loose.push(escapeRe(fold(term)));
    }
    return {
      ...t,
      exactRe: exact.length ? new RegExp(`(?<![\\p{L}\\d])(?:${exact.join('|')})(?![\\p{L}\\d])`, 'u') : null,
      looseRe: loose.length ? new RegExp(`(?<![\\p{L}\\d])(?:${loose.join('|')})(?![\\p{L}\\d])`, 'u') : null,
    };
  });
  compiled = { tags, combos: cfg.combinacoes || [] };
  return compiled;
}

export function tagList() {
  if (!compiled) loadTags();
  return [
    ...compiled.tags.map(({ id, nome, cor }) => ({ id, nome, cor })),
    ...compiled.combos.map(({ id, nome, cor }) => ({ id, nome, cor, combinada: true })),
  ];
}

/** Retorna { tags, areas } de uma notícia. */
export function classify({ title = '', summary = '', area, sourceTags = [] }) {
  if (!compiled) loadTags();
  const raw = `${title} ${summary}`;
  const folded = fold(raw);
  const found = new Set(sourceTags);
  for (const t of compiled.tags) {
    if ((t.exactRe && t.exactRe.test(raw)) || (t.looseRe && t.looseRe.test(folded))) found.add(t.id);
  }
  const areas = new Set([area]);
  for (const c of compiled.combos) {
    const ok = c.requer.every((grupo) => grupo.some((id) => found.has(id)));
    if (ok) {
      found.add(c.id);
      for (const a of c.areas || []) areas.add(a);
    }
  }
  return { tags: [...found], areas: [...areas] };
}
