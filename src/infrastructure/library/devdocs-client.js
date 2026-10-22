const TEN_MINUTES = 600000;

/** DevDocs: catálogo em devdocs.io/docs.json; arquivos de cada docset em documents.devdocs.io/<slug>/. */
export function createDevdocsClient({ fetchText, catalogUrl, docsUrl }) {
  async function catalog() {
    const { text } = await fetchText(`${catalogUrl}/docs.json`, { accept: 'application/json' });
    return JSON.parse(text).map(({ name, slug, type, version, release, mtime, db_size }) => ({ name, slug, type, version, release, mtime, db_size }));
  }

  /** `name`: index.json ou db.json, como texto (o docset grande não é parseado duas vezes). */
  async function file(slug, name) {
    const { text } = await fetchText(`${docsUrl}/${slug}/${name}`, { accept: 'application/json', timeoutMs: TEN_MINUTES });
    return text;
  }

  return { catalog, file };
}
