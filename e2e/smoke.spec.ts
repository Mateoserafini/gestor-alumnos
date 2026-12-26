import { expect, test } from '@playwright/test';

test('la página carga y la API responde a través del proxy', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Gestora de Alumnos' })).toBeVisible();

  const health = await request.get('/api/v1/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ data: { status: 'ok', db: 'up' } });
});
