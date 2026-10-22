import fs from 'node:fs';
import path from 'node:path';
import { stripHtml } from '../domain/text.js';

// Slug do DevDocs (`laravel~5.6`, `node~18_lts`): sem barra, sem começar por ponto (nada de `.`/`..`) e sem `.tmp` (pasta de preparo).
const SAFE_SLUG = /^[\w~-][\w.~-]*$/;
const isSafeSlug = (slug) => typeof slug === 'string' && SAFE_SLUG.test(slug) && !slug.endsWith('.tmp');
const KINDS = ['docs', 'radar', 'licoes', 'noticias'];
const CHUNK = 200;
const tick = () => new Promise((resolve) => setImmediate(resolve));
const noAnchor = (p) => String(p).split('#')[0];

const versionOf = (d) => (String(d.version).match(/\d+/g) || []).map(Number);
function newer(a, b) {
  const [x, y] = [versionOf(a), versionOf(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) > (y[i] ?? -1);
  return false;
}

/** Slug exato, ou (sem versão no nome) o docset mais novo daquela base, ex.: `laravel` -> a versão mais alta. */
export function pickDocset(catalog, spec) {
  const exact = catalog.find((d) => d.slug === spec);
  if (spec.includes('~') && exact) return exact;
  const family = catalog.filter((d) => d.slug.split('~')[0] === spec);
  return family.reduce((best, d) => (!best || newer(d, best) ? d : best), null);
}

/**
 * Biblioteca: documentação do DevDocs baixada para uso offline, indexada na busca única.
 * `devdocs`: { catalog(), file(slug, nome) }; `index`: search-index; `dir`: pasta dos docsets.
 * Cada docset é baixado em <dir>/<slug>.tmp e só vira <dir>/<slug> depois de indexado.
 */
export function createLibrary({ devdocs, index, dir, events = { publish() {} }, sanitize = (html) => html, log = console.log, cacheTtlMs = 3600000, now = Date.now }) {
  const status = new Map(); // slug -> { status, error? } (só o que está em andamento ou falhou)
  const running = new Map();
  const pagesCache = new Map(); // slug -> db.json parseado (os últimos usados)
  let catalogCache = null;

  const root = path.resolve(dir);
  const dirOf = (slug) => path.join(dir, slug);
  /** Defesa extra: o caminho resolvido do docset fica sempre dentro de `dir`. */
  const insideDir = (slug) => path.resolve(root, slug).startsWith(root + path.sep);
  const usable = (slug) => isSafeSlug(slug) && insideDir(slug);
  const tmpOf = (slug) => path.join(dir, `${slug}.tmp`);
  const isReady = (slug) => fs.existsSync(path.join(dirOf(slug), 'db.json'));

  // Sobras de um processo que morreu no meio: pastas .tmp e linhas do índice sem docset pronto.
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.tmp')) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  for (const slug of index.docsets()) if (!isReady(slug)) index.removeDocset(slug);

  function setStatus(slug, state, error) {
    status.set(slug, { status: state, ...(error ? { error } : {}) });
    events.publish('biblioteca', { slug, status: state, ...(error ? { error } : {}) });
  }

  async function catalog() {
    if (catalogCache && now() - catalogCache.at < cacheTtlMs) return catalogCache.list;
    const list = await devdocs.catalog();
    catalogCache = { list, at: now() };
    return list;
  }

  function installed() {
    const ready = fs.readdirSync(dir).filter((n) => !n.endsWith('.tmp') && isReady(n)).map((slug) => ({ slug, status: 'ready' }));
    const others = [...status].filter(([slug, s]) => s.status !== 'ready' && !ready.some((r) => r.slug === slug)).map(([slug, s]) => ({ slug, ...s }));
    return [...ready, ...others];
  }

  /** Indexa em lotes (texto puro e inserção por lote), cedendo o laço de eventos entre eles; só no fim troca o docset. */
  async function indexInChunks(slug, db, indexJson) {
    const titles = new Map();
    for (const e of indexJson.entries || []) if (!titles.has(noAnchor(e.path))) titles.set(noAnchor(e.path), e.name);
    const staging = `${slug}.tmp`;
    try {
      const paths = Object.keys(db);
      for (let i = 0; i < paths.length; i += CHUNK) {
        const pages = paths.slice(i, i + CHUNK).map((p) => ({ path: p, titulo: titles.get(p) || p, texto: stripHtml(db[p]) }));
        index.indexPages(staging, pages);
        await tick();
      }
      index.commitDocset(slug, staging);
    } catch (err) {
      index.removeDocset(staging);
      throw err;
    }
  }

  async function doInstall(slug) {
    const tmp = tmpOf(slug);
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp, { recursive: true });
      setStatus(slug, 'downloading');
      const indexText = await devdocs.file(slug, 'index.json');
      const dbText = await devdocs.file(slug, 'db.json');
      fs.writeFileSync(path.join(tmp, 'index.json'), indexText);
      fs.writeFileSync(path.join(tmp, 'db.json'), dbText);
      setStatus(slug, 'indexing');
      await indexInChunks(slug, JSON.parse(dbText), JSON.parse(indexText));
      fs.rmSync(dirOf(slug), { recursive: true, force: true });
      fs.renameSync(tmp, dirOf(slug));
      pagesCache.delete(slug);
      status.delete(slug);
      events.publish('biblioteca', { slug, status: 'ready' });
      log(`[biblioteca] ${slug} pronto`);
    } catch (err) {
      fs.rmSync(tmp, { recursive: true, force: true });
      if (!isReady(slug)) index.removeDocset(slug);
      setStatus(slug, 'error', err.message);
      log(`[biblioteca] ${slug} falhou: ${err.message}`);
      throw err;
    }
  }

  /** Só slug seguro e que está no catálogo do DevDocs (catálogo fora do ar: não instala). */
  async function canInstall(slug) {
    if (!usable(slug)) return false;
    try {
      return (await catalog()).some((d) => d.slug === slug);
    } catch {
      return false;
    }
  }

  async function checkedInstall(slug) {
    if (!(await canInstall(slug))) throw new Error('Docset inválido ou fora do catálogo');
    return doInstall(slug);
  }

  /** Baixa e indexa. Pedidos simultâneos do mesmo slug esperam a mesma instalação. */
  function install(slug) {
    if (!usable(slug)) return Promise.reject(new Error('Docset inválido'));
    if (!running.has(slug)) running.set(slug, checkedInstall(slug).finally(() => running.delete(slug)));
    return running.get(slug);
  }

  /** Só apaga o que está instalado (ou em andamento/erro) e dentro de `dir`. */
  function remove(slug) {
    if (!usable(slug)) return false;
    const had = isReady(slug) || status.has(slug);
    if (!had) return false;
    index.removeDocset(slug);
    fs.rmSync(dirOf(slug), { recursive: true, force: true });
    pagesCache.delete(slug);
    status.delete(slug);
    return true;
  }

  function pagesOf(slug) {
    if (!pagesCache.has(slug)) {
      pagesCache.set(slug, JSON.parse(fs.readFileSync(path.join(dirOf(slug), 'db.json'), 'utf8')));
      if (pagesCache.size > 3) pagesCache.delete(pagesCache.keys().next().value);
    }
    return pagesCache.get(slug);
  }

  /** HTML (sanitizado) da página; null se o docset ou a página não existe. */
  function page(slug, pagePath) {
    if (!usable(slug) || !isReady(slug)) return null;
    const key = noAnchor(pagePath);
    const pages = pagesOf(slug);
    return Object.hasOwn(pages, key) ? sanitize(pages[key], { slug, path: key }) : null;
  }

  function search(q, { tipos, limit = 30 } = {}) {
    const kinds = (tipos || []).filter((t) => KINDS.includes(t));
    return index.search(q, { kinds: kinds.length ? kinds : undefined, limit });
  }

  /** Baixa os docsets que faltam, um de cada vez; um que falha não impede os outros. */
  async function ensurePreselected(specs) {
    let list;
    try {
      list = await catalog();
    } catch (err) {
      log(`[biblioteca] catálogo indisponível: ${err.message}`);
      return;
    }
    const slugs = [...new Set(specs.map((s) => pickDocset(list, s)?.slug).filter(Boolean))];
    for (const slug of slugs) {
      if (isReady(slug)) continue;
      await install(slug).catch(() => {});
      await tick();
    }
  }

  return { catalog, canInstall, installed, install, remove, page, search, ensurePreselected };
}
