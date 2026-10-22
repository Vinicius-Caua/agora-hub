import path from 'node:path';
import { JsonFile } from './json-file.js';

/** favorites.json: cópia completa de cada favorito (nunca expira). */
export function createFavoritesRepository(dataDir) {
  const file = new JsonFile(path.join(dataDir, 'favorites.json'), { items: {} });
  const { items } = file.data;

  return {
    list: () => Object.values(items),
    ids: () => Object.keys(items),
    has: (id) => Object.hasOwn(items, id), // __proto__, constructor… nunca contam como favorito
    item: (id) => (Object.hasOwn(items, id) ? items[id].item : null),
    add(item, savedAt) {
      items[item.id] = { item: { ...item }, savedAt };
      file.save();
    },
    remove(id) {
      delete items[id];
      file.save();
    },
    flush: () => file.flush(),
  };
}
