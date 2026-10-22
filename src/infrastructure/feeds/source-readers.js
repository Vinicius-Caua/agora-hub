/**
 * Escolhe o leitor pelo `tipo` da fonte (`rss` quando não tem). `read(url, fonte)` serve à
 * coleta, que tenta os endereços de `alternativas` com o mesmo tipo.
 */
export function createSourceReader({ readers }) {
  function read(url, fonte = {}) {
    const tipo = fonte.tipo ?? 'rss';
    const reader = Object.hasOwn(readers, tipo) ? readers[tipo] : null;
    if (!reader) return Promise.reject(new Error(`Tipo de fonte desconhecido: ${tipo}`));
    return reader.read(url);
  }
  return { read, readSource: (fonte) => read(fonte.url, fonte) };
}
