import { fold } from '../domain/text.js';

const MAX = 3;
const decode = (s) => s.replace(/<\/?mark>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const STOP = new Set(['para', 'como', 'with', 'that', 'this', 'from', 'your', 'sobre', 'what', 'will', 'have', 'quando', 'mais', 'uma', 'dos', 'das']);

/** Palavras do título com cara de termo técnico: as mais longas primeiro. */
function keywords(title) {
  const words = [...new Set(fold(title).match(/[a-z0-9_]{4,}/g) || [])].filter((w) => !STOP.has(w));
  return words.sort((a, b) => b.length - a.length).slice(0, MAX);
}

/**
 * Trechos da documentação local (Biblioteca) para a lição: busca as palavras-chave do título
 * (todas, depois menos, até achar) e devolve até 3 { docset, path, titulo, texto }, texto puro.
 */
export function createDocExcerpts({ search }) {
  return (item) => {
    const words = keywords(item.title || '');
    for (let n = words.length; n >= 1; n--) {
      const hits = search(words.slice(0, n).join(' '), { tipos: ['docs'], limit: MAX });
      if (hits.length) return hits.slice(0, MAX).map((h) => ({ docset: h.docset, path: h.ref, titulo: h.titulo, texto: decode(h.trecho || '') }));
    }
    return [];
  };
}
