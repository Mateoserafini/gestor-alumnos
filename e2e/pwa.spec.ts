// La app instalable solo existe en lo publicado (`pnpm dev` no tiene service worker): esta prueba
// construye el client en una carpeta temporal y lo sirve con las rutas y cabeceras de Vercel,
// delante de la API de las demás pruebas.
import { chromium, expect, test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFromCheckEmail } from './mail';

// En orden y en un mismo proceso: comparten la carpeta construida, y algunas la cambian.
test.describe.configure({ mode: 'default' });

// Todo inventado; cada corrida usa cuentas distintas.
const PASSWORD = 'clave-de-prueba-123';
const API_PORT = process.env.API_PORT || '3101';
/** El origen que la API de pruebas tiene en su lista. */
const DEV_URL = `http://localhost:${process.env.CLIENT_PORT || '5274'}`;
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

type Vercel = {
  outputConfig: () => unknown;
  resolveRequest: (
    config: unknown,
    isFile: (path: string) => boolean,
    path: string,
  ) => { kind: string; file: string; headers: Record<string, string> };
};

let dir: string;
let server: Server;
let origin: string;
/** `index.html` y `sw.js` como salieron del build. */
let built: Record<'index.html' | 'sw.js', string>;

test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gestora-pwa-'));
  // Como con `dev`: Vite permite un solo proceso por proyecto y acá puede haber otro.
  execSync(`pnpm --filter client exec vite build --bypass-lock --emptyOutDir --outDir "${dir}"`, {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: 'pipe',
  });
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  built = { 'index.html': read('index.html'), 'sw.js': read('sw.js') };

  const vercel = (await import(
    new URL('../scripts/lib/vercel-output.mjs', import.meta.url).href
  )) as Vercel;
  const config = vercel.outputConfig();
  const isFile = (path: string) =>
    statSync(join(dir, path), { throwIfNoEntry: false })?.isFile() ?? false;

  server = createServer((req, res) => {
    const { pathname } = new URL(req.url!, 'http://localhost');
    const route = vercel.resolveRequest(config, isFile, pathname);
    for (const [name, value] of Object.entries(route.headers)) res.setHeader(name, value);
    if (route.kind === 'function') {
      const headers = { ...req.headers };
      if (headers.origin) headers.origin = DEV_URL;
      const upstream = request(
        { host: 'localhost', port: API_PORT, path: req.url, method: req.method, headers },
        (answer) => {
          res.writeHead(answer.statusCode!, answer.headers);
          answer.pipe(res);
        },
      );
      upstream.on('error', () => res.writeHead(502).end());
      req.pipe(upstream);
      return;
    }
    if (route.kind === 'missing') return void res.writeHead(404).end();
    if (!res.hasHeader('content-type')) {
      res.setHeader('content-type', TYPES[extname(route.file)] ?? 'application/octet-stream');
    }
    res.end(readFileSync(join(dir, route.file)));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

test.afterEach(() => {
  for (const [file, content] of Object.entries(built)) writeFileSync(join(dir, file), content);
});

test.afterAll(() => {
  server?.closeAllConnections();
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const workerState = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state);
const controlled = (page: Page) => page.evaluate(() => !!navigator.serviceWorker.controller);

/** Abre la app y la recarga con el service worker ya al mando. */
async function openInstalled(page: Page, path: string) {
  await page.goto(origin + path);
  await expect.poll(() => workerState(page), { timeout: 15_000 }).toBe('activated');
  await page.reload();
  expect(await controlled(page)).toBe(true);
}

async function register(page: Page, email: string) {
  await openInstalled(page, '/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await verifyFromCheckEmail(page, email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
}

/** Todo lo que hay en Cache Storage: la dirección y el contenido. */
const cached = (page: Page) =>
  page.evaluate(async () => {
    const entries: { url: string; body: string }[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const key of await cache.keys()) {
        const { pathname, search } = new URL(key.url);
        entries.push({ url: pathname + search, body: await (await cache.match(key))!.text() });
      }
    }
    return entries;
  });

/** Publica "otra versión": cambia `index.html` y su revisión en el `sw.js`. */
function deploy() {
  writeFileSync(join(dir, 'index.html'), `${built['index.html']}<!-- otra -->`);
  const next = built['sw.js'].replace(/(url:"index\.html",revision:")[^"]+/, '$1otraversion');
  expect(next).not.toBe(built['sw.js']);
  writeFileSync(join(dir, 'sw.js'), next);
}

/** Lo que pasa al volver a la app: ahí busca otra versión. */
const comeBack = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { sinRecargar: true }));
const marked = (page: Page) => page.evaluate(() => 'sinRecargar' in window);

test('se puede instalar: manifest, service worker, íconos y muesca', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'gestora-perfil-'));
  // Un perfil de verdad: en el modo incógnito de las pruebas Chromium no instala nada.
  const context = await chromium.launchPersistentContext(profile);
  try {
    const page = await context.newPage();
    await openInstalled(page, '/');
    await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();

    const cdp = await context.newCDPSession(page);
    const manifest = await cdp.send('Page.getAppManifest');
    expect(manifest.url).toBe(`${origin}/manifest.webmanifest`);
    expect(manifest.errors).toEqual([]);
    expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);

    const widths = await page.evaluate(async () => {
      const { icons } = await (await fetch('/manifest.webmanifest')).json();
      const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel$="icon"]')];
      const sources = [
        ...(icons as { src: string }[]).map((icon) => icon.src),
        ...links.map((link) => link.href),
      ];
      return Promise.all(
        sources.map(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return image.naturalWidth;
        }),
      );
    });
    // Los tres del manifest, el favicon (SVG) y el del iPhone.
    expect(widths).toEqual([192, 512, 512, expect.any(Number), 180]);

    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 47, bottom: 34 } });
    await expect(page.locator('body')).toHaveCSS('padding-left', '47px');
    await expect(page.locator('body')).toHaveCSS('padding-bottom', '34px');
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
});

