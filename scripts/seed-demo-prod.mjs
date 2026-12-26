// Crea o rehace la cuenta demo de producción, con datos inventados. No toca ninguna otra cuenta.
// Uso: DEMO_PASSWORD=... node scripts/seed-demo-prod.mjs --project-id <id de Neon> --yes
// Las migraciones tienen que estar aplicadas (scripts/migrate-prod.mjs).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { neonUrl, parseOptions, protect, runCli, runScript } from './lib/prod.mjs';

/** El seed está en TypeScript junto al server: se carga con tsx, en este mismo proceso. */
export async function loadSeed() {
  const { tsImport } = createRequire(new URL('../server/package.json', import.meta.url))(
    'tsx/esm/api',
  );
  return tsImport('../server/src/db/seed-demo.ts', import.meta.url);
}

const counts = (rows) =>
  Object.entries(rows)
    .map(([table, total]) => `${table} ${total}`)
    .join(', ');

export async function main(
  argv,
  { cli = runCli, log = console.log, env = process.env, load = loadSeed } = {},
) {
  // Se toma y se saca del entorno antes de cargar nada: ningún proceso hijo (tsx, npx) la hereda.
  const { DEMO_PASSWORD } = env;
  delete env.DEMO_PASSWORD;
  const options = parseOptions(argv);
  const { projectId } = options;
  const { DEMO_PROD_EMAIL, assertDemoPassword, seedProductionDemo } = await load();

  log(`Plan: crear o rehacer la cuenta demo en producción (proyecto de Neon ${projectId}).
  Cuenta: ${DEMO_PROD_EMAIL}, con la contraseña de la variable DEMO_PASSWORD.
  Se borra solo esa cuenta y se vuelve a armar (se pierde lo que se haya cargado en ella),
  en una transacción que no se confirma si cambian las filas de otras cuentas.`);
  if (!options.yes) {
    log('No se hizo nada. Agregá --yes para ejecutarlo.');
    return 1;
  }

  const password = assertDemoPassword(DEMO_PASSWORD);
  protect(password);
  const url = neonUrl(cli, projectId);
  log('Cargando los datos (puede tardar unos minutos)...');
  const { courses, students, grades, otherRows } = await seedProductionDemo({ url, password });
  log(`Cuenta demo lista: ${courses} cursos, ${students} alumnos y ${grades} casilleros cargados.
Filas de otras cuentas antes:   ${counts(otherRows.before)}
Filas de otras cuentas después: ${counts(otherRows.after)}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runScript(main, process.argv.slice(2));
}
