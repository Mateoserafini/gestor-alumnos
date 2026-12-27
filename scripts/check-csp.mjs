// Sirve .vercel/output como lo haría Vercel (sus rutas y cabeceras, y la función contra una base de
// pruebas local), la recorre con Chromium y junta las violaciones de la CSP.
// Uso: pnpm build:vercel && TEST_DATABASE_URL=postgres://...@localhost:5434/gestor_test... node scripts/check-csp.mjs
import { randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { resolveRequest } from './lib/vercel-output.mjs';
import { loadSeed } from './seed-demo-prod.mjs';

const PORT = 5474;
const ORIGIN = `http://localhost:${PORT}`;
const PASSWORD = 'clave-inventada-para-csp';
const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/^postgres:\/\/[^?]*@localhost:\d+\/gestor_test\w*$/.test(url)) {
  throw new Error('TEST_DATABASE_URL tiene que ser una base gestor_test... en localhost.');
}

const out = fileURLToPath(new URL('../.vercel/output', import.meta.url));
const config = JSON.parse(readFileSync(join(out, 'config.json'), 'utf8'));
const staticPath = (path) => join(out, 'static', path);
const isFile = (path) => statSync(staticPath(path), { throwIfNoEntry: false })?.isFile() ?? false;

const { runMigrations } = await import('../server/src/db/migrate.ts');
await runMigrations(url);
const { DEMO_PROD_EMAIL, seedProductionDemo } = await loadSeed();
await seedProductionDemo({ url, password: PASSWORD, passwordCost: 4 });

// La función, con las variables como en producción.
Object.assign(process.env, {
  NODE_ENV: 'production',
  VERCEL: '1',
  DATABASE_URL: url,
  APP_URL: 'https://gestora.example.test',
  CORS_ALLOWED_ORIGINS: ORIGIN,
  JWT_ACCESS_SECRET: randomBytes(48).toString('base64url'),
  JWT_REFRESH_SECRET: randomBytes(48).toString('base64url'),
  // Inventado: alcanza para que la app muestre el botón de Google, si el server lo ofrece.
  GOOGLE_CLIENT_ID: '000000000000-inventado.apps.googleusercontent.com',
});
const { default: api } = await import(
  pathToFileURL(join(out, 'functions/api.func/index.mjs')).href
);

const server = createServer((req, res) => {
  const route = resolveRequest(config, isFile, new URL(req.url, ORIGIN).pathname);
  for (const [name, value] of Object.entries(route.headers)) res.setHeader(name, value);
  if (route.kind === 'function') return api(req, res);
  if (route.kind === 'missing') return res.writeHead(404).end();
  // Las rutas mandan: el tipo del service worker y el del manifest salen de ahí.
  if (!route.headers['content-type']) {
    res.setHeader('content-type', TYPES[extname(route.file)] ?? 'application/octet-stream');
  }
  res.end(readFileSync(staticPath(route.file)));
});
await new Promise((resolve, reject) => server.once('error', reject).listen(PORT, resolve));

const violations = [];
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.exposeFunction('reportViolation', (violation) => violations.push(violation));
  await context.addInitScript(() => {
    if (window !== window.top) return; // los marcos de Google tienen su propia política
    document.addEventListener('securitypolicyviolation', (e) => {
      window.reportViolation(
        `${e.effectiveDirective} ${e.blockedURI || 'inline'} en ${location.pathname} (${e.sourceFile}:${e.lineNumber}:${e.columnNumber})`,
      );
    });
  });
  const page = await context.newPage();
  const step = (name) => console.log(`ok  ${name} (violaciones hasta acá: ${violations.length})`);

  await page.goto(ORIGIN);
  await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();

  // El service worker, con la CSP de su respuesta: si no lo deja traer su código o la app, no se
  // activa. Desde la recarga, todo lo que sigue se prueba con él al mando.
  await expect
    .poll(
      () =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state),
      { timeout: 15_000 },
    )
    .toBe('activated');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    throw new Error('El service worker no tomó la página.');
  }
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  if (!manifest.data || manifest.errors.length) {
    throw new Error(`Manifest con errores: ${JSON.stringify(manifest.errors)}`);
  }
  step('service worker y manifest');

  // Google Identity Services bajo esta CSP: su script, su estilo, su pedido y su marco.
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const render = () => {
          const box = document.body.appendChild(document.createElement('div'));
          box.id = 'csp-google';
          window.google.accounts.id.initialize({
            client_id: '000000000000-inventado.apps.googleusercontent.com',
            callback: () => {},
          });
          window.google.accounts.id.renderButton(box, { type: 'standard' });
          resolve();
        };
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.onload = render;
        script.onerror = () => reject(new Error('No cargó el script de Google.'));
        document.head.append(script);
      }),
  );
  await expect(page.locator('#csp-google iframe')).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(2000); // lo que el marco y el estilo tarden en pedirse
  step('botón de Google');

  await page.goto(`${ORIGIN}/login`);
  await page.getByLabel('Email').fill(DEMO_PROD_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Contraseña', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Tus cursos' })).toBeVisible();
  step('ingreso y cursos');

  await page.getByRole('button', { name: 'Crear curso' }).click();
  const form = page.getByRole('dialog', { name: 'Crear curso' });
  await expect(form.getByLabel('Colegio')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  step('formulario de curso');

  await page.getByRole('link', { name: /3° B/ }).click();
  const table = page.getByRole('table', { name: 'Nota final de cada núcleo por alumno' });
  await table.getByRole('button').first().click();
  const cell = page.getByRole('combobox', { name: 'Núcleo 1, evaluación', exact: true });
  await cell.click();
  await page.keyboard.press('8');
  await page.waitForTimeout(1500);
  step('panel del alumno');

  await page.reload();
  await expect(cell).toBeVisible();
  step('recarga (renueva la sesión con la cookie)');

  // Control: la política está puesta de verdad.
  const found = violations.length;
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__inline = true';
    document.body.append(script);
  });
  await expect.poll(() => violations.length).toBe(found + 1);
  if (await page.evaluate(() => window.__inline)) throw new Error('Corrió un script en línea.');
  violations.splice(found);
  step('un script en línea queda bloqueado');
} finally {
  console.log(
    violations.length
      ? `Violaciones de la CSP:\n${violations.join('\n')}`
      : 'Sin violaciones de la CSP.',
  );
  await browser.close();
  server.closeAllConnections();
  server.close();
}

// La función deja abierta su conexión a la base.
process.exit(violations.length ? 1 : 0);
