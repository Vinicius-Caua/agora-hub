/** Regressão do container `ia` (ia/server.js) com um `claude` falso: nada de rede nem de cota. */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { waitFor } from './support/ambiente.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-falso-'));
const pidFile = path.join(dir, 'pid');
// `claude` falso: responde à versão; nas outras chamadas grava o pid e fica "pensando" até ser morto.
const fake = path.join(dir, 'claude');
fs.writeFileSync(fake, `#!${process.execPath}\nif (process.argv.includes('--version')) { console.log('9.9.9 (falso)'); process.exit(0); }\nrequire('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nsetInterval(() => {}, 1000);\n`);
fs.chmodSync(fake, 0o755);

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

let server;
let base;
let log = '';
before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['ia/server.js'], { env: { ...process.env, PORT: String(port), CLAUDE_BIN: fake, IA_LOCAL_AUTH: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  await waitFor(() => log.includes('ouvindo'), { what: 'o ia falso subir' });
});
after(() => server?.kill('SIGKILL'));

const curar = (signal) => fetch(`${base}/curar`, { method: 'POST', body: JSON.stringify({ itens: [{ id: 'a', titulo: 't' }] }), signal });

describe('ia/server.js', () => {
  test('o cliente desistiu (reinício do app): o filho do claude é morto', async () => {
    const ctrl = new AbortController();
    const pending = curar(ctrl.signal).catch(() => 'abortado');
    await waitFor(() => fs.existsSync(pidFile), { what: 'o claude falso começar' });
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    assert.ok(alive(pid));
    ctrl.abort();
    assert.equal(await pending, 'abortado');
    await waitFor(() => !alive(pid), { what: 'o filho morrer', timeout: 5000 });
  });

  test('corpo grande demais: 400 sem guardar tudo, e o servidor segue de pé', async () => {
    const big = JSON.stringify({ itens: [{ id: 'a', titulo: 'x'.repeat(300 * 1024) }] });
    const res = await fetch(`${base}/curar`, { method: 'POST', body: big }).catch((e) => ({ status: 'conexão cortada', e }));
    assert.ok(res.status === 400 || res.status === 'conexão cortada', String(res.status));
    assert.equal((await fetch(`${base}/status`)).status, 200);
  });
});
