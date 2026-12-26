// Aplica las migraciones pendientes a la base de producción (Neon), con una rama de backup antes.
// Uso: node scripts/migrate-prod.mjs --project-id <id> (--dry-run | --yes)
// Necesita neonctl con la sesión iniciada. La URL directa se pide a Neon y no sale de este proceso.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEONCTL, neonUrl, parseOptions, runCli, runScript } from './lib/prod.mjs';

const JOURNAL = new URL('../server/src/db/migrations/meta/_journal.json', import.meta.url);
const DB_TIMEOUT_MS = 30_000; // Neon puede tardar en despertar

export const realDb = {
  /** Fecha de la última migración aplicada: el mismo dato con el que Drizzle decide qué falta. */
  async lastApplied(url) {
    const { Client } = createRequire(new URL('../server/package.json', import.meta.url))('pg');
    const client = new Client({
      connectionString: url,
      connectionTimeoutMillis: DB_TIMEOUT_MS,
      query_timeout: DB_TIMEOUT_MS,
    });
    await client.connect();
    try {
      const table = await client.query("select to_regclass('drizzle.__drizzle_migrations') as t");
      if (!table.rows[0].t) return 0;
      const last = await client.query('select max(created_at) as at from drizzle.__drizzle_migrations');
      return Number(last.rows[0].at ?? 0);
    } finally {
      await client.end();
    }
  },
  async migrate(url) {
    const { runMigrations } = await import('../server/src/db/migrate.ts');
    await runMigrations(url);
  },
};

export async function main(argv, { cli = runCli, db = realDb, log = console.log } = {}) {
  const options = parseOptions(argv, { 'dry-run': { type: 'boolean' } });
  const { projectId } = options;
  const dryRun = Boolean(options['dry-run']);

  log(`Plan: migrar la base de producción (proyecto de Neon ${projectId}, rama principal).
  1. Pedirle a Neon la URL directa (no se muestra ni se guarda).
  2. Listar las migraciones pendientes.
  3. Crear una rama de backup.
  4. Aplicar las pendientes y comprobar que no quede ninguna.`);
  if (!dryRun && !options.yes) {
    log('No se hizo nada. Agregá --yes para ejecutarlo, o --dry-run para ver las pendientes.');
    return 1;
  }

  const url = neonUrl(cli, projectId);
  const migrations = JSON.parse(readFileSync(JOURNAL, 'utf8')).entries;
  const pendingNow = async () => {
    const last = await db.lastApplied(url);
    return migrations.filter((migration) => migration.when > last);
  };
  const pending = await pendingNow();
  if (pending.length === 0) {
    log('No hay migraciones pendientes.');
    return 0;
  }
  log(`Pendientes (${pending.length}): ${pending.map((migration) => migration.tag).join(', ')}`);
  if (dryRun) {
    log('Dry run: no se cambió nada.');
    return 0;
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const backup = `backup-pre-migrate-${stamp}`;
  cli(NEONCTL, [
    'branches',
    'create',
    '--project-id',
    projectId,
    '--name',
    backup,
    '--no-compute',
  ]);
  log(`Backup creado: ${backup}`);

  try {
    await db.migrate(url);
    const left = await pendingNow();
    if (left.length > 0) throw new Error(`quedaron pendientes ${left.map((m) => m.tag).join(', ')}`);
  } catch (error) {
    throw new Error(
      `no se completó la migración: ${error.cause?.message ?? error.message}. Revisá la base antes de publicar. Backup: ${backup}`,
    );
  }
  log(`Migraciones aplicadas: ${pending.length}. No queda ninguna pendiente.
Para volver atrás (pierde lo escrito después del backup; la rama principal se ve con \`neonctl branches list\`):
  npx -y ${NEONCTL} branches restore <rama-principal> ${backup} --preserve-under-name antes-de-restaurar-${stamp} --project-id ${projectId}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runScript(main, process.argv.slice(2));
}
