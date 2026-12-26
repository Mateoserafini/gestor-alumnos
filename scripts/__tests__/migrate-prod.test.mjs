import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runScript } from '../lib/prod.mjs';
import { main } from '../migrate-prod.mjs';

const URL_DIRECTA =
  'postgresql://owner:s3creto-inventado@ep-falso.sa-east-1.aws.neon.tech/neondb?sslmode=require';
const journal = JSON.parse(
  readFileSync(new URL('../../server/src/db/migrations/meta/_journal.json', import.meta.url), 'utf8'),
).entries;
const ALL = journal.at(-1).when;

/** Neon y la base falsos; `events` guarda en qué orden se los usó. */
function fakes({ applied = [0, ALL], failBackup, failMigrate } = {}) {
  const events = [];
  const lines = [];
  const state = [...applied];
  return {
    events,
    output: () => lines.join('\n'),
    deps: {
      log: (line) => lines.push(line),
      cli: (tool, args) => {
        events.push([tool.split('@')[0], ...args]);
        if (args[0] === 'connection-string') return `${URL_DIRECTA}\n`;
        if (failBackup) throw new Error(`sin lugar para ramas (${URL_DIRECTA})`);
        return '';
      },
      db: {
        lastApplied: async (url) => {
          events.push(['lastApplied', url]);
          return state.length > 1 ? state.shift() : state[0];
        },
        migrate: async (url) => {
          events.push(['migrate', url]);
          if (failMigrate) {
            throw new Error('Failed query', {
              cause: new Error('password s3creto-inventado rechazada en ep-falso.sa-east-1.aws.neon.tech'),
            });
          }
        },
      },
    },
  };
}

const run = (argv, fake) => runScript(main, argv, fake.deps);
const PROJECT = ['--project-id', 'proyecto-falso'];
const SECRETS = /s3creto-inventado|ep-falso|postgresql:\/\//;

test('sin --yes ni --dry-run muestra el plan y no toca nada', async () => {
  const fake = fakes();
  assert.equal(await run(PROJECT, fake), 1);
  assert.match(fake.output(), /Plan:[\s\S]*backup[\s\S]*--yes/);
  assert.deepEqual(fake.events, []);
});

test('--dry-run lista las pendientes y no cambia nada', async () => {
  const fake = fakes({ applied: [0] });
  assert.equal(await run([...PROJECT, '--dry-run', '--yes'], fake), 0);
  for (const { tag } of journal) assert.ok(fake.output().includes(tag), tag);
  assert.deepEqual(fake.events, [
    ['neonctl', 'connection-string', '--project-id', 'proyecto-falso'],
    ['lastApplied', URL_DIRECTA],
  ]);
  assert.doesNotMatch(fake.output(), SECRETS);
});

test('--yes hace el backup antes de aplicar y comprueba que no quede nada', async () => {
  const fake = fakes({ applied: [journal[0].when, ALL] });
  assert.equal(await run([...PROJECT, '--yes'], fake), 0);
  assert.deepEqual(
    fake.events.map((event) => event.slice(0, 3).join(' ').split(' --')[0]),
    [
      'neonctl connection-string',
      `lastApplied ${URL_DIRECTA}`.split(' --')[0],
      'neonctl branches create',
      `migrate ${URL_DIRECTA}`.split(' --')[0],
      `lastApplied ${URL_DIRECTA}`.split(' --')[0],
    ],
  );
  const backup = fake.events[2];
  assert.ok(backup.includes('--no-compute'));
  assert.equal(backup[backup.indexOf('--project-id') + 1], 'proyecto-falso');
  const name = backup[backup.indexOf('--name') + 1];
  assert.match(name, /^backup-pre-migrate-\d{8}-\d{6}$/);
  assert.ok(fake.output().includes(name));
  assert.ok(fake.output().includes(journal.at(-1).tag));
  assert.ok(!fake.output().includes(journal[0].tag));
  assert.doesNotMatch(fake.output(), SECRETS);
});

test('sin migraciones pendientes no hace backup ni aplica', async () => {
  const fake = fakes({ applied: [ALL] });
  assert.equal(await run([...PROJECT, '--yes'], fake), 0);
  assert.match(fake.output(), /No hay migraciones pendientes/);
  assert.equal(fake.events.length, 2);
});

test('si el backup falla no aplica nada', async () => {
  const fake = fakes({ applied: [0], failBackup: true });
  assert.equal(await run([...PROJECT, '--yes'], fake), 1);
  assert.ok(!fake.events.some(([kind]) => kind === 'migrate'));
  assert.match(fake.output(), /sin lugar para ramas/);
  assert.doesNotMatch(fake.output(), SECRETS);
});

test('un fallo al aplicar nombra el backup y no muestra la URL ni sus partes', async () => {
  const fake = fakes({ applied: [0], failMigrate: true });
  assert.equal(await run([...PROJECT, '--yes'], fake), 1);
  assert.match(fake.output(), /backup-pre-migrate-/);
  assert.match(fake.output(), /password \[redactado\] rechazada/);
  assert.doesNotMatch(fake.output(), SECRETS);
});

test('si después de aplicar quedan pendientes, falla', async () => {
  const fake = fakes({ applied: [0] });
  assert.equal(await run([...PROJECT, '--yes'], fake), 1);
  assert.match(fake.output(), /quedaron pendientes/);
});
