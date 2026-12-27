import { expect, test, type Page } from '@playwright/test';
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
const card = (page: Page) => page.getByRole('link', { name: /3° B/ });
const actions = (page: Page) =>
  page.getByRole('button', { name: 'Acciones de 3° B Matemática' });

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('crear, editar, archivar y restaurar un curso, sin que otra profesora lo vea', async ({
  page,
  browser,
}, testInfo) => {
  const run = `${testInfo.project.name}-${Date.now()}`;
  await register(page, `cursos-${run}@example.com`);

  // Los obligatorios, junto a su campo.
  await page.getByRole('button', { name: 'Crear curso' }).click();
  await panel(page).getByRole('button', { name: 'Crear curso' }).click();
  await expect(panel(page).getByLabel('Colegio')).toHaveAccessibleDescription(
    'Ingresá el colegio.',
  );
  await expect(panel(page).getByLabel('Colegio')).toBeFocused();
  await expect(panel(page).getByLabel('Año y división')).toHaveAttribute('aria-invalid', 'true');

  await panel(page).getByLabel('Colegio').fill('Colegio del Aromo');
  await panel(page).getByLabel('Materia').fill('Matemática');
  await panel(page).getByLabel('Año y división').fill('3° B');
  await panel(page).getByLabel('Turno').selectOption('morning');
  // En un navegador de verdad, Enter envía aunque el botón esté fuera del <form>.
  await panel(page).getByLabel('Año y división').press('Enter');
  await expect(card(page)).toContainText('Sin alumnos');
  await expect(card(page)).toContainText('Turno mañana');
  await expect(panel(page)).toHaveCount(0);
  await noHorizontalScroll(page);

  // Color e ícono. Los radios están dibujados como fichas: se toca la ficha.
  await actions(page).click();
  await page.getByRole('button', { name: 'Editar' }).click();
  await panel(page).getByTitle('Verde', { exact: true }).click();
  await panel(page).getByTitle('Física', { exact: true }).click();
  await panel(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(actions(page)).toBeFocused();
  await page.reload();
  await expect(card(page).locator('svg.lucide-atom')).toBeVisible();
  await actions(page).click();
  await page.getByRole('button', { name: 'Editar' }).click();
  await expect(panel(page).getByRole('radio', { name: 'Verde' })).toBeChecked();

  // Con cambios sin guardar, Escape pregunta.
  await panel(page).getByLabel('Materia').fill('Otra');
  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog', { name: '¿Descartar los cambios?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Descartar' }).click();
  await expect(panel(page)).toHaveCount(0);

  await card(page).click();
  await expect(page.getByRole('heading', { name: '3° B Matemática' })).toBeVisible();
  await expect(page.getByText('Se aprueba con 7.')).toBeVisible();
  await noHorizontalScroll(page);
  const courseUrl = page.url();
  await page.getByRole('link', { name: 'Tus cursos' }).click();

  // Archivar y restaurar.
  await actions(page).click();
  await page.getByRole('button', { name: 'Archivar' }).click();
  const confirm = page.getByRole('dialog', { name: '¿Archivar 3° B Matemática?' });
  await expect(confirm).toContainText('No se pierde nada');
  await confirm.getByRole('button', { name: 'Archivar' }).click();
  await expect(page.getByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
  await page.getByRole('link', { name: 'Cursos archivados' }).click();
  await expect(card(page)).toBeVisible();
  await card(page).click();
  await expect(page.getByText(/Este curso está archivado/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Cursos archivados' }).click();
  await page.getByRole('button', { name: 'Restaurar 3° B Matemática' }).click();
  await expect(page.getByText('No tenés cursos archivados')).toBeVisible();
  await page.getByRole('link', { name: 'Tus cursos' }).click();
  await expect(card(page)).toBeVisible();

  // Otra profesora no ve nada de esto.
  const context = await browser.newContext(testInfo.project.use);
  const stranger = await context.newPage();
  await register(stranger, `otra-${run}@example.com`);
  await expect(card(stranger)).toHaveCount(0);
  await stranger.getByRole('link', { name: 'Cursos archivados' }).click();
  await expect(stranger.getByText('No tenés cursos archivados')).toBeVisible();
  await stranger.goto(courseUrl);
  await expect(
    stranger.getByRole('heading', { name: 'No encontramos ese curso' }),
  ).toBeVisible();
  await context.close();
});

test('archivar un curso, fallar el año y eliminarlo para siempre', async ({ page }, testInfo) => {
  await register(page, `eliminar-curso-${testInfo.project.name}-${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Crear curso' }).click();
  await panel(page).getByLabel('Colegio').fill('Colegio del Aromo');
  await panel(page).getByLabel('Materia').fill('Matemática');
  await panel(page).getByLabel('Año y división').fill('3° B');
  await panel(page).getByLabel('Año y división').press('Enter');
  await card(page).click();
  const courseUrl = page.url();
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const add = page.getByRole('dialog', { name: 'Agregar alumno' });
  await add.getByLabel('Nombre').fill('Ana');
  await add.getByLabel('Apellido').fill('Acosta');
  await add.getByLabel('Apellido').press('Enter');
  await expect(add.getByText('Agregaste a Acosta, Ana.')).toBeVisible();
  await add.getByRole('button', { name: 'Listo' }).click();

  // Activo: no se puede eliminar.
  await expect(page.getByRole('button', { name: /Eliminar/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Archivar', exact: true }).click();
  const archive = page.getByRole('dialog', { name: '¿Archivar 3° B Matemática?' });
  await expect(archive).toContainText('se puede eliminar para siempre');
  await archive.getByRole('button', { name: 'Archivar' }).click();
  await expect(page.getByText(/Este curso está archivado/)).toBeVisible();

  await page.getByRole('button', { name: 'Eliminar para siempre' }).click();
  const ask = page.getByRole('dialog', { name: '¿Eliminar para siempre 3° B Matemática?' });
  await expect(ask).toContainText('su único alumno');
  const field = ask.getByRole('textbox');
  const confirm = ask.getByRole('button', { name: 'Eliminar para siempre' });
  await expect(field).toBeFocused();
  await field.fill('3° C');
  await field.press('Enter');
  await expect(confirm).toBeDisabled();
  await noHorizontalScroll(page);
  await field.fill('3° b');

  // El server elimina, pero la respuesta se pierde; antes de eso, "atrás" espera.
  let lose = () => {};
  const held = new Promise<void>((resolve) => (lose = resolve));
  let deletions = 0;
  await page.route('**/api/v1/courses/*', async (route) => {
    if (route.request().method() !== 'DELETE' || deletions++ > 0) return route.continue();
    await route.fetch();
    await held;
    await route.abort();
  });
  await field.press('Enter');
  await expect(confirm).toHaveAttribute('aria-busy', 'true');
  await page.goBack();
  await expect(page).toHaveURL(courseUrl);
  await expect(ask).toBeVisible();
  lose();
  await expect(ask.getByRole('alert')).toContainText('No se pudo conectar.');
  await confirm.click();

  await expect(page).toHaveURL(/\/archived$/);
  await expect(page.getByText('Se eliminó 3° B Matemática.')).toBeVisible();
  await expect(page.getByText('No tenés cursos archivados')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No tenés cursos archivados')).toBeVisible();
  await expect(page.getByText('Se eliminó 3° B Matemática.')).toHaveCount(0);
  await page.goto(courseUrl);
  await expect(page.getByRole('heading', { name: 'No encontramos ese curso' })).toBeVisible();
});
