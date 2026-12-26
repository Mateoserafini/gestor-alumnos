import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runScript } from '../lib/prod.mjs';
import { loadSeed, main } from '../seed-demo-prod.mjs';

const URL_DIRECTA =
  'postgresql://owner:s3creto-inventado@ep-falso.sa-east-1.aws.neon.tech/neondb?sslmode=require';
const PASSWORD = 'clave-demo-inventada-1';
const ROWS = { users: 3, sessions: 2, courses: 4, students: 50, grades: 200 };

/** Neon falso y sin base; la regla de la contraseña es la verdadera. */
function fakes({ password = PASSWORD, fail } = {}) {
  const calls = [];
  const seeded = [];
  const lines = [];
  return {
    calls,
    seeded,
    output: () => lines.join('\n'),
    deps: {
      env: password === null ? {} : { DEMO_PASSWORD: password },
      log: (line) => lines.push(line),
      cli: (tool, args) => {
        calls.push([tool.split('@')[0], ...args]);
        return `${URL_DIRECTA}\n`;
      },
      load: async () => ({
        ...(await loadSeed()),
        seedProductionDemo: async (options) => {
          seeded.push(options);
          if (fail) throw fail;
          return { courses: 6, students: 122, grades: 900, otherRows: { before: ROWS, after: ROWS } };
        },
      }),
    },
  };
}

const run = (argv, fake) => runScript(main, ['--project-id', 'proyecto-falso', ...argv], fake.deps);

test('sin --yes muestra el plan y no toca nada', async () => {
  const fake = fakes();
  assert.equal(await run([], fake), 1);
  assert.match(fake.output(), /Plan:[\s\S]*demo@gestora-alumnos\.matuserafini\.com[\s\S]*--yes/);
  assert.deepEqual([fake.calls, fake.seeded], [[], []]);
});

for (const [name, password] of [
  ['falta', null],
  ['es corta', 'corta12'],
  ['es la local', 'demo-gestora-2026'],
]) {
  test(`si la contraseña ${name}, no contacta a Neon`, async () => {
    const fake = fakes({ password });
    assert.equal(await run(['--yes'], fake), 1);
    assert.match(fake.output(), /DEMO_PASSWORD|contraseña/);
    assert.deepEqual([fake.calls, fake.seeded], [[], []]);
  });
}

test('arma la cuenta con la URL directa y muestra la prueba de que no tocó otras', async () => {
  const fake = fakes();
  assert.equal(await run(['--yes'], fake), 0);
  assert.deepEqual(fake.calls, [['neonctl', 'connection-string', '--project-id', 'proyecto-falso']]);
  assert.deepEqual(fake.seeded, [{ url: URL_DIRECTA, password: PASSWORD }]);
  assert.match(fake.output(), /6 cursos, 122 alumnos/);
  assert.match(fake.output(), /otras cuentas[\s\S]*antes[\s\S]*users 3[\s\S]*después[\s\S]*users 3/);
  assert.doesNotMatch(fake.output(), /s3creto-inventado|ep-falso|clave-demo-inventada/);
});

test('saca DEMO_PASSWORD del entorno antes de cargar nada o abrir otro proceso', async () => {
  const fake = fakes();
  const { env, cli, load } = fake.deps;
  const inherited = [];
  fake.deps.load = () => {
    inherited.push(env.DEMO_PASSWORD);
    return load();
  };
  fake.deps.cli = (...args) => {
    inherited.push(env.DEMO_PASSWORD);
    return cli(...args);
  };
  assert.equal(await run(['--yes'], fake), 0);
  assert.deepEqual(inherited, [undefined, undefined]);
  assert.equal(fake.seeded[0].password, PASSWORD);
});

test('un fallo de la base no muestra la consulta, sus parámetros ni la URL', async () => {
  const fail = new Error('Failed query: insert into users\nparams: $2b$12$hashinventado', {
    cause: new Error(`sin conexión a ${URL_DIRECTA}`),
  });
  const fake = fakes({ fail });
  assert.equal(await run(['--yes'], fake), 1);
  assert.match(fake.output(), /sin conexión a/);
  assert.doesNotMatch(fake.output(), /hashinventado|Failed query|s3creto-inventado|ep-falso/);
});
