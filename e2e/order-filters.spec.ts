import { expect, test, type Locator, type Page } from '@playwright/test';
import { verifyFromCheckEmail } from './mail';

// Todo inventado; cada corrida usa cuentas distintas.
const PASSWORD = 'clave-de-prueba-123';

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await verifyFromCheckEmail(page, email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
}

const panel = (page: Page) => page.getByRole('dialog', { name: /curso$/ });
const cards = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link');
const handle = (page: Page, name: string) => page.getByRole('button', { name: `Mover ${name}` });

async function createCourse(page: Page, gradeDivision: string, school: string, year = '2027') {
  await page.getByRole('button', { name: 'Crear curso' }).first().click();
  await panel(page).getByLabel('Colegio').fill(school);
  await panel(page).getByLabel('Año y división').fill(gradeDivision);
  await panel(page).getByLabel('Ciclo lectivo').fill(year);
  await panel(page).getByRole('button', { name: 'Crear curso' }).click();
  await expect(panel(page)).toHaveCount(0);
}

const expectOrder = (page: Page, ...names: string[]) =>
  expect(cards(page)).toContainText(names.map((name) => new RegExp(`^${name}`)));

const saved = (page: Page) =>
  page.waitForResponse(
    (response) => response.url().endsWith('/courses/order') && response.request().method() === 'PUT',
  );

const center = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Playwright no arrastra con el dedo: se mandan los toques al navegador. */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: typeof from) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  await touch('touchStart', from);
  const steps = 12;
  for (let step = 1; step <= steps; step++) {
    await touch('touchMove', {
      x: from.x + ((to.x - from.x) * step) / steps,
      y: from.y + ((to.y - from.y) * step) / steps,
    });
    // Un cuadro entre toques, como un dedo de verdad.
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await touch('touchEnd');
  await cdp.detach();
}

/**
 * Recién levantada, dnd-kit empieza a escuchar las flechas en el turno siguiente y mide las
 * carpetas: dos cuadros alcanzan, y nadie aprieta más rápido.
 */
const lifted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50))),
      ),
  );

test('ordenar arrastrando y filtrar por colegio y ciclo', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  await register(page, `orden-${testInfo.project.name}-${Date.now()}@example.com`);

  await createCourse(page, '1° A', 'Colegio del Aromo');
  await expect(page.getByRole('button', { name: /^Mover / })).toHaveCount(0);
  await createCourse(page, '2° B', 'Instituto Los Álamos');
  await createCourse(page, '3° C', 'Colegio del Aromo');
  await createCourse(page, '4° D', 'Colegio del Aromo', '2026');
  await expectOrder(page, '1° A', '2° B', '3° C', '4° D');

  // Con el teclado: se levanta, se mueve, se suelta y el foco sigue en la carpeta movida.
  const next = mobile ? 'ArrowDown' : 'ArrowRight';
  await handle(page, '1° A').focus();
  await expect(handle(page, '1° A')).toHaveAccessibleDescription(/apretá Espacio o Enter/);
  let response = saved(page);
  await page.keyboard.press('Space');
  await expect(page.getByText('Levantaste 1° A, posición 1 de 4.')).toBeAttached();
  await lifted(page);
  await page.keyboard.press(next);
  await expect(page.getByText('1° A pasa a la posición 2 de 4.')).toBeAttached();
  await page.keyboard.press('Space');
  expect((await response).status()).toBe(200);
  await expectOrder(page, '2° B', '1° A', '3° C', '4° D');
  await expect(handle(page, '1° A')).toBeFocused();
  await page.reload();
  await expectOrder(page, '2° B', '1° A', '3° C', '4° D');

  // Con el mouse o el dedo, desde la agarradera: no abre el curso.
  await handle(page, '1° A').scrollIntoViewIfNeeded();
  const from = await center(handle(page, '1° A'));
  const to = await center(handle(page, '2° B'));
  response = saved(page);
  if (mobile) {
    await swipe(page, from, to);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  }
  expect((await response).status()).toBe(200);
  await expectOrder(page, '1° A', '2° B', '3° C', '4° D');
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expectOrder(page, '1° A', '2° B', '3° C', '4° D');

  if (mobile) {
    // Deslizar sobre una carpeta desplaza la página; no la mueve ni la abre.
    await page.evaluate(() => window.scrollTo(0, 0));
    const start = await center(cards(page).nth(1));
    await swipe(page, start, { x: start.x, y: start.y - 250 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await expect(page).toHaveURL(/\/$/);
    await expectOrder(page, '1° A', '2° B', '3° C', '4° D');
    await cards(page).first().tap();
    await expect(page.getByRole('heading', { name: '1° A' })).toBeVisible();
    await page.goBack();
  }

  // Filtros: quedan en la dirección, sobreviven a recargar y a volver atrás.
  await page.getByLabel('Colegio').selectOption('Colegio del Aromo');
  await expect(page).toHaveURL(/colegio=Colegio/);
  await expectOrder(page, '1° A', '3° C', '4° D');
  await page.reload();
  await expectOrder(page, '1° A', '3° C', '4° D');
  await cards(page).first().click();
  await expect(page.getByRole('heading', { name: '1° A' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Colegio')).toHaveValue('Colegio del Aromo');
  await expectOrder(page, '1° A', '3° C', '4° D');

  // Ordenar con el filtro puesto: la oculta queda en su lugar.
  response = saved(page);
  await handle(page, '1° A').focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('Levantaste 1° A, posición 1 de 3.')).toBeAttached();
  await lifted(page);
  await page.keyboard.press(next);
  await expect(page.getByText('1° A pasa a la posición 2 de 3.')).toBeAttached();
  await page.keyboard.press('Space');
  expect((await response).status()).toBe(200);
  await expectOrder(page, '3° C', '1° A', '4° D');
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await expectOrder(page, '3° C', '2° B', '1° A', '4° D');

  // Sin resultados, y un curso nuevo que el filtro ocultaría.
  await page.getByLabel('Colegio').selectOption('Instituto Los Álamos');
  await page.getByLabel('Ciclo lectivo').selectOption('2026');
  await expect(page.getByRole('heading', { name: 'No hay cursos con esos filtros' })).toBeVisible();
  await createCourse(page, '5° E', 'Colegio del Aromo');
  await expect(page.getByText('Curso creado. Quitamos los filtros para que lo veas.')).toBeVisible();
  await expectOrder(page, '3° C', '2° B', '1° A', '4° D', '5° E');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
