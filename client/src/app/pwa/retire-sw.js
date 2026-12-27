// Retiro de emergencia del service worker (documentos/spec.md §7). No se publica desde acá: para
// retirarlo, copiar este archivo a client/public/sw.js, sacar VitePWA de client/vite.config.ts y
// desplegar. No recarga lo que esté abierto: la próxima carga ya sale entera de la red.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.registration.unregister()),
  );
});
