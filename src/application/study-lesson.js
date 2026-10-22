import fs from 'node:fs';
import path from 'node:path';

const SAFE_ID = /^[\w-]+$/;

/**
 * Lição gerada pelo Claude para um item de Estudos. Cada lição é gerada uma vez só e
 * guardada em <dir>/<id>.json; `docs(item)` traz até 3 trechos da Biblioteca para o Claude citar; pedidos simultâneos do mesmo id esperam a mesma geração.
 */
export function createStudyLesson({ dir, ia, find, docs = () => [], onSaved = () => {}, now = Date.now }) {
  const running = new Map();
  fs.mkdirSync(dir, { recursive: true });

  const fileOf = (id) => path.join(dir, `${id}.json`);

  function cached(id) {
    if (!SAFE_ID.test(id)) return null;
    try {
      return JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
    } catch {
      return null;
    }
  }

  async function generate(item) {
    const started = now();
    let trechosDoc = [];
    try {
      trechosDoc = docs(item) || []; // sem trechos a lição sai igual: a Biblioteca é só um reforço
    } catch {}
    const licao = await ia.lesson({ titulo: item.title, link: item.link, resumo: item.summary, fonte: item.source, tema: item.area, trechosDoc });
    const saved = { id: item.id, geradaEm: new Date(now()).toISOString(), segundos: Math.round((now() - started) / 1000), item: { title: item.title, link: item.link, source: item.source }, licao };
    fs.writeFileSync(fileOf(item.id), JSON.stringify(saved, null, 2));
    onSaved(saved);
    return saved;
  }

  /** Lição do cache, ou gera. null = item desconhecido. */
  async function getOrCreate(id) {
    const hit = cached(id);
    if (hit) return hit;
    const item = find(id);
    if (!item) return null;
    if (!running.has(id)) running.set(id, generate(item).finally(() => running.delete(id)));
    return running.get(id);
  }

  /** Apaga a lição guardada para gerar de novo (ex.: quiz no formato antigo). */
  function discard(id) {
    if (!SAFE_ID.test(id)) return false;
    try {
      fs.rmSync(fileOf(id));
      return true;
    } catch {
      return false;
    }
  }

  return { cached, getOrCreate, discard };
}
