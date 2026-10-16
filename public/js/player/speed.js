export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// Medido com as vozes pt_BR-faber e en_US-lessac: pedir `velocidade` v na síntese
// rende só GAIN(v) de aceleração real, e acima de 1.75 quase não muda.
const NATIVE_MAX = 1.75;
const GAIN = [
  [1, 1],
  [1.25, 1.12],
  [1.5, 1.32],
  [1.75, 1.48],
];

/** Velocidade pedida ao Piper (a parte que ele acelera bem). */
export const nativeRate = (rate) => Math.min(Math.max(rate, 0.5), NATIVE_MAX);

/** Aceleração real que o Piper entrega para a velocidade v (interpolação linear da tabela). */
function nativeGain(v) {
  if (v <= 1) return v;
  const i = GAIN.findIndex(([x]) => v <= x);
  const [x0, y0] = GAIN[i - 1];
  const [x1, y1] = GAIN[i];
  return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
}

/** Quanto o tocador ainda precisa acelerar depois da síntese (1 = nada). */
export const playerRate = (rate) => rate / nativeGain(nativeRate(rate));
