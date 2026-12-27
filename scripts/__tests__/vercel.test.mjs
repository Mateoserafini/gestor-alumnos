import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertNoDevContent,
  FUNCTION_CONFIG,
  outputConfig,
  resolveRequest,
} from '../lib/vercel-output.mjs';

const ignore = fileURLToPath(new URL('../vercel-ignore.mjs', import.meta.url));
const vercelJson = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));

test('solo production se construye: 1 sigue el build, 0 lo saltea', () => {
  const status = (ref) => {
    const env = { ...process.env, VERCEL_GIT_COMMIT_REF: ref };
    if (ref === undefined) delete env.VERCEL_GIT_COMMIT_REF;
    return spawnSync(process.execPath, [ignore], { env }).status;
  };
  assert.equal(status('production'), 1);
  for (const ref of ['develop', 'main', 'production-2', '', undefined]) assert.equal(status(ref), 0);
});

test('vercel.json usa ese script, instala las dependencias de build y corre build:vercel', () => {
  assert.equal(vercelJson.ignoreCommand, 'node scripts/vercel-ignore.mjs');
  assert.match(vercelJson.installCommand, /^NODE_ENV=development pnpm install --frozen-lockfile$/);
  assert.equal(vercelJson.buildCommand, 'pnpm build:vercel');
});

const FILES = new Set([
  '/index.html',
  '/assets/index-abc.js',
  '/sw.js',
  '/manifest.webmanifest',
  '/theme-boot.js',
]);
const request = (path) => resolveRequest(outputConfig(), (file) => FILES.has(file), path);
const csp = () =>
  Object.fromEntries(
    request('/')
      .headers['content-security-policy'].split('; ')
      .map((directive) => {
        const [name, ...values] = directive.split(' ');
        return [name, values.join(' ')];
      }),
  );

test('las páginas salen con las cabeceras de seguridad y sin caché', () => {
  for (const path of ['/', '/courses/1/students/2', '/apix', '/login']) {
    const { kind, file, headers } = request(path);
    assert.deepEqual([kind, file], ['static', '/index.html'], path);
    assert.equal(headers['strict-transport-security'], 'max-age=63072000; includeSubDomains');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['x-frame-options'], 'DENY');
    assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.equal(headers['permissions-policy'], 'camera=(), microphone=(), geolocation=()');
    assert.equal(headers['cache-control'], 'no-cache');
    assert.equal(headers['cross-origin-opener-policy'], undefined);
  }
});

// El botón de Google mete un <style>, estilos en atributos y su logo como data:; sin eso sale roto.
test('la CSP permite la app y lo que pide Google, sin scripts en línea', () => {
  assert.deepEqual(csp(), {
    'default-src': "'none'",
    'script-src': "'self' https://accounts.google.com/gsi/client",
    'style-src': "'self' https://accounts.google.com/gsi/style 'unsafe-inline'",
    'img-src': "'self' data:",
    'font-src': "'self'",
    'connect-src': "'self' https://accounts.google.com/gsi/",
    'frame-src': 'https://accounts.google.com/gsi/',
    'worker-src': "'self'",
    'manifest-src': "'self'",
    'frame-ancestors': "'none'",
    'base-uri': "'none'",
    'form-action': "'self'",
  });
});

// Sin hash en el nombre: si quedaran guardados, una versión nueva no llegaría nunca.
test('el service worker, el manifest y theme-boot.js se revalidan y salen con su tipo', () => {
  for (const [path, type] of [
    ['/sw.js', 'text/javascript; charset=utf-8'],
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/theme-boot.js', undefined],
  ]) {
    const { kind, file, headers } = request(path);
    assert.deepEqual([kind, file], ['static', path], path);
    assert.equal(headers['cache-control'], 'no-cache', path);
    assert.equal(headers['content-type'], type, path);
    assert.equal(headers['x-content-type-options'], 'nosniff', path);
    assert.ok(headers['content-security-policy'], path);
  }
});

test('los assets con hash se cachean para siempre; uno que no está es 404 sin caché', () => {
  const found = request('/assets/index-abc.js');
  assert.equal(found.kind, 'static');
  assert.equal(found.headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.equal(found.headers['x-content-type-options'], 'nosniff');
  const missing = request('/assets/viejo.js');
  assert.equal(missing.kind, 'missing');
  assert.equal(missing.headers['cache-control'], 'no-store');
});

test('toda la API va a la función, sin las cabeceras de los estáticos', () => {
  for (const path of ['/api', '/api/v1/health', '/api/v1/auth/login']) {
    const { kind, headers } = request(path);
    assert.deepEqual([kind, headers], ['function', {}], path);
  }
});

test('la función es Node 26 en São Paulo', () => {
  assert.equal(FUNCTION_CONFIG.runtime, 'nodejs26.x');
  assert.equal(FUNCTION_CONFIG.handler, 'index.mjs');
  assert.deepEqual(FUNCTION_CONFIG.regions, ['gru1']);
});

test('el build falla si el muestrario /_diseno llega a lo publicado', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gestora-static-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'a.js'), 'const path="/courses"');
    assert.doesNotThrow(() => assertNoDevContent(dir));
    writeFileSync(join(dir, 'assets', 'b.js'), 'const path="/_diseno"');
    assert.throws(() => assertNoDevContent(dir), /_diseno.*b\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
