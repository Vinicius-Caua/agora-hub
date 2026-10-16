/* Busca: mesma regra de comparação do filtro (sem acento, sem caixa) e marcação dos trechos achados. */
import { esc } from '../core/html.js';

export const fold = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const queryWords = (q = '') => fold(q).split(/\s+/).filter(Boolean);

/** Todas as palavras da busca aparecem no texto? */
export const matchesQuery = (text, q) => {
  const hay = fold(text);
  return queryWords(q).every((w) => hay.includes(w));
};

/** Texto "dobrado" + onde cada caractere dele começa e termina no original. */
function foldWithMap(src) {
  let folded = '';
  const start = [];
  const end = [];
  let pos = 0;
  for (const ch of src) {
    const f = fold(ch);
    folded += f;
    for (let k = 0; k < f.length; k++) {
      start.push(pos);
      end.push(pos + ch.length);
    }
    pos += ch.length;
  }
  return { folded, start, end };
}

function findRanges({ folded, start, end }, words) {
  const ranges = [];
  for (const w of words) {
    for (let p = folded.indexOf(w); p !== -1; p = folded.indexOf(w, p + w.length)) {
      ranges.push([start[p], end[p + w.length - 1]]);
    }
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

function mergeRanges(ranges) {
  const merged = [];
  for (const [a, b] of ranges) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

function renderMarks(src, ranges) {
  let out = '';
  let pos = 0;
  for (const [a, b] of ranges) {
    out += `${esc(src.slice(pos, a))}<mark>${esc(src.slice(a, b))}</mark>`;
    pos = b;
  }
  return out + esc(src.slice(pos));
}

/**
 * Escapa o texto para HTML e envolve em <mark> cada ocorrência das palavras buscadas,
 * como o Ctrl+F do navegador, mas ignorando acento e caixa ("acao" marca "Ação").
 */
export function markText(text = '', q = '') {
  const src = String(text ?? '');
  const words = queryWords(q);
  if (!src || !words.length) return esc(src);
  return renderMarks(src, mergeRanges(findRanges(foldWithMap(src), words)));
}
