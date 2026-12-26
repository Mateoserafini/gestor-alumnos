import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOptions, runCli, runScript } from '../lib/prod.mjs';
import { fakeNpx } from './fake-npx.mjs';

test('runCli llama a la CLI con la versión fijada y le pasa el valor por stdin', () => {
  const npx = fakeNpx({ stdout: 'listo\n' });
  try {
    const out = runCli('herramienta@1.2.3', ['env', 'add', 'NOMBRE'], { input: 'un valor & raro' });
    assert.equal(out, 'listo\n');
    assert.deepEqual(npx.calls(), [
      { args: ['-y', 'herramienta@1.2.3', 'env', 'add', 'NOMBRE'], input: 'un valor & raro' },
    ]);
  } finally {
    npx.remove();
  }
});

test('runCli no le pasa DEMO_PASSWORD a la CLI', () => {
  const npx = fakeNpx({ stdout: 'listo\n' });
  const previous = process.env.DEMO_PASSWORD;
  process.env.DEMO_PASSWORD = 'clave-demo-inventada-1';
  try {
    runCli('herramienta@1.2.3', ['env', 'ls']);
    assert.equal(npx.calls()[0].demoPassword, undefined);
    // El proceso que la llama la conserva.
    assert.equal(process.env.DEMO_PASSWORD, 'clave-demo-inventada-1');
  } finally {
    if (previous === undefined) delete process.env.DEMO_PASSWORD;
    else process.env.DEMO_PASSWORD = previous;
    npx.remove();
  }
});

test('un fallo de la CLI sale sin URL de conexión', async () => {
  const npx = fakeNpx({ status: 2, stderr: 'no anda postgres://u:clave@host.example/db' });
  const lines = [];
  try {
    const code = await runScript(() => runCli('neonctl@1', ['branches', 'create']), [], {
      log: (line) => lines.push(line),
    });
    assert.equal(code, 1);
    assert.match(lines.join('\n'), /neonctl branches create falló: no anda postgres:\/\/\[redactado\]/);
    assert.doesNotMatch(lines.join('\n'), /clave|host\.example/);
  } finally {
    npx.remove();
  }
});

test('el id del proyecto de Neon es obligatorio y no admite otra cosa', () => {
  assert.equal(parseOptions(['--project-id', 'small-night-123'], {}).projectId, 'small-night-123');
  for (const argv of [[], ['--project-id', 'a b'], ['--project-id', 'x&calc'], ['--otra']]) {
    assert.throws(() => parseOptions(argv, {}), /project-id|otra/);
  }
});
