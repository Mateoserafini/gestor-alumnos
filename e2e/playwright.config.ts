import { defineConfig, devices } from '@playwright/test';
import { TEST_DATABASE_URL } from '../server/src/test/database-url';

export default defineConfig({
  testDir: '.',
  // Corre con los servidores ya levantados y la base de pruebas migrada.
  globalSetup: './global-setup.ts',
  outputDir: '../test-results',
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:5174',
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
  // reuseExistingServer en false: un `pnpm dev` abierto usa gestor_dev y las pruebas no pueden
  // escribir ahí. Si los puertos están ocupados, Playwright avisa y no corre.
  webServer: [
    {
      command: 'pnpm --filter server db:migrate:test && pnpm --filter server exec tsx src/main.ts',
      url: 'http://localhost:3001/api/v1/health',
      env: {
        NODE_ENV: 'development',
        PORT: '3001',
        DATABASE_URL: TEST_DATABASE_URL,
        CORS_ALLOWED_ORIGINS: 'http://localhost:5174',
      },
      reuseExistingServer: false,
      cwd: '..',
    },
    {
      // Vite permite un solo `dev` por proyecto; las pruebas tienen su puerto y conviven con otro.
      command: 'pnpm --filter client dev --bypass-lock',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
      cwd: '..',
    },
  ],
});
