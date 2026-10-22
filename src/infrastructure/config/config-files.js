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
export function createConfigFiles({ fontesFile, tagsFile, filtrosFile, cotacoesFile, perfilFile }) {
  return {
    readSources: () => readJson(fontesFile).fontes.filter((f) => f.ativo !== false),
    readTags: () => readJson(tagsFile),
    readFilters: () => readOptionalJson(filtrosFile),
    readPerfil: () => readOptionalJson(perfilFile),
    readQuotes: () => (readOptionalJson(cotacoesFile).cotacoes || []).filter((c) => c.ativo !== false),
  };
}
