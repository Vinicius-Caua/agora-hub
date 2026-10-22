import { compileTerms, matchTerms } from './term-matcher.js';

const DAY = 86400000;
const HALF_LIFE_DAYS = 3;

const compiled = new WeakMap(); // perfil -> [{ matcher, weight }]; o perfil é relido a cada pedido, então não vaza

function matchersOf(perfil) {
  if (!compiled.has(perfil)) {
    const list = Object.entries(perfil.palavras || {}).map(([term, weight]) => ({ matcher: compileTerms([term]), weight: Number(weight) || 0 }));
    compiled.set(perfil, list);
  }
  return compiled.get(perfil);
}

const textOf = (item) => [item.title, item.summary, item.titlePt, item.summaryPt].filter(Boolean).join(' ');

/** Soma dos pesos das palavras do perfil que aparecem no título ou no resumo (cada uma conta uma vez). */
function keywordScore(item, perfil) {
  const text = textOf(item);
  return matchersOf(perfil).reduce((sum, { matcher, weight }) => sum + (matchTerms(matcher, text) ? weight : 0), 0);
}

/**
 * Relevância de um item para o perfil: peso do tema + palavras + log2(fontes que contam a história)
 * + peso da fonte, tudo vezes 0,5 ^ (idade em dias / 3).
 */
export function scoreItem(item, perfil = {}, { now = Date.now(), groupSize = 1, sourceWeight = 0 } = {}) {
  const theme = Number(perfil.temas?.[item.area]) || 0;
  const base = theme + keywordScore(item, perfil) + Math.log2(Math.max(1, groupSize)) + sourceWeight;
  const ageDays = Math.max(0, (now - Date.parse(item.publishedAt)) / DAY);
  return base * 0.5 ** (ageDays / HALF_LIFE_DAYS);
}

/** Mistura a nota do Claude (0 a 10) no score: `score * (0.5 + nota/10)`. Sem nota válida, o score fica como está. */
export const blendScore = (score, nota) => (typeof nota === 'number' && Number.isFinite(nota) ? score * (0.5 + nota / 10) : score);
