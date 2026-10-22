import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { toFtsQuery } from '../../domain/fts-query.js';

const MARK_OPEN = '\u0001';
const MARK_CLOSE = '\u0002';
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** O texto do trecho é escapado; só o <mark> do snippet() sobrevive. */
const safeSnippet = (s) => escapeHtml(String(s)).replaceAll(MARK_OPEN, '<mark>').replaceAll(MARK_CLOSE, '</mark>');

/**
 * Índice único de busca (SQLite FTS5, `node:sqlite`): docs, radar, lições e notícias na mesma tabela.
 * Linha = { kind, ref, docset, titulo, texto }. Docs: ref = caminho da página, docset = slug.
 */
export function createSearchIndex(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`create virtual table if not exists busca using fts5(
    kind unindexed, ref unindexed, docset unindexed, titulo, texto, tokenize = 'unicode61 remove_diacritics 2')`);
  const insert = db.prepare('insert into busca (kind, ref, docset, titulo, texto) values (?, ?, ?, ?, ?)');
  const dropItem = db.prepare('delete from busca where kind = ? and ref = ? and docset = ?');
  const promote = db.prepare("update busca set docset = ? where kind = 'docs' and docset = ?");
  const dropDocset = db.prepare("delete from busca where kind = 'docs' and docset = ?");

  function transaction(work) {
    db.exec('begin');
    try {
      work();
      db.exec('commit');
    } catch (err) {
      db.exec('rollback');
      throw err;
    }
  }

  /** Troca todas as páginas do docset numa transação só: ou entra tudo, ou nada. */
  function indexDocset(slug, pages) {
    transaction(() => {
      dropDocset.run(slug);
      for (const p of pages) insert.run('docs', p.path, slug, p.titulo || p.path, p.texto || '');
    });
  }

  /** Um lote de páginas (docset de preparo, p.ex. `slug.tmp`), numa transação. */
  function indexPages(docset, pages) {
    transaction(() => {
      for (const p of pages) insert.run('docs', p.path, docset, p.titulo || p.path, p.texto || '');
    });
  }

  /** Troca atômica: as linhas antigas de `slug` saem e as de preparo passam a ser `slug`. */
  function commitDocset(slug, staging) {
    transaction(() => {
      dropDocset.run(slug);
      promote.run(slug, staging);
    });
  }

  const removeDocset = (slug) => void dropDocset.run(slug);

  /** Upsert por ref (kind: radar | licoes | noticias). */
  function indexItems(kind, items) {
    transaction(() => {
      for (const it of items) {
        dropItem.run(kind, String(it.ref), '');
        insert.run(kind, String(it.ref), '', it.titulo || '', it.texto || '');
      }
    });
  }

  function search(text, { kinds, limit = 30 } = {}) {
    const query = toFtsQuery(text);
    if (!query) return [];
    const filter = kinds?.length ? ` and kind in (${kinds.map(() => '?').join(',')})` : '';
    const sql = `select kind, ref, docset, titulo, snippet(busca, 4, '${MARK_OPEN}', '${MARK_CLOSE}', '…', 16) as trecho
      from busca where busca match ?${filter} order by rank limit ?`;
    try {
      const rows = db.prepare(sql).all(query, ...(kinds || []), limit);
      return rows.map(({ docset, trecho, ...r }) => ({ ...r, trecho: safeSnippet(trecho), ...(docset ? { docset } : {}) }));
    } catch {
      return [];
    }
  }

  const docsets = () => db.prepare("select distinct docset from busca where kind = 'docs'").all().map((r) => r.docset);

  return { indexDocset, indexPages, commitDocset, removeDocset, indexItems, search, docsets };
}
