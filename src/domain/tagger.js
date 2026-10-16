import { compileTerms, matchTerms } from './term-matcher.js';

/**
 * Classificador de notícias a partir de config/tags.json:
 * tags por termos e "combinações" (tags cruzadas que também levam a notícia a outras áreas).
 */
export function createTagger({ tags = [], combinacoes = [] } = {}) {
  const compiled = tags.map((t) => ({ ...t, matcher: compileTerms(t.termos) }));

  function classify({ title = '', summary = '', area, sourceTags = [] }) {
    const text = `${title} ${summary}`;
    const found = new Set(sourceTags);
    for (const tag of compiled) {
      if (matchTerms(tag.matcher, text)) found.add(tag.id);
    }
    const areas = new Set([area]);
    const combos = combinacoes.filter((c) => c.requer.every((grupo) => grupo.some((id) => found.has(id))));
    for (const combo of combos) {
      found.add(combo.id);
      for (const extra of combo.areas || []) areas.add(extra);
    }
    return { tags: [...found], areas: [...areas] };
  }

  const list = () => [
    ...tags.map(({ id, nome, cor }) => ({ id, nome, cor })),
    ...combinacoes.map(({ id, nome, cor }) => ({ id, nome, cor, combinada: true })),
  ];

  return { classify, list };
}
