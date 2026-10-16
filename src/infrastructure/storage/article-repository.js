import fs from 'node:fs';
import path from 'node:path';

/** articles/<id>.json: texto completo extraído das matérias. */
export function createArticleRepository(dataDir) {
  const dir = path.join(dataDir, 'articles');
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (id) => path.join(dir, `${id.replace(/[^a-f0-9]/gi, '')}.json`);

  return {
    read(id) {
      try {
        return JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
      } catch {
        return null;
      }
    },
    write: (article) => fs.writeFileSync(fileOf(article.id), JSON.stringify(article)),
    remove: (id) => fs.rmSync(fileOf(id), { force: true }),
  };
}
