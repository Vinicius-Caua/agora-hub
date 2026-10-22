const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const hostOf = (origin) => {
  try {
    return new URL(origin).host;
  } catch {
    return null; // "null" (sandbox, file://) ou lixo: não é o app
  }
};

/**
 * Barra pedidos que mudam dados vindos de outro site (CSRF): o app só escuta em localhost, mas qualquer
 * página aberta no navegador consegue mandar um POST para lá. GET/HEAD/OPTIONS passam sempre.
 * - `Sec-Fetch-Site: cross-site` é recusado;
 * - com `Origin`, o host (com porta) precisa ser o do próprio app (`Host`). Sem `Origin` (curl, testes), passa.
 */
export function sameOriginOnly(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Pedido de outro site recusado' });
  const origin = req.get('origin');
  if (origin === undefined || hostOf(origin) === req.get('host')) return next();
  return res.status(403).json({ error: 'Pedido de outro site recusado' });
}
