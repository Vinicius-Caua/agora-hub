import crypto from 'node:crypto';

const TRACKING_PARAM = /^(utm_|fbclid|gclid|cmpid|ref|xtor|at_)/i;
// Redirecionadores que trazem o endereço real depois de "*" (ex.: redir.folha.com.br/.../*https://...)
const WRAPPED_URL = /\*(https?(?::|%3A)\/\/.+)$/i;

function unwrapRedirect(link) {
  const wrapped = WRAPPED_URL.exec(link)?.[1];
  return wrapped ? decodeURIComponent(wrapped) : link;
}

/** Endereço canônico da matéria: sem redirecionador, rastreamento nem âncora. */
export function normalizeLink(link) {
  const raw = (link || '').trim();
  try {
    const url = new URL(unwrapRedirect(raw));
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
    }
    url.hash = '';
    return url.toString();
  } catch {
    return raw;
  }
}

/** Id estável de 16 caracteres a partir do link. */
export const hashId = (input) => crypto.createHash('sha1').update(input).digest('hex').slice(0, 16);
