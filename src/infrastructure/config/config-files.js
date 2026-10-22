import fs from 'node:fs';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function readOptionalJson(file) {
  try {
    return readJson(file);
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

/** Arquivos editáveis em config/: relidos a cada coleta, sem reiniciar. */
export function createConfigFiles({ fontesFile, tagsFile, filtrosFile, cotacoesFile, perfilFile, log = console.log }) {
  let perfilError = null; // o mesmo erro só é logado uma vez (o perfil é lido a cada pedido do feed)
  /** Perfil inválido não derruba o Radar: avisa uma vez e segue sem pesos (ordem por data e grupo). */
  function readPerfil() {
    try {
      const perfil = readOptionalJson(perfilFile);
      if (!perfil || typeof perfil !== 'object' || Array.isArray(perfil)) throw new Error('o conteúdo precisa ser um objeto { temas, palavras }');
      perfilError = null;
      return perfil;
    } catch (err) {
      if (perfilError !== err.message) log(`[perfil] ${perfilFile} inválido, usando perfil vazio: ${err.message}`);
      perfilError = err.message;
      return {};
    }
  }
  return {
    readSources: () => readJson(fontesFile).fontes.filter((f) => f.ativo !== false),
    readTags: () => readJson(tagsFile),
    readFilters: () => readOptionalJson(filtrosFile),
    readPerfil,
    readQuotes: () => (readOptionalJson(cotacoesFile).cotacoes || []).filter((c) => c.ativo !== false),
  };
}
