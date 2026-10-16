import fs from 'node:fs';

/** Documento JSON em disco com gravação atrasada (junta várias mudanças) e troca atômica. */
export class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    this.data = fallback;
    this.timer = null;
    try {
      this.data = { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch {
      /* primeiro uso */
    }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 500);
  }

  flush() {
    clearTimeout(this.timer);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}
