// Arma .vercel/output (Build Output API v3): el client compilado como estático y la API como una
// sola función, con el server y @gestora/shared empaquetados por esbuild.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  assertNoDevContent,
  FUNCTION_CONFIG,
  outputConfig,
} from './lib/vercel-output.mjs';

const { build } = createRequire(import.meta.url)('esbuild');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}.vercel/output`;
const funcDir = `${out}/functions/api.func`;

// Con otro NODE_ENV, Vite arma un client de desarrollo, con el muestrario incluido.
const client = spawnSync('pnpm --filter client build', {
  cwd: root,
  shell: true,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});
if (client.status !== 0) process.exit(client.status ?? 1);

rmSync(out, { recursive: true, force: true });
mkdirSync(funcDir, { recursive: true });
cpSync(`${root}client/dist`, `${out}/static`, { recursive: true });
assertNoDevContent(`${out}/static`);

await build({
  entryPoints: [`${root}server/src/vercel.ts`],
  outfile: `${funcDir}/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node26',
  // pg lo carga solo si se pide el driver nativo, que no se usa.
  external: ['pg-native'],
  // Las dependencias CommonJS empaquetadas en ESM necesitan un `require` real.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});

writeFileSync(`${funcDir}/.vc-config.json`, JSON.stringify(FUNCTION_CONFIG, null, 2));
writeFileSync(`${out}/config.json`, JSON.stringify(outputConfig(), null, 2));
console.log('Listo: .vercel/output');
