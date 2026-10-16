const MAX = 220;
const SOFT = 200;
const SENTENCE = /[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g;

/** Frase longa demais vira pedaços, cortando no último espaço antes de ~200 caracteres. */
function splitLong(sentence) {
  const pieces = [];
  let rest = sentence.trim();
  while (rest.length > MAX) {
    const space = rest.lastIndexOf(' ', SOFT);
    const cut = space > 80 ? space : SOFT;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  return rest ? [...pieces, rest] : pieces;
}

/** Quebra em frases curtas: vozes do Chrome travam em falas longas e o Piper responde mais rápido. */
export function splitSentences(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  return (clean.match(SENTENCE) || [clean]).flatMap(splitLong);
}
