import path from 'node:path';
import { JsonFile } from './json-file.js';

/** reads.json: notícias marcadas como lidas (id -> quando). */
export function createReadsRepository(dataDir) {
  const file = new JsonFile(path.join(dataDir, 'reads.json'), { items: {} });
  const { items } = file.data;

  return {
    ids: () => Object.keys(items),
    has: (id) => Object.hasOwn(items, id),
    add(ids, readAt) {
      ids.forEach((id) => (items[id] ??= readAt));
      file.save();
    },
    remove(id) {
      delete items[id];
      file.save();
    },
    flush: () => file.flush(),
  };
}
