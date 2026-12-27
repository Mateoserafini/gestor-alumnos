// Qué se publica en Vercel (Build Output API v3): rutas, cabeceras y la función.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const GOOGLE = 'https://accounts.google.com/gsi/';

/** Las de la API las pone helmet; estas son para las páginas y los estáticos. */
export const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'none'",
    // Lo de accounts.google.com es lo que pide Google Identity Services.
    `script-src 'self' ${GOOGLE}client`,
    // Su botón además mete un <style>, estilos en atributos y el logo como data:; sin eso sale
    // roto (tamaño descontrolado). Los scripts en línea siguen prohibidos.
    `style-src 'self' ${GOOGLE}style 'unsafe-inline'`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${GOOGLE}`,
    `frame-src ${GOOGLE}`,
    // El service worker y el manifest de la app instalable.
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; '),
};

/**
 * Plugin de Vite. El service worker precachea index.html junto con sus cabeceras y solo lo vuelve a
 * bajar si cambia el archivo: con su hash adentro, un cambio de cabeceras llega a la app instalada.
 */
export const securityStamp = (headers = SECURITY_HEADERS) => {
  const hash = createHash('sha256').update(JSON.stringify(headers)).digest('hex').slice(0, 12);
  return {
    name: 'gestora:security-stamp',
    transformIndexHtml: (html) =>
      html.replace('</head>', `  <meta name="security-headers" content="${hash}" />\n  </head>`),
  };
};

export const outputConfig = () => ({
  version: 3,
  routes: [
    { src: '^/(?!api(?:/|$)).*', headers: SECURITY_HEADERS, continue: true },
    { src: '^/(?!(?:api|assets)(?:/|$)).*', headers: { 'Cache-Control': 'no-cache' }, continue: true },
    // Vite pone un hash en el nombre de todo lo que hay en assets/.
    {
      src: '^/assets/.*',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    // Sin hash en el nombre, se revalidan (regla de arriba); estos dos, además, con su tipo exacto.
    {
      src: '^/sw\\.js$',
      headers: { 'Content-Type': 'text/javascript; charset=utf-8' },
      continue: true,
    },
    {
      src: '^/manifest\\.webmanifest$',
      headers: { 'Content-Type': 'application/manifest+json' },
      continue: true,
    },
    { handle: 'filesystem' },
    { src: '^/api(/.*)?$', dest: '/api' },
    // Un asset de otra versión no es la app: 404, y sin quedar en caché.
    { src: '^/assets/.*', status: 404, headers: { 'Cache-Control': 'no-store' } },
    { src: '^/.*$', dest: '/index.html' },
  ],
});

export const FUNCTION_CONFIG = {
  runtime: 'nodejs26.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 30,
  regions: ['gru1'], // São Paulo, donde está la base
};

/** Cómo resuelve Vercel un pedido con esas rutas; lo usan las pruebas y el servidor local. */
export function resolveRequest({ routes }, isFile, path) {
  const headers = {};
  for (const route of routes) {
    if (route.handle === 'filesystem') {
      const file = path === '/' ? '/index.html' : path;
      if (isFile(file)) return { kind: 'static', file, headers };
      continue;
    }
    if (!new RegExp(route.src).test(path)) continue;
    for (const [name, value] of Object.entries(route.headers ?? {})) {
      headers[name.toLowerCase()] = value;
    }
    if (route.continue) continue;
    if (route.status) return { kind: 'missing', headers };
    if (route.dest === '/api') return { kind: 'function', headers };
    return { kind: 'static', file: route.dest, headers };
  }
  return { kind: 'missing', headers };
}

/** El muestrario `/_diseno` (con sus datos inventados) es solo de desarrollo. */
export function assertNoDevContent(staticDir) {
  for (const entry of readdirSync(staticDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    if (readFileSync(file, 'utf8').includes('_diseno')) {
      throw new Error(`El muestrario /_diseno llegó a lo publicado: ${file}`);
    }
  }
}
