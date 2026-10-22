/**
 * Fila persistente de lições: um worker gera uma por vez, na ordem de chegada.
 * Job: { id, grupoId, status: 'queued' | 'running' | 'failed', enqueuedAt, error? }.
 * Pronta, a lição está no cache (study-lesson) e o job sai da fila.
 * `repo.jobs` é a lista (gravada por `repo.save()`); `generate(id)` gera e guarda a lição;
 * `groupOf(id)` dá o grupoId da história (a mesma história em duas fontes entra uma vez só).
 */
export function createLessonQueue({ repo, generate, groupOf = (id) => id, now = Date.now, log = console.log }) {
  const jobs = repo.jobs;
  let working = false;

  const active = () => jobs.filter((j) => j.status !== 'failed');
  const findJob = (id, grupoId = groupOf(id)) => jobs.find((j) => j.id === id || j.grupoId === grupoId);

  function view(job) {
    if (!job) return null;
    if (job.status === 'failed') return { status: 'failed', posicao: null, error: job.error };
    return { status: job.status, posicao: active().indexOf(job) };
  }

  const status = (id) => view(findJob(id));

  const drop = (job) => jobs.splice(jobs.indexOf(job), 1);

  async function runOne(job) {
    job.status = 'running';
    repo.save();
    try {
      const lesson = await generate(job.id);
      if (!lesson) throw new Error('Item de estudo não encontrado');
      drop(job);
    } catch (err) {
      Object.assign(job, { status: 'failed', error: err.message });
      log(`[estudos] lição ${job.id} falhou: ${err.message}`);
    }
    repo.save();
  }

  /** Worker único: pega o primeiro da fila até esvaziar. */
  async function pump() {
    if (working) return;
    working = true;
    try {
      for (let job = jobs.find((j) => j.status === 'queued'); job; job = jobs.find((j) => j.status === 'queued')) await runOne(job);
    } finally {
      working = false;
    }
  }

  /** Entra no fim da fila (ou devolve o lugar do que já está lá). Falha antiga é refeita. */
  function enqueue(id) {
    const grupoId = groupOf(id);
    const found = findJob(id, grupoId);
    if (found?.status === 'failed') drop(found);
    else if (found) return view(found);
    const job = { id, grupoId, status: 'queued', enqueuedAt: new Date(now()).toISOString() };
    jobs.push(job);
    repo.save();
    pump();
    return view(job);
  }

  /** No início, o que ficou "running" de um reinício volta para a fila e é refeito. */
  function start() {
    for (const job of jobs) if (job.status === 'running') job.status = 'queued';
    repo.save();
    pump();
  }

  return { enqueue, status, start };
}
