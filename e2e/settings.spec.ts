import { expect, test, type Page } from '@playwright/test';
import { ACCENT_COLORS, DEFAULT_ACCENT_SEED } from '../client/src/core/design/accentColors';
import { verifyFromCheckEmail } from './mail';

const PASSWORD = 'clave-de-prueba-123';

const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const html = (page: Page) => page.locator('html');
const seed = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue('--accent-seed'));
const radio = (page: Page, name: string | RegExp) => page.getByRole('radio', { name });
/** El radio está oculto: se toca su ficha, como ella. */
const choose = (page: Page, name: string | RegExp) =>
  page.locator('label').filter({ has: radio(page, name) }).click();
const refocus = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));

/** Lo que responde el server, no lo que se ve. */
const saved = (page: Page) => page.waitForResponse((r) => r.request().method() === 'PATCH');

test('tema, color y nombre: se ven en el acto y quedan en la cuenta', async ({
  page,
  context,
}, testInfo) => {
  const email = `prefs-${testInfo.project.name}-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await verifyFromCheckEmail(page, email, PASSWORD);

  await page.getByRole('button', { name: 'Profe Inventada' }).click();
  await page.getByRole('link', { name: 'Preferencias' }).click();
  await expect(heading(page, 'Preferencias')).toBeVisible();
  await expect(radio(page, 'Claro')).toBeChecked();
  await expect(radio(page, /^Coral/)).toBeChecked();

  const other = await context.newPage();
  await other.goto('/settings');
  await expect(heading(other, 'Preferencias')).toBeVisible();

  let response = saved(page);
  await choose(page, 'Oscuro');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect((await response).status()).toBe(200);
  response = saved(page);
  await choose(page, 'Azul');
  const azul = ACCENT_COLORS.find((color) => color.name === 'Azul')!.value!;
  expect(await seed(page)).toBe(azul);
  expect((await response).status()).toBe(200);

  // La otra pestaña se entera al volver a ella.
  await refocus(other);
  await expect(html(other)).toHaveAttribute('data-theme', 'dark');
  await expect(radio(other, 'Azul')).toBeChecked();
  await other.close();

  await page.reload();
  await expect(radio(page, 'Oscuro')).toBeChecked();
  await expect(radio(page, 'Azul')).toBeChecked();
  expect(await seed(page)).toBe(azul);

  // Si no se puede guardar, vuelve atrás y lo dice.
  await page.route('**/api/v1/me', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 500,
          json: { error: { code: 'INTERNAL_ERROR', message: 'Algo salió mal.', details: [] } },
        })
      : route.continue(),
  );
  await choose(page, 'Claro');
  await expect(page.getByRole('alert')).toContainText('No se pudo guardar el cambio.');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(radio(page, 'Oscuro')).toBeChecked();
  await page.unroute('**/api/v1/me');
  await page.getByRole('button', { name: 'Cerrar aviso' }).click();

  await page.getByLabel('Nombre').fill('Profe Renombrada');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Tu nombre se guardó.')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Profe Renombrada' });
  await expect(menu).toBeVisible();

  // Desde el menú, sin entrar a Preferencias.
  await menu.click();
  response = saved(page);
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  expect((await response).status()).toBe(200);
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();

  // Sin usuaria no queda su color; en el navegador, solo el tema.
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  expect(await seed(page)).toBe('');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['gestora.theme']);
});

test('cerrar sesión en todos los dispositivos cierra también la de otro navegador', async ({
  page,
  context,
  browser,
}, testInfo) => {
  const email = `todos-${testInfo.project.name}-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await verifyFromCheckEmail(page, email, PASSWORD);

  // Otro equipo, con su propia sesión.
  const elsewhere = await browser.newContext(testInfo.project.use);
  const phone = await elsewhere.newPage();
  await phone.goto('/login');
  await phone.getByLabel('Email').fill(email);
  await phone.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await phone.getByLabel('Contraseña', { exact: true }).press('Enter');
  await expect(heading(phone, 'Todavía no tenés cursos')).toBeVisible();

  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await expect(heading(otherTab, 'Todavía no tenés cursos')).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' }).click();
  await page.getByRole('button', { name: 'Cerrar en todos' }).click();
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  await expect(heading(otherTab, 'Entrá a tu cuenta')).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  // Al renovar, el otro equipo ya no puede.
  await phone.reload();
  await expect(heading(phone, 'Entrá a tu cuenta')).toBeVisible();
  await elsewhere.close();
});

/** El mismo cálculo que hace la prueba unitaria, con los colores que dibuja el navegador. */
test('cada color principal cumple AA en el navegador', async ({ page }) => {
  await page.goto('/login');
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  const colors = ACCENT_COLORS.map(({ name, value }) => ({
    name,
    seed: value ?? DEFAULT_ACCENT_SEED,
  }));
  const results = await page.evaluate((list) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const probe = document.body.appendChild(document.createElement('div'));
    const rgb = (token: string) => {
      probe.style.color = `var(--${token})`;
      canvas.fillStyle = getComputedStyle(probe).color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (color: number[]) =>
      color
        .map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const contrast = (a: string, b: string) => {
      const [low, high] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => x - y);
      return Number(((high! + 0.05) / (low! + 0.05)).toFixed(2));
    };
    return ['light', 'dark'].flatMap((theme) =>
      list.map(({ name, seed }) => {
        probe.dataset.theme = theme;
        probe.style.setProperty('--accent-seed', seed);
        return {
          theme,
          name,
          boton: contrast('accent-ink', 'accent'),
          hover: contrast('accent-ink', 'accent-hover'),
          enlaceFondo: contrast('accent', 'paper'),
          enlaceHoja: contrast('accent', 'sheet'),
          focoHueco: contrast('accent', 'paper-3'),
          focoElegida: contrast('accent', 'accent-soft'),
          filaTexto: contrast('ink', 'accent-soft'),
          filaRotulo: contrast('muted', 'accent-soft'),
          filaAviso: contrast('fail', 'accent-soft'),
        };
      }),
    );
  }, colors);

  console.table(results);
  for (const { theme, name, focoHueco, focoElegida, ...text } of results) {
    for (const [what, ratio] of Object.entries(text)) {
      expect(ratio, `${name} ${theme} ${what}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(Math.min(focoHueco, focoElegida), `${name} ${theme} foco`).toBeGreaterThanOrEqual(3);
  }
});
