// Carga las variables de producción en el proyecto de Vercel. No muestra ningún valor.
// Uso: node scripts/set-vercel-env.mjs --project-id <id de Neon> --yes [--overwrite-jwt]
// Necesita neonctl y vercel con la sesión iniciada, y el repositorio vinculado (`vercel link`).
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { neonUrl, parseOptions, protect, runCli, runScript, VERCEL } from './lib/prod.mjs';

const APP_URL = 'https://gestora-alumnos.matuserafini.com';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PLAIN = { NODE_ENV: 'production', APP_URL, CORS_ALLOWED_ORIGINS: APP_URL };
const JWT = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

/** El proyecto vinculado. Sin vínculo, vercel preguntaría y se comería el valor que va por stdin. */
function linkedProject(root) {
  try {
    const project = JSON.parse(readFileSync(join(root, '.vercel', 'project.json'), 'utf8'));
    return project.projectName ?? project.projectId;
  } catch {
    throw new Error(`El repositorio no está vinculado a Vercel: corré antes \`npx -y ${VERCEL} link\`.`);
  }
}

/** Los nombres que ya están en producción. Si no se puede saber, no se sigue. */
function productionNames(cli, root) {
  const output = cli(VERCEL, ['env', 'ls', 'production', '--format', 'json'], { cwd: root });
  let envs;
  try {
    envs = JSON.parse(output).envs;
  } catch {
    // El error de JSON.parse cita el texto, que puede traer valores.
  }
  if (!Array.isArray(envs)) throw new Error('No se entendió la lista de variables de Vercel.');
  return new Set(
    envs.filter((env) => [env.target].flat().includes('production')).map((env) => env.key),
  );
}

export async function main(argv, { cli = runCli, log = console.log, root = ROOT } = {}) {
  const options = parseOptions(argv, { 'overwrite-jwt': { type: 'boolean' } });
  const { projectId } = options;

  log(`Plan: cargar las variables de producción en Vercel (base: proyecto de Neon ${projectId}).
  Secretas: DATABASE_URL (con pool, de Neon), ${JWT.join(' y ')} (nuevas; si ya existen
  se conservan, salvo con --overwrite-jwt).
  No secretas: ${Object.entries(PLAIN).map(([name, value]) => `${name}=${value}`).join(', ')}.
  Quedan para cargar a mano: RESEND_API_KEY, MAIL_FROM y GOOGLE_CLIENT_ID.`);
  if (!options.yes) {
    log('No se hizo nada. Agregá --yes para ejecutarlo.');
    return 1;
  }

  log(`Proyecto de Vercel vinculado: ${linkedProject(root)}`);
  const existing = productionNames(cli, root);
  const databaseUrl = neonUrl(cli, projectId, { pooled: true });
  const secrets = { DATABASE_URL: databaseUrl };
  for (const name of JWT) {
    if (existing.has(name) && !options['overwrite-jwt']) {
      log(`${name} ya existe: se conserva (para reemplazarlo, --overwrite-jwt).`);
      continue;
    }
    secrets[name] = randomBytes(48).toString('base64url');
    protect(secrets[name]);
  }

  const add = (name, value, visibility) => {
    const force = existing.has(name) ? ['--force'] : [];
    cli(VERCEL, ['env', 'add', name, 'production', visibility, ...force, '--yes'], {
      input: value,
      cwd: root,
    });
    log(`Cargada: ${name}`);
  };
  for (const [name, value] of Object.entries(secrets)) add(name, value, '--sensitive');
  for (const [name, value] of Object.entries(PLAIN)) add(name, value, '--no-sensitive');
  log('Listo. Las variables valen a partir del próximo despliegue.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runScript(main, process.argv.slice(2));
}
