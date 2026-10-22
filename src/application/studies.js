/**
 * Feira de Estudos, Radar: lista o que a coleta de estudos guardou (store próprio,
 * separado das notícias) e limpa os resumos que só têm o rodapé do agregador.
 * Quais fontes coletar em cada vez é do relógio do Radar (study-scheduler.js).
 */
import { needsTranslation } from '../domain/news-item.js';
import { blendScore, scoreItem } from '../domain/relevance.js';
import { groupStories } from '../domain/story-groups.js';
import { intervalOf } from '../domain/study-source.js';

const HOUR = 3600000;

/** Rodapés sem conteúdo: Reddit ("submitted by /u/x [link] [comments]") e Hacker News ("Comments"). */
const NOISE = [/\s*submitted by\s+\/u\/\S+\s*(\[link\])?\s*(\[(comments|comentários)\])?\s*$/i, /^\s*(article url:.*)?\s*comments( url:.*)?\s*$/i];

export const cleanSummary = (summary = '') => NOISE.reduce((s, re) => s.replace(re, ''), summary).trim();

export function createStudies({ repo, collect, translateHeadlines = async () => 0, translator = { enabled: false }, readSources = () => [], readPerfil = () => ({}), onCollected = () => {}, retentionDays, now = Date.now, log = console.log }) {
  let current = null; // coleta (e disparo da tradução) em andamento
  let startedAt = null;
  let collecting = 0; // quantas fontes a coleta em andamento escolheu
  let translating = false;

  function list() {
    const since = now() - retentionDays * 24 * HOUR;
    return repo
      .all()
      .filter((item) => Date.parse(item.publishedAt) >= since)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((item) => ({ ...item, summary: cleanSummary(item.summary) }));
  }

  function compute(perfil, pesos) {
    const weightOf = (item) => pesos.get(item.sourceId) || 0;
    const t = now();
    return groupStories(list(), { weightOf }).flatMap(({ lead, others }) => {
      const members = [lead, ...others];
      return members.map((item) => ({ ...item, grupoId: lead.id, score: blendScore(scoreItem(item, perfil, { now: t, groupSize: members.length, sourceWeight: weightOf(item) }), item.notaIa) }));
    });
  }

  let memo = { key: null, list: [] };
  // Sem `revision` no repositório não há como saber se mudou: recalcula sempre.
  const revisionOf = () => (repo.revision ? repo.revision() : Symbol('sem-revisao'));

  /**
   * Itens com `grupoId` (id do líder da mesma história em várias fontes) e `score` (relevância para o perfil).
   * Perfil e pesos das fontes são relidos a cada pedido; o cálculo só refaz quando o repositório
   * (revisão), o perfil, os pesos ou o minuto mudam.
   */
  function ranked() {
    const perfil = readPerfil();
    const fontes = readSources();
    const pesos = new Map(fontes.map((f) => [f.id, Number(f.peso) || 0]));
    const key = [revisionOf(), JSON.stringify(perfil), JSON.stringify([...pesos]), Math.floor(now() / 60000)];
    const same = memo.key && key.every((k, i) => k === memo.key[i]);
    if (!same) memo = { key, list: compute(perfil, pesos) };
    return memo.list.slice();
  }

  /** Fontes com o status da última coleta (para o painel de fontes da feira). */
  function sources() {
    const kept = new Map();
    for (const item of repo.all()) kept.set(item.sourceId, (kept.get(item.sourceId) || 0) + 1);
    return readSources().map((f) => ({
      id: f.id,
      nome: f.nome,
      tema: f.tema,
      area: f.area,
      familia: f.familia,
      tipo: f.tipo,
      url: f.url,
      intervalMin: intervalOf(f),
      status: repo.sourceStatus(f.id),
      kept: kept.get(f.id) || 0,
    }));
  }

  const pendingTranslation = () => (translator.enabled ? repo.all().filter((item) => needsTranslation(item, translator.target)).length : 0);

  const meta = () => ({
    lastFetchAt: repo.meta().lastFetchAt,
    fetching: Boolean(current) || collect.isRunning(),
    startedAt,
    collecting,
    translating,
    pendingTranslation: pendingTranslation(),
    retentionDays,
    fontes: sources(),
  });

  /** Traduz em lotes, em segundo plano; cada lote pronto é salvo e aparece no próximo feed. Um ciclo por vez. */
  async function translatePending() {
    if (translating || !translator.enabled) return 0;
    translating = true;
    try {
      const done = await translateHeadlines(() => repo.save());
      if (done) log(`[estudos] ${done} itens traduzidos`);
      return done;
    } catch (err) {
      log(`[estudos] tradução falhou: ${err.message}`);
      return 0;
    } finally {
      translating = false;
    }
  }

  async function collectAndTranslate(reason, selected) {
    startedAt = new Date(now()).toISOString();
    collecting = selected ? selected.length : readSources().length;
    try {
      const fresh = await collect.run(selected);
      onCollected(fresh);
      log(`[estudos] coleta (${reason}, ${selected ? selected.length : 'todas as'} fontes): ${fresh.length} novos`);
      return fresh;
    } catch (err) {
      log(`[estudos] coleta (${reason}) falhou: ${err.message}`);
      return [];
    } finally {
      translatePending(); // sem await: o feed não espera a tradução
    }
  }

  const mergeSelected = (a, b) => {
    if (!a || !b) return undefined; // alguma quer todas
    return [...new Map([...a, ...b].map((f) => [f.id, f])).values()];
  };
  let queued = null; // Atualizar (manual) que chegou durante uma coleta: { selected, waiters }

  /** A coleta e, se chegou Atualizar enquanto rodava, uma só volta extra com a lista forçada. */
  async function cycle(reason, selected) {
    let fresh = await collectAndTranslate(reason, selected);
    while (queued) {
      const q = queued;
      queued = null;
      fresh = await collectAndTranslate('manual', q.selected);
      q.waiters.forEach((resolve) => resolve(fresh));
    }
    return fresh;
  }

  /**
   * Coleta (`selected`: só estas fontes; sem ela, todas) e espera.
   * Chamadas simultâneas reaproveitam a mesma execução; só o Atualizar (manual) não é engolido:
   * ele entra numa única volta extra, depois da atual, com a lista forçada (várias se juntam).
   * `fetching` fica ligado até essa volta acabar.
   */
  function refresh(reason, selected) {
    if (!current) {
      current = cycle(reason, selected).finally(() => (current = null));
      return current;
    }
    if (reason !== 'manual') return current;
    if (queued) queued.selected = mergeSelected(queued.selected, selected);
    else queued = { selected, waiters: [] };
    return new Promise((resolve) => queued.waiters.push(resolve));
  }

  function find(id) {
    const item = repo.get(id);
    return item && { ...item, summary: cleanSummary(item.summary) };
  }

  /** grupoId da história do item (o próprio id se ele não está mais no feed). */
  const grupoOf = (id) => ranked().find((item) => item.id === id)?.grupoId || id;

  return { feed: () => ({ items: ranked(), meta: meta() }), ranked, meta, refresh, translatePending, find, grupoOf };
}
