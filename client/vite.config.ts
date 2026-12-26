import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Los puertos de `pnpm dev`; las pruebas de punta a punta pasan otros para convivir con él.
const CLIENT_PORT = Number(process.env.CLIENT_PORT || 5174);
const API_PORT = Number(process.env.API_PORT || 3001);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: CLIENT_PORT,
    strictPort: true,
    proxy: { '/api': `http://localhost:${API_PORT}` },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
