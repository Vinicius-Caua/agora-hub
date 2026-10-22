import fs from 'node:fs';
import { mergeStudySources } from '../../domain/study-source.js';

/** Lista `fontes` de um JSON; arquivo que não existe é lista vazia. */
function readFontes(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).fontes || [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

/**
 * Fontes do Radar: o catálogo de config/ (somente leitura no container) mais as aprovadas
 * depois, em data/estudos/fontes-extras.json. Relidas a cada chamada.
 */
export const createStudySources = ({ fontesFile, extrasFile }) => ({
  read: () => mergeStudySources(readFontes(fontesFile), readFontes(extrasFile)),
});
