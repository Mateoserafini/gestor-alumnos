// Lo común de los comandos de producción: opciones, las CLI de Neon y Vercel, y errores sin secretos.
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

/** Versiones fijas: las que `npx` baja y corre. La sesión es la que ya tenga cada CLI. */
export const NEONCTL = 'neonctl@9.25.0';
export const VERCEL = 'vercel@69.10.0';
const CLI_TIMEOUT_MS = 180_000; // incluye la descarga por npx

const secrets = new Set();

/** Lo que se registre acá no sale nunca en un mensaje. */
export function protect(...values) {
  for (const value of values) if (value) secrets.add(value);
}

export function scrub(text) {
  let clean = String(text).replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgres://[redactado]');
  for (const secret of secrets) clean = clean.split(secret).join('[redactado]');
  return clean;
}

/**
 * Corre una CLI con `npx` y devuelve su salida. Los valores viajan por stdin, nunca como argumentos:
 * en Windows `npx` necesita un shell, así que los argumentos son solo constantes y datos validados.
 */
export function runCli(tool, args, { input, cwd } = {}) {
  const npxArgs = ['-y', tool, ...args];
  // La contraseña de la cuenta demo no es de ninguna CLI: no la heredan.
  const { DEMO_PASSWORD: _demoPassword, ...env } = process.env;
  const options = { encoding: 'utf8', input: input ?? '', cwd, env, timeout: CLI_TIMEOUT_MS };
  const result =
    process.platform === 'win32'
      ? spawnSync(['npx', ...npxArgs].join(' '), { ...options, shell: true })
      : spawnSync('npx', npxArgs, options);
  if (result.status !== 0) {
    const name = [tool.split('@')[0], ...args.slice(0, 2)].join(' ');
    throw new Error(`${name} falló: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
}

export function parseOptions(argv, extra) {
  const { values } = parseArgs({
    args: argv,
    options: { 'project-id': { type: 'string' }, yes: { type: 'boolean' }, ...extra },
  });
  const projectId = values['project-id'];
  if (!projectId || !/^[a-z0-9][a-z0-9-]*$/.test(projectId)) {
    throw new Error('Falta --project-id <id del proyecto de Neon> (minúsculas, números y guiones).');
  }
  return { ...values, projectId };
}

/** La URL de la rama principal. Queda solo en memoria. */
export function neonUrl(cli, projectId, { pooled = false } = {}) {
  const args = ['connection-string', '--project-id', projectId, ...(pooled ? ['--pooled'] : [])];
  const url = cli(NEONCTL, args).trim();
  if (!/^postgres(ql)?:\/\/\S+$/.test(url)) throw new Error('Neon no devolvió una URL de conexión.');
  const { password, hostname } = new URL(url);
  protect(url, password, decodeURIComponent(password), hostname);
  return url;
}

/** Corre un comando y devuelve su código de salida; el error sale sin secretos. */
export async function runScript(main, argv, deps = {}) {
  const log = deps.log ?? console.log;
  try {
    return await main(argv, deps);
  } catch (error) {
    // Drizzle pone la consulta y sus parámetros en el mensaje: se muestra solo la causa.
    log(`Error: ${scrub(error?.cause?.message ?? error?.message ?? error)}`);
    return 1;
  }
}
