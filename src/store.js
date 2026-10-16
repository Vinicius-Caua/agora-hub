import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

/**
 * Armazenamento simples em arquivos JSON dentro de DATA_DIR (volume do Docker).
 *  - store.json      → notícias recentes + metadados (edição, status das fontes)
 *  - favorites.json  → favoritos (cópia completa, nunca expiram)
 *  - articles/<id>.json → texto completo extraído das matérias
 */
class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    this.data = fallback;
    this.timer = null;
    try {
      this.data = { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch {
      /* primeiro uso */
    }
  }
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 500);
  }
  flush() {
    clearTimeout(this.timer);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}

fs.mkdirSync(path.join(config.dataDir, 'articles'), { recursive: true });

export const db = new JsonFile(path.join(config.dataDir, 'store.json'), {
  items: {},
  meta: { editionAt: null, editionDate: null, lastFetchAt: null, sources: {} },
});
export const favs = new JsonFile(path.join(config.dataDir, 'favorites.json'), { items: {} });

const articlePath = (id) => path.join(config.dataDir, 'articles', `${id.replace(/[^a-f0-9]/gi, '')}.json`);

export function readArticle(id) {
  try {
    return JSON.parse(fs.readFileSync(articlePath(id), 'utf8'));
  } catch {
    return null;
  }
}

export function writeArticle(id, article) {
  fs.writeFileSync(articlePath(id), JSON.stringify(article));
}

/** Remove notícias antigas (exceto favoritas) e o texto salvo delas. */
export function prune(shouldDrop = () => false) {
  const cutoff = Date.now() - config.retentionDays * 86400000;
  let removed = 0;
  for (const [id, item] of Object.entries(db.data.items)) {
    const t = Date.parse(item.publishedAt || item.firstSeenAt);
    if (t < cutoff || shouldDrop(item)) {
      delete db.data.items[id];
      if (!favs.data.items[id]) fs.rmSync(articlePath(id), { force: true });
      removed++;
    }
  }
  if (removed) db.save();
  return removed;
}

export function flushAll() {
  db.flush();
  favs.flush();
}
