import path from 'node:path';
import { JsonFile } from './json-file.js';

/** fila.json: os jobs de lição em ordem de chegada (a fila sobrevive ao reinício). */
export function createLessonQueueRepository(dir) {
  const file = new JsonFile(path.join(dir, 'fila.json'), { jobs: [] });
  return { jobs: file.data.jobs, save: () => file.save(), flush: () => file.flush() };
}
