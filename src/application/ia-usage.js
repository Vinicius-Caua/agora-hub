import { addRecords, usageSummary } from '../domain/ia-usage.js';

/**
 * Uso da IA: guarda o que o container `ia` informa a cada chamada (cabeçalho X-IA-Uso, lido pelo
 * cliente) e devolve o resumo do painel com os preços e limites de config/ia.json.
 */
export function createIaUsage({ repo, readConfig, now = () => new Date() }) {
  return {
    record(records) {
      if (!Array.isArray(records) || !records.length) return;
      repo.set(addRecords(repo.get(), records));
    },
    summary: () => usageSummary(repo.get(), readConfig(), now()),
  };
}