test('no guarda nada de la API, y sin internet lo dice sin mostrar datos', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(60_000);
  const fromWorker: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.fromServiceWorker()) {
      fromWorker.push(response.url());
    }
  });
  await register(page, `pwa-${testInfo.project.name}-${Date.now()}@example.com`);

  await page.getByRole('button', { name: 'Crear curso' }).click();
  const form = page.getByRole('dialog', { name: 'Crear curso' });
  await form.getByLabel('Colegio').fill('Colegio del Aromo');
  await form.getByLabel('Año y división').fill('3° B');
  await form.getByLabel('Año y división').press('Enter');
  await page.getByRole('link', { name: /3° B/ }).click();
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const add = page.getByRole('dialog', { name: 'Agregar alumno' });
  await add.getByLabel('Nombre').fill('Ana');
  await add.getByLabel('Apellido').fill('Acosta');
  await add.getByLabel('Apellido').press('Enter');
  await expect(add.getByText('Agregaste a Acosta, Ana.')).toBeVisible();
  await add.getByRole('button', { name: 'Listo' }).click();
  // Con todo leído de nuevo, y otra vez desde cero.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Acosta, Ana', exact: true })).toBeVisible();

  const entries = await cached(page);
  expect(entries.map((entry) => entry.url.split('?')[0])).toContain('/index.html');
  expect(entries.filter((entry) => entry.url.startsWith('/api'))).toEqual([]);
  for (const data of ['Colegio del Aromo', 'Acosta', 'accessToken":']) {
    expect(entries.filter((entry) => entry.body.includes(data)).map((e) => e.url)).toEqual([]);
  }
  expect(fromWorker).toEqual([]);

  await context.setOffline(true);
  await page.reload();
  const offline = page.getByRole('dialog', { name: 'Sin conexión' });
  await expect(offline).toContainText('Gestora de Alumnos necesita internet.');
  await expect(page.getByText('Acosta')).toHaveCount(0);
  await expect(page.getByText('3° B')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(offline).toBeVisible();
  await offline.getByRole('button', { name: 'Reintentar' }).click();
  await expect(offline.getByText('Todavía no hay conexión.')).toBeVisible();

  // Al volver la conexión reintenta sola.
  await context.setOffline(false);
  await expect(offline).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Acosta, Ana', exact: true })).toBeVisible();

  // Una dirección de la API abierta a mano es la API, no la app guardada.
  const health = await page.goto(`${origin}/api/v1/health`);
  expect(health!.fromServiceWorker()).toBe(false);
  expect(await health!.json()).toEqual({ data: { status: 'ok', db: 'up' } });
});

