import { expect, test } from '@playwright/test';

test('la página carga y la API responde a través del proxy', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Gestora de Alumnos' })).toBeVisible();
  // Sin sesión, la portada lleva al ingreso: la app arrancó y habló con la API.
  await expect(page.getByRole('heading', { name: 'Entrá a tu cuenta' })).toBeVisible();

  const health = await request.get('/api/v1/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ data: { status: 'ok', db: 'up' } });
});
