/* Busca: mesma regra de comparação do filtro (sem acento, sem caixa) e marcação dos trechos achados. */

export const fold = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const queryWords = (q = '') => fold(q).split(/\s+/).filter(Boolean);

/**
 * Escapa o texto para HTML e envolve em <mark> cada ocorrência das palavras buscadas,
 * como o Ctrl+F do navegador, mas ignorando acento e caixa ("acao" marca "Ação").
 */
export function markText(text = '', q = '') {
  const src = String(text ?? '');
  const words = queryWords(q);
  if (!src || !words.length) return esc(src);

  // Texto "dobrado" + onde cada caractere dele começa/termina no original
  let folded = '';
  const start = [];
  const end = [];
  for (let i = 0; i < src.length; ) {
    const ch = String.fromCodePoint(src.codePointAt(i));
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) {
      start.push(i);
      end.push(i + ch.length);
    }
    folded += f;
    i += ch.length;
  }

  const ranges = [];
  for (const w of words) {
    for (let p = folded.indexOf(w); p !== -1; p = folded.indexOf(w, p + w.length)) {
      ranges.push([start[p], end[p + w.length - 1]]);
    }
  }
  if (!ranges.length) return esc(src);
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [ranges[0]];
  for (const [a, b] of ranges.slice(1)) {
    const last = merged.at(-1);
    if (a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }

  let out = '';
  let pos = 0;
  for (const [a, b] of merged) {
    out += `${esc(src.slice(pos, a))}<mark>${esc(src.slice(a, b))}</mark>`;
    pos = b;
  }
  return out + esc(src.slice(pos));
}