test('la versión nueva se ofrece, no recarga sola ni con algo sin guardar', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await register(page, `version-${testInfo.project.name}-${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Crear curso' }).click();
  const form = page.getByRole('dialog', { name: 'Crear curso' });
  await form.getByLabel('Colegio').fill('Colegio del Aromo');
  // En notebook el panel sigue teniendo su columna: la muesca no la pisa.
  if (testInfo.project.name === 'desktop') {
    await expect(page.locator('body')).toHaveCSS('padding-right', '448px');
  }
  await mark(page);

  deploy();
  await comeBack(page);
  const update = page.getByRole('button', { name: 'Actualizar' });
  await expect(page.getByText('Hay una versión nueva')).toBeVisible();
  await update.click();
  await expect(page.getByText('Guardá los cambios antes de actualizar.')).toBeVisible();
  // El aviso no tapa con qué guardar (`trial`: solo comprueba que se puede tocar).
  await form.getByRole('button', { name: 'Crear curso' }).click({ trial: true, timeout: 2000 });
  await expect(form.getByLabel('Colegio')).toHaveValue('Colegio del Aromo');
  expect(await marked(page)).toBe(true);

  await form.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(form).toHaveCount(0);
  await Promise.all([page.waitForEvent('load'), update.click()]);
  expect(await marked(page)).toBe(false);
  await expect(page.getByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
  await expect(page.getByText('Hay una versión nueva')).toHaveCount(0);

  // De la versión anterior no queda nada.
  const pages = (await cached(page)).filter((entry) => entry.url.startsWith('/index.html'));
  expect(pages.map((entry) => entry.url)).toEqual(['/index.html?__WB_REVISION__=otraversion']);
});

test('la página de la primera instalación también se entera de la versión nueva', async ({
  page,
}) => {
  // Sin recargar: esta página no tiene ningún service worker al mando.
  await page.goto(`${origin}/login`);
  await expect.poll(() => workerState(page), { timeout: 15_000 }).toBe('activated');
  expect(await controlled(page)).toBe(false);
  await mark(page);

  deploy();
  await comeBack(page);
  await expect(page.getByText('Hay una versión nueva')).toBeVisible();
  expect(await marked(page)).toBe(true);
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: 'Actualizar' }).click(),
  ]);
  expect(await marked(page)).toBe(false);
  await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();
  await expect(page.getByText('Hay una versión nueva')).toHaveCount(0);
});

test('retirar el service worker borra lo guardado sin recargar', async ({ page }) => {
  await openInstalled(page, '/login');
  await mark(page);
  writeFileSync(
    join(dir, 'sw.js'),
    readFileSync(new URL('../client/src/app/pwa/retire-sw.js', import.meta.url)),
  );
  await comeBack(page);

  await expect
    .poll(() =>
      page.evaluate(async () => [
        (await navigator.serviceWorker.getRegistrations()).length,
        (await caches.keys()).length,
      ]),
    )
    .toEqual([0, 0]);
  expect(await marked(page)).toBe(true);
});

test('`pnpm dev` sigue sin service worker', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length))
    .toBe(0);
});
