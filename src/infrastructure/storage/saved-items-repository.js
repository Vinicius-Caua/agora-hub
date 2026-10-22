import path from 'node:path';
import { JsonFile } from './json-file.js';

/** guardados.json: cópia completa de cada item guardado com a nota (nunca expira). */
export function createSavedItemsRepository(dir) {
  const file = new JsonFile(path.join(dir, 'guardados.json'), { items: {} });
  return { items: file.data.items, save: () => file.save(), flush: () => file.flush() };
}
