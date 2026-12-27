import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { securityStamp } from '../scripts/lib/vercel-output.mjs';

// Los puertos de `pnpm dev`; las pruebas de punta a punta pasan otros para convivir con él.
const CLIENT_PORT = Number(process.env.CLIENT_PORT || 5174);
const API_PORT = Number(process.env.API_PORT || 3001);

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    securityStamp(),
    // Solo arma el service worker del build (`pnpm dev` queda sin). El manifest es un archivo de
    // public/ y lo registra la app (app/pwa/UpdatePrompt), que además ofrece la versión nueva.
    VitePWA({
      manifest: false,
      registerType: 'prompt',
      injectRegister: false,
      workbox: {
        // Guarda la app publicada y nada más: sin `runtimeCaching`, ni la API ni Google pasan por él.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:[/?]|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
