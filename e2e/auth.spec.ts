import { expect, test, type Page } from '@playwright/test';
import { linkFor } from './mail';

const PASSWORD = 'clave-de-prueba-123';

const heading = (page: Page, name: string) => page.getByRole('heading', { name });

async function logIn(page: Page, email: string, password = PASSWORD) {
  // La pantalla anterior puede tener su propio campo Email: primero, estar en el ingreso.
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByLabel('Contraseña', { exact: true }).press('Enter');
}

async function logOut(page: Page) {
  await page.getByRole('button', { name: 'Profe Inventada' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
}

test('registro, verificación, sesión al recargar, salida e ingreso', async ({ page, context }, testInfo) => {
  // Cuenta inventada y distinta en cada corrida.
  const email = `profe-${testInfo.project.name}-${Date.now()}@example.com`;

  await page.goto('/');
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();
  await page.getByRole('link', { name: 'Creá una' }).click();
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();

  // Sin verificar el email no hay app, ni al recargar.
  await expect(heading(page, 'Revisá tu correo')).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Revisá tu correo')).toBeVisible();
  const link = await linkFor(email);
  await page.goto(link);
  // Abrir el link no verifica nada: pide la contraseña. El token sale de la dirección al leerlo.
  await expect(page.getByText(/Para confirmar que sos vos/)).toBeVisible();
  await expect(page).toHaveURL('/verify-email');
  const password = page.getByLabel('Contraseña', { exact: true });
  await password.fill('clave-equivocada');
  await page.getByRole('button', { name: 'Verificar mi email' }).click();
  await expect(page.getByRole('alert')).toHaveText('Esa no es la contraseña de esta cuenta.');
  await password.fill(PASSWORD);
  await page.getByRole('button', { name: 'Verificar mi email' }).click();
  await expect(page.getByText('Tu email quedó verificado.')).toBeVisible();
  await page.getByRole('link', { name: 'Ir a tus cursos' }).click();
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

test('recuperar la contraseña: el link cambia la clave y cierra la sesión', async ({
  page,
  browser,
}, testInfo) => {
  const email = `olvido-${testInfo.project.name}-${Date.now()}@example.com`;
  const next = 'clave-nueva-de-prueba';
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(heading(page, 'Revisá tu correo')).toBeVisible();

  // Desde otro equipo, sin sesión.
  const context = await browser.newContext(testInfo.project.use);
  const other = await context.newPage();
  await other.goto('/login');
  await other.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  // El ingreso también tiene un campo Email: primero, estar en la recuperación.
  await expect(heading(other, 'Recuperá tu contraseña')).toBeVisible();
  await other.getByLabel('Email').fill(email);
  await other.getByRole('button', { name: 'Mandarme el link' }).click();
  // La respuesta tarda 4 s a propósito, exista o no la cuenta.
  await expect(other.getByText(/Si existe una cuenta con ese email/)).toBeVisible({
    timeout: 10_000,
  });

  const link = await linkFor(email);
  await other.goto(link);
  await expect(other).toHaveURL('/reset-password');
  await other.getByLabel('Contraseña nueva', { exact: true }).fill(next);
  await other.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(other.getByText('Tu contraseña se actualizó.')).toBeVisible();

  // El link ya no sirve.
  await other.goto('/login');
  await other.goto(link);
  await other.getByLabel('Contraseña nueva', { exact: true }).fill(next);
  await other.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(other.getByRole('alert')).toContainText('no es válido o venció');

  // La sesión que estaba abierta se cerró.
  await page.reload();
  await expect(heading(page, 'Entrá a tu cuenta')).toBeVisible();

  await other.getByRole('link', { name: 'Pedir otro link' }).click();
  await other.getByRole('link', { name: 'Volver al ingreso' }).click();
  await logIn(other, email, PASSWORD);
  await expect(other.getByRole('alert')).toHaveText('Email o contraseña incorrectos.');
  await logIn(other, email, next);
  // Probó que el email es suyo: entra verificada.
  await expect(heading(other, 'Todavía no tenés cursos')).toBeVisible();
  await context.close();
});
