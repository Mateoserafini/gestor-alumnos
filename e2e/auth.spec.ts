import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'clave-de-prueba-123';

const heading = (page: Page, name: string) => page.getByRole('heading', { name });

async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByLabel('Contraseña', { exact: true }).press('Enter');
}

async function logOut(page: Page) {
  await page.getByRole('button', { name: 'Profe Inventada' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
}

test('registro, sesión al recargar, salida e ingreso', async ({ page, context }, testInfo) => {
  // Cuenta inventada y distinta en cada corrida.
  const email = `profe-${testInfo.project.name}-${Date.now()}@example.com`;

  await page.goto('/');
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  await page.getByRole('link', { name: 'Creá una' }).click();
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(heading(page, 'Todavía no tenés cursos')).toBeVisible();

  await page.reload();
  await expect(heading(page, 'Todavía no tenés cursos')).toBeVisible();
  // El access token no queda en el navegador y la cookie no la ve el JavaScript.
  const stored = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: sessionStorage.length,
    cookies: document.cookie,
  }));
  expect(stored).toEqual({ local: ['gestora.theme'], session: 0, cookies: '' });

  const otherTab = await context.newPage();
  await otherTab.goto('/login');
  await expect(heading(otherTab, 'Tus cursos')).toBeVisible();

  await logOut(page);
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  await expect(heading(otherTab, 'Entrá a tu cuenta')).toBeVisible();
  await otherTab.close();
  await page.reload();
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();

  // Una página privada pide ingresar y después vuelve.
  await page.goto('/?desde=enlace');
  await expect(page).toHaveURL('/login');
  await logIn(page, email, 'clave-equivocada');
  await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos.');
  await logIn(page, email);
  await expect(heading(page, 'Tus cursos')).toBeVisible();
  await expect(page).toHaveURL('/?desde=enlace');
});
