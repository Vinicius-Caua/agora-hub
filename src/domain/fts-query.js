/** Texto digitado vira consulta FTS5 segura: cada palavra entre aspas (frase), unidas por AND. */
export function toFtsQuery(text) {
  const words = String(text ?? '').match(/[\p{L}\p{N}_]+/gu);
  return words ? words.map((w) => `"${w}"`).join(' AND ') : null;
}
