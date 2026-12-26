import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runScript } from '../lib/prod.mjs';
import { main } from '../set-vercel-env.mjs';

const POOLED =
  'postgresql://owner:s3creto-inventado@ep-falso-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require';
const SECRET = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
const PLAIN = {
  NODE_ENV: 'production',
  APP_URL: 'https://gestora-alumnos.matuserafini.com',
  CORS_ALLOWED_ORIGINS: 'https://gestora-alumnos.matuserafini.com',
};
const ALL = [...SECRET, ...Object.keys(PLAIN)];

const dirs = [];
function project({ linked = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'gestora-vercel-'));
  dirs.push(root);
  if (linked) {
    mkdirSync(join(root, '.vercel'));
    writeFileSync(join(root, '.vercel', 'project.json'), '{"projectId":"p","projectName":"falso"}');
  }
  return root;
}
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function fakes({ existing = [], list, failAdd } = {}) {
  const calls = [];
  const lines = [];
  return {
    calls,
    adds: () => calls.filter((call) => call.args[1] === 'add'),
    output: () => lines.join('\n'),
    deps: {
      root: project(),
      log: (line) => lines.push(line),
      cli: (tool, args, { input } = {}) => {
        calls.push({ tool: tool.split('@')[0], args, input });
        if (args[0] === 'connection-string') return `${POOLED}\n`;
        if (args[1] === 'ls') return list ?? JSON.stringify({ envs: existing });
        if (args[2] === failAdd) throw new Error(`no se pudo guardar "${input}"`);
        return '';
      },
    },
  };
}

const run = (argv, fake) => runScript(main, ['--project-id', 'proyecto-falso', ...argv], fake.deps);
const production = (key) => ({ key, target: ['production'] });

test('sin --yes muestra el plan y no llama a nada', async () => {
  const fake = fakes();
  assert.equal(await run([], fake), 1);
  for (const name of ALL) assert.ok(fake.output().includes(name), name);
  assert.match(fake.output(), /RESEND_API_KEY[\s\S]*MAIL_FROM[\s\S]*GOOGLE_CLIENT_ID/);
  assert.deepEqual(fake.calls, []);
});

test('sin el proyecto de Vercel vinculado no llama a nada', async () => {
  const fake = fakes();
  fake.deps.root = project({ linked: false });
  assert.equal(await run(['--yes'], fake), 1);
  assert.match(fake.output(), /link/);
  assert.deepEqual(fake.calls, []);
});

test('carga todo en producción, por stdin, con los secretos marcados', async () => {
  const fake = fakes();
  assert.equal(await run(['--yes'], fake), 0);

  const neon = fake.calls.find((call) => call.tool === 'neonctl');
  assert.deepEqual(neon.args, ['connection-string', '--project-id', 'proyecto-falso', '--pooled']);
  const adds = fake.adds();
  assert.deepEqual(adds.map((call) => call.args[2]), ALL);
  const values = Object.fromEntries(adds.map((call) => [call.args[2], call.input]));
  for (const { args } of adds) {
    assert.equal(args[3], 'production');
    assert.ok(args.includes(SECRET.includes(args[2]) ? '--sensitive' : '--no-sensitive'), args[2]);
    assert.ok(!args.includes('--force'));
  }
  assert.equal(values.DATABASE_URL, POOLED);
  assert.ok(values.JWT_ACCESS_SECRET.length >= 32 && values.JWT_REFRESH_SECRET.length >= 32);
  assert.notEqual(values.JWT_ACCESS_SECRET, values.JWT_REFRESH_SECRET);
  for (const [name, value] of Object.entries(PLAIN)) assert.equal(values[name], value);

  const args = JSON.stringify(fake.calls.map((call) => call.args));
  for (const name of SECRET) {
    assert.ok(!fake.output().includes(values[name]), `${name} impreso`);
    assert.ok(!args.includes(values[name]), `${name} como argumento`);
  }
  assert.doesNotMatch(fake.output(), /s3creto-inventado/);
});

test('conserva los secretos JWT que ya existen y pisa el resto', async () => {
  const fake = fakes({ existing: ALL.map(production) });
  assert.equal(await run(['--yes'], fake), 0);
  const adds = fake.adds();
  assert.deepEqual(
    adds.map((call) => call.args[2]),
    ALL.filter((name) => !name.startsWith('JWT_')),
  );
  assert.ok(adds.every((call) => call.args.includes('--force')));
  assert.match(fake.output(), /JWT_ACCESS_SECRET.*se conserva[\s\S]*--overwrite-jwt/);
});

test('con --overwrite-jwt los reemplaza', async () => {
  const fake = fakes({ existing: ALL.map(production) });
  assert.equal(await run(['--yes', '--overwrite-jwt'], fake), 0);
  const jwt = fake.adds().filter((call) => call.args[2].startsWith('JWT_'));
  assert.equal(jwt.length, 2);
  assert.ok(jwt.every((call) => call.args.includes('--force')));
});

test('un secreto que solo existe en preview no cuenta como de producción', async () => {
  const fake = fakes({ existing: [{ key: 'JWT_ACCESS_SECRET', target: 'preview' }] });
  assert.equal(await run(['--yes'], fake), 0);
  const access = fake.adds().find((call) => call.args[2] === 'JWT_ACCESS_SECRET');
  assert.ok(!access.args.includes('--force'));
});

test('si no puede saber qué hay cargado, no carga nada', async () => {
  for (const list of ['Error: algo', '{}']) {
    const fake = fakes({ list });
    assert.equal(await run(['--yes'], fake), 1);
    assert.deepEqual(fake.adds(), []);
  }
});

test('un fallo al cargar no muestra el valor', async () => {
  for (const name of ['DATABASE_URL', 'JWT_ACCESS_SECRET']) {
    const fake = fakes({ failAdd: name });
    assert.equal(await run(['--yes'], fake), 1);
    assert.match(fake.output(), /no se pudo guardar "(postgres:\/\/)?\[redactado\]"/);
    assert.ok(!fake.output().includes(fake.adds().at(-1).input), name);
  }
});
