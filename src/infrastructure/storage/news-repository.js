import path from 'node:path';
import { JsonFile } from './json-file.js';

/** store.json: notícias recentes + metadados (edição, status das fontes, última coleta). */
export function createNewsRepository(dataDir) {
  const file = new JsonFile(path.join(dataDir, 'store.json'), {
    items: {},
    meta: { editionAt: null, editionDate: null, lastFetchAt: null, sources: {} },
  });
  const { items, meta } = file.data;

  return {
    all: () => Object.values(items),
    get: (id) => items[id] || null,
    put: (item) => (items[item.id] = item),
    remove: (id) => delete items[id],
    meta: () => meta,
    updateMeta: (patch) => Object.assign(meta, patch),
    sourceStatus: (id) => meta.sources[id] || null,
    /** Mescla com o status anterior (uma falha mantém a última contagem conhecida). */
    setSourceStatus: (id, status) => (meta.sources[id] = { ...meta.sources[id], ...status }),
    forgetSourcesExcept(ids) {
      const keep = new Set(ids);
      for (const id of Object.keys(meta.sources)) if (!keep.has(id)) delete meta.sources[id];
    },
    save: () => file.save(),
    flush: () => file.flush(),
  };
}
