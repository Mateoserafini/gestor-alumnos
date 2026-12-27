import { useEffect, useState } from 'react';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';

/**
 * Registra el service worker y ofrece la versión nueva. Nunca recarga sola: solo con "Actualizar",
 * y no si hay algo sin guardar. Solo el build publicado tiene service worker (`pnpm dev`, no).
 */
export function UpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const container = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let mounted = true;

    const offer = (worker: ServiceWorker) => {
      if (mounted) setWaiting(worker);
    };
    // Sin un service worker anterior es la primera instalación, no una versión nueva. La página de
    // esa primera vez no tiene ninguno al mando: por eso se mira también el que estaba activo.
    const replaces = () => !!(container.controller || registration?.active);
    const watch = () => {
      const worker = registration?.installing;
      if (!worker) return;
      const update = replaces();
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && update) offer(worker);
      });
    };
    // Una app instalada puede quedar abierta días: se busca otra versión al volver a ella.
    const check = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {});
    };

    void container
      .register('/sw.js')
      .then((found) => {
        registration = found;
        if (found.waiting && replaces()) offer(found.waiting);
        watch();
        found.addEventListener('updatefound', watch);
      })
      // Sin service worker la app anda igual, con internet.
      .catch(() => {});
    document.addEventListener('visibilitychange', check);

    return () => {
      mounted = false;
      registration?.removeEventListener('updatefound', watch);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  if (!waiting) return null;

  function update(worker: ServiceWorker) {
    // La misma pregunta que hace el navegador antes de recargar: la contesta la protección de
    // cambios sin guardar (core/navigation/unsaved), esté donde esté montada.
    const safe = window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    setUnsaved(!safe);
    if (!safe) return;
    // Ya no está esperando: otra pestaña la activó.
    if (worker.state !== 'installed') return window.location.reload();
    const reload = () => window.location.reload();
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
    } else {
      // Una página sin service worker al mando no recibe `controllerchange`.
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') reload();
      });
    }
    worker.postMessage({ type: 'SKIP_WAITING' });
  }

  return (
    <Notice floating onDismiss={() => setWaiting(null)}>
      <div data-update-notice className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p>Hay una versión nueva</p>
        <Button variant="secondary" onClick={() => update(waiting)}>
          Actualizar
        </Button>
        {unsaved && <p className="basis-full">Guardá los cambios antes de actualizar.</p>}
      </div>
    </Notice>
  );
}
