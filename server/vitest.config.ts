import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./src/test/global-setup.ts'],
    setupFiles: ['./src/test/setup-env.ts'],
    // Los tests de integración comparten la base gestor_test.
    fileParallelism: false,
  },
});
