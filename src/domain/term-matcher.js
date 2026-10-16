import { fold } from './text.js';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (terms) => (terms.length ? new RegExp(`(?<![\\p{L}\\d])(?:${terms.join('|')})(?![\\p{L}\\d])`, 'u') : null);
const hasUppercase = (term) => /[A-Z]/.test(term);

/**
 * Termos com alguma MAIÚSCULA ("IA", "Meta", "Fed") casam respeitando a caixa;
 * os outros ignoram acento e caixa. Sempre palavra inteira.
 */
export function compileTerms(terms = []) {
  return {
    exactRe: wordRe(terms.filter(hasUppercase).map(escapeRe)),
    looseRe: wordRe(terms.filter((t) => !hasUppercase(t)).map((t) => escapeRe(fold(t)))),
  };
}

/** Termo que casou no texto, ou null. */
export function matchTerms({ exactRe, looseRe }, text) {
  return exactRe?.exec(text)?.[0] || looseRe?.exec(fold(text))?.[0] || null;
}
