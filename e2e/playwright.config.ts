import { defineConfig, devices } from '@playwright/test';
import { TEST_DATABASE_URL } from '../server/src/test/database-url';

// Puertos propios: un `pnpm dev` abierto (3001 y 5174) sigue andando mientras corren.
const CLIENT_PORT = process.env.CLIENT_PORT || '5274';
const API_PORT = process.env.API_PORT || '3101';
const CLIENT_URL = `http://localhost:${CLIENT_PORT}`;

export default defineConfig({
  testDir: '.',
  // Corre con los servidores ya levantados y la base de pruebas migrada.
  globalSetup: './global-setup.ts',
  outputDir: '../test-results',
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: CLIENT_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  // reuseExistingServer en false: un servidor ya abierto puede estar usando gestor_dev y las
  // pruebas no pueden escribir ahí. Si los puertos están ocupados, Playwright avisa y no corre.
  webServer: [
    {
      // El server de siempre, con los mails en memoria para poder leer sus links.
      command:
        'pnpm --filter server db:migrate:test && pnpm --filter server exec tsx src/test/e2e-server.ts',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: {
        NODE_ENV: 'development',
        PORT: API_PORT,
        DATABASE_URL: TEST_DATABASE_URL,
        CORS_ALLOWED_ORIGINS: CLIENT_URL,
        APP_URL: CLIENT_URL,
        // Vacías cuentan como ausentes: nunca sale un mail de verdad.
        RESEND_API_KEY: '',
        MAIL_FROM: '',
        GOOGLE_CLIENT_ID: '',
      },
      reuseExistingServer: false,
      cwd: '..',
    },
    {
      // Vite permite un solo `dev` por proyecto; las pruebas tienen su puerto y conviven con otro.
      command: 'pnpm --filter client dev --bypass-lock',
      url: CLIENT_URL,
      env: { CLIENT_PORT, API_PORT },
      reuseExistingServer: false,
      cwd: '..',
    },
  ],
});
