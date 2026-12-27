import { expect, test, type Page } from '@playwright/test';
import clearRateLimits from './global-setup';

const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const notice = (page: Page) => page.getByRole('complementary', { name: 'Cuenta demo' });
const tryDemo = (page: Page) => page.getByRole('button', { name: 'Probar sin registrarte' });

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function startDemo(page: Page) {
  // El tope es de 4 demos por hora desde una IP, y acá todas salen de la misma.
  await clearRateLimits();
  await tryDemo(page).click();
  await expect(heading(page, 'Tus cursos')).toBeVisible();
  await expect(notice(page)).toContainText('Es una demo con datos inventados. Se borra el ');
}

test('probar sin registrarte: entrar, usarla, que termine y pasar a una cuenta propia', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await startDemo(page);
  await noHorizontalScroll(page);

  // Los datos inventados, con sus notas, y se puede escribir en ellos.
  await page.getByRole('link', { name: /3° B/ }).click();
  await page.getByRole('button', { name: 'Acosta, Agustina', exact: true }).click();
  const student = page.getByRole('dialog', { name: 'Acosta, Agustina' });
  const observations = student.getByRole('textbox', { name: 'Observaciones' });
  await observations.fill('Escrito en la demo.');
  await student
    .getByRole('region', { name: 'Observaciones' })
    .getByRole('button', { name: 'Guardar' })
    .click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
  await page.reload();
  await expect(observations).toHaveValue('Escrito en la demo.');
  await student.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(notice(page)).toBeVisible();
  await noHorizontalScroll(page);

  await page.goto('/settings');
  await expect(heading(page, 'Apariencia')).toBeVisible();
  await expect(heading(page, 'Sesiones')).toHaveCount(0);

  // Vencida, el navegador tira la cookie: el ingreso dice qué pasó.
  await context.clearCookies();
  await page.reload();
  await expect(page.getByText('La demo terminó.')).toBeVisible();
  await noHorizontalScroll(page);

  await startDemo(page);
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: 'Crear mi cuenta' }).click();
  await expect(heading(page, 'Creá tu cuenta')).toBeVisible();
  await expect(page).toHaveURL('/register');
  await expect(tryDemo(page)).toBeVisible();
  await expect(page.getByText('La demo terminó.')).toHaveCount(0);
});
