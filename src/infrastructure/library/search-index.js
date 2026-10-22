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
 * As colunas kind/ref/docset do FTS não têm índice: filtrar por elas varre a tabela inteira (e a
 * documentação tem milhares de páginas). Por isso `refs` (tabela comum, com chave) guarda o rowid de
 * cada linha e o docset atual, e `docsets` guarda os slugs: nenhuma escrita varre o FTS.
 */
export function createSearchIndex(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`create virtual table if not exists busca using fts5(
    kind unindexed, ref unindexed, docset unindexed, titulo, texto, tokenize = 'unicode61 remove_diacritics 2')`);
  const fresh = !db.prepare("select 1 from sqlite_master where name = 'refs'").get();
  db.exec(`create table if not exists refs (kind text not null, ref text not null, docset text not null, rid integer not null,
      primary key (kind, ref, docset)) without rowid;
    create index if not exists refs_docset on refs (docset, kind);
    create unique index if not exists refs_rid on refs (rid);
    create table if not exists docsets (slug text primary key) without rowid;`);
  // Banco anterior à tabela lateral: uma varredura só, na primeira abertura.
  if (fresh) {
    db.exec(`insert or ignore into refs (kind, ref, docset, rid) select kind, ref, docset, rowid from busca;
      insert or ignore into docsets (slug) select distinct docset from refs where kind = 'docs';`);
  }

  const insertFts = db.prepare('insert into busca (kind, ref, docset, titulo, texto) values (?, ?, ?, ?, ?)');
  const insertRef = db.prepare('insert or replace into refs (kind, ref, docset, rid) values (?, ?, ?, ?)');
  const findRid = db.prepare('select rid from refs where kind = ? and ref = ? and docset = ?');
  const deleteFts = db.prepare('delete from busca where rowid = ?');
  const deleteRef = db.prepare('delete from refs where kind = ? and ref = ? and docset = ?');
  const ridsOfDocset = db.prepare("select rid from refs where docset = ? and kind = 'docs'");
  const dropDocsetRefs = db.prepare("delete from refs where docset = ? and kind = 'docs'");
  const promoteRefs = db.prepare("update refs set docset = ? where docset = ? and kind = 'docs'");
  const addDocset = db.prepare('insert or ignore into docsets (slug) values (?)');
  const dropDocsetRow = db.prepare('delete from docsets where slug = ?');
  const refsOfKind = db.prepare("select ref from refs where kind = ? and docset = ''");

  function insert(kind, ref, docset, titulo, texto) {
    const { lastInsertRowid } = insertFts.run(kind, ref, docset, titulo, texto);
    insertRef.run(kind, ref, docset, lastInsertRowid);
  }

  function dropRow(kind, ref, docset) {
    const row = findRid.get(kind, ref, docset);
    if (!row) return;
    deleteFts.run(row.rid);
    deleteRef.run(kind, ref, docset);
  }

  function dropDocset(slug) {
    for (const { rid } of ridsOfDocset.all(slug)) deleteFts.run(rid);
    dropDocsetRefs.run(slug);
    dropDocsetRow.run(slug);
  }

  /** Troca o docset nas refs (a coluna docset do FTS fica com o nome de preparo: a busca lê o docset das refs). */
  function promote(slug, staging) {
    promoteRefs.run(slug, staging);
    dropDocsetRow.run(staging);
    addDocset.run(slug);
  }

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
      dropDocset(slug);
      addDocset.run(slug);
      for (const p of pages) insert('docs', p.path, slug, p.titulo || p.path, p.texto || '');
    });
  }

  /** Um lote de páginas (docset de preparo, p.ex. `slug.tmp`), numa transação. */
  function indexPages(docset, pages) {
    transaction(() => {
      addDocset.run(docset);
      for (const p of pages) insert('docs', p.path, docset, p.titulo || p.path, p.texto || '');
    });
  }

  /** Troca atômica: as linhas antigas de `slug` saem e as de preparo passam a ser `slug`. */
  function commitDocset(slug, staging) {
    transaction(() => {
      dropDocset(slug);
      promote(slug, staging);
    });
  }

  const removeDocset = (slug) => transaction(() => dropDocset(slug));

  /** Upsert por ref (kind: radar | licoes | noticias). */
  function indexItems(kind, items) {
    transaction(() => {
      for (const it of items) {
        dropRow(kind, String(it.ref), '');
        insert(kind, String(it.ref), '', it.titulo || '', it.texto || '');
      }
    });
  }

  /** Tira itens (radar | licoes | noticias) que saíram do repositório. */
  function removeItems(kind, refs) {
    transaction(() => {
      for (const ref of refs) dropRow(kind, String(ref), '');
    });
  }

  /** Refs indexadas de um tipo de item (sem docset). */
  const refs = (kind) => refsOfKind.all(kind).map((r) => r.ref);

  function search(text, { kinds, limit = 30 } = {}) {
    const query = toFtsQuery(text);
    if (!query) return [];
    const filter = kinds?.length ? ` and busca.kind in (${kinds.map(() => '?').join(',')})` : '';
    const sql = `select busca.kind, busca.ref, refs.docset, busca.titulo,
        snippet(busca, 4, '${MARK_OPEN}', '${MARK_CLOSE}', '…', 16) as trecho
      from busca join refs on refs.rid = busca.rowid where busca match ?${filter} order by rank limit ?`;
    try {
      const rows = db.prepare(sql).all(query, ...(kinds || []), limit);
      return rows.map(({ docset, trecho, ...r }) => ({ ...r, trecho: safeSnippet(trecho), ...(docset ? { docset } : {}) }));
    } catch {
      return [];
    }
  }

  const listDocsets = db.prepare('select slug from docsets');
  const docsets = () => listDocsets.all().map((r) => r.slug);

  return { indexDocset, indexPages, commitDocset, removeDocset, indexItems, removeItems, refs, search, docsets };
}
