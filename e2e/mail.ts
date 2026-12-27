import { expect, type Page } from '@playwright/test';
import clearRateLimits from './global-setup';

/** El server de pruebas guarda los mails en vez de mandarlos (`server/src/test/e2e-server.ts`). */
const API_URL = `http://localhost:${process.env.API_PORT || '3101'}`;

/** El link del último mail mandado a esa dirección. */
export async function linkFor(email: string): Promise<string> {
  const response = await fetch(`${API_URL}/__e2e/link?to=${encodeURIComponent(email)}`);
  const { link } = (await response.json()) as { link: string | null };
  if (!link) throw new Error(`No se mandó ningún mail a ${email}`);
  return link;
}

/** El token del último link mandado a esa dirección. */
export const tokenFor = async (email: string) =>
  new URL(await linkFor(email)).hash.replace('#token=', '');

/**
 * Verifica la cuenta recién creada sin cargar la página del link, que ya se prueba en
 * `auth.spec.ts`: así las pruebas largas no gastan su tiempo en eso.
 */
export async function verifyFromCheckEmail(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Revisá tu correo' })).toBeVisible();
  const data = { token: await tokenFor(email), password };
  // La respuesta deja en el navegador la cookie de la sesión nueva.
  expect((await page.request.post('/api/v1/auth/verify-email', { data })).status()).toBe(200);
  await page.getByRole('button', { name: 'Ya verifiqué' }).click();
  await clearRateLimits();
}
