import { WifiOff } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../core/components/Button';

/**
 * La app necesita internet. Sin conexión tapa todo, sin desmontar nada: lo escrito sigue ahí
 * cuando vuelve.
 */
export function OfflineScreen() {
  const [offline, setOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const read = () => setOffline(!navigator.onLine);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);

  return offline ? <OfflineDialog onBack={() => setOffline(false)} /> : null;
}

function OfflineDialog({ onBack }: { onBack: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  // Modal: lo de atrás no recibe teclas. Se cierra antes de salir del DOM para devolver el foco.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function retry() {
    setFailed(false);
    setChecking(true);
    try {
      // Cualquier respuesta del server es conexión; el service worker nunca contesta la API.
      await fetch('/api/v1/health', { cache: 'no-store' });
      onBack();
    } catch {
      setFailed(true);
      setChecking(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape no la cierra: sin internet no hay nada atrás para usar.
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.preventDefault();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink"
    >
      <div className="flex min-h-full flex-col items-center justify-center gap-3 px-4 py-8 text-center">
        <WifiOff aria-hidden className="size-10 text-accent" strokeWidth={1.5} />
        <h2 id={titleId} className="text-2xl font-bold">
          Sin conexión
        </h2>
        <p className="max-w-[36ch] text-ink-2">
          Gestora de Alumnos necesita internet. Revisá tu conexión.
        </p>
        <Button className="mt-2" loading={checking} onClick={() => void retry()}>
          Reintentar
        </Button>
        <p role="status" className="min-h-6 text-sm text-muted">
          {failed && 'Todavía no hay conexión.'}
        </p>
      </div>
    </dialog>
  );
}
