import path from 'node:path';
import { JsonFile } from './json-file.js';

/** ia/uso.json: tokens, pedidos e recusas por dia e modelo (domain/ia-usage.js), últimos ~2 meses. */
export function createIaUsageRepository(dir) {
  const file = new JsonFile(path.join(dir, 'uso.json'), { dias: {}, recusas: [] });
  return {
    get: () => file.data,
    set: (ledger) => {
      file.data = ledger;
      file.save();
    },
    flush: () => file.flush(),
  };
}
