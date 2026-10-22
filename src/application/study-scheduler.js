/**
 * Relógio do Radar: a cada `tickMs` (1 min), coleta só as fontes devidas pelo ritmo de cada uma
 * (domain/source-pacing.js). `runNow(true)` é o Atualizar: força todas, menos o Reddit recente.
 * O Reddit vai por último, para a fila lenta dele não segurar as outras fontes.
 * `fontes()` é relido a cada volta (editar o catálogo vale sem reiniciar).
 */
import { dueSources, forcedSources } from '../domain/source-pacing.js';
import { isReddit } from '../domain/study-source.js';

const redditLast = (fontes) => [...fontes.filter((f) => !isReddit(f)), ...fontes.filter(isReddit)];

export function createStudyScheduler({ collectSome, fontes, statusOf, now = Date.now, tickMs = 60000, log = console.log }) {
  let timer = null;

  function pick(force) {
    const list = fontes();
    const statusById = Object.fromEntries(list.map((f) => [f.id, statusOf(f.id)]));
    return redditLast((force ? forcedSources : dueSources)(list, statusById, now()));
  }

  /** Síncrono até chamar collectSome: quem chamou já vê a coleta em andamento. */
  function runNow(force = false) {
    const list = pick(force);
    if (!list.length) return Promise.resolve([]);
    return collectSome(list, force ? 'manual' : 'relógio');
  }

  return {
    start() {
      // Uma volta que falha (catálogo ilegível, coleta que rejeita) só vai para o log: nunca derruba o processo.
      const tick = () => Promise.resolve().then(() => runNow(false)).catch((err) => log(`[estudos] relógio do Radar falhou: ${err.message}`));
      timer ||= setInterval(tick, tickMs);
      return timer;
    },
    runNow,
  };
}
