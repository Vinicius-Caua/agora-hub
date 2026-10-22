/**
 * Cotação de um ativo (índice, moeda, ação) a partir do preço atual e do fechamento anterior.
 * `def` vem de config/cotacoes.json; `raw` é o que o provedor de mercado devolveu.
 */
export function createQuote(def, { price, previousClose, currency, time }) {
  const change = price - previousClose;
  const changePct = previousClose ? (change / previousClose) * 100 : 0;
  return {
    id: def.id,
    nome: def.nome,
    simbolo: def.simbolo,
    casas: def.casas ?? 2,
    price,
    previousClose,
    change,
    changePct,
    direction: Math.sign(Number(changePct.toFixed(2))),
    currency: currency || '',
    time,
  };
}

/** Cotação que não veio (símbolo errado, provedor fora do ar): aparece com o erro. */
export const failedQuote = (def, error) => ({ id: def.id, nome: def.nome, simbolo: def.simbolo, error });
