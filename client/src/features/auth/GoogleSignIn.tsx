import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { errorMessage } from '../../core/api/errorMessage';
import { Notice } from '../../core/components/Notice';
import { useAuth } from './AuthProvider';
import { useAuthConfig } from './useAuthConfig';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** Lo que se usa de Google Identity Services. */
interface GoogleId {
  initialize(options: {
    client_id: string;
    nonce: string;
    ux_mode: 'popup';
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(
    box: HTMLElement,
    options: {
      theme: 'outline' | 'filled_black';
      size: 'large';
      text: 'continue_with';
      width: number;
      locale: 'es';
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<void> | undefined;

/** Si esta página tiene el script de Google: ahí no se muestran datos (`RequireAuth`). */
export const hasGoogleScript = () =>
  document.querySelector(`script[src="${SCRIPT_URL}"]`) !== null;

/** El script de Google se baja solo en el ingreso y el registro, y una sola vez. */
function loadGoogle(): Promise<void> {
  if (window.google) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error('No se pudo cargar Google'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** El botón oficial de Google; sin Google configurado no aparece. */
export function GoogleSignIn() {
  const { client } = useAuth();
  const { data } = useAuthConfig();
  const { clientId, nonce } = data?.google ?? {};
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState(false);

  const signIn = useEffectEvent(async (credential: string) => {
    setError(undefined);
    try {
      await client.signIn('/auth/google', { credential });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  });

  useEffect(() => {
    if (!clientId || !nonce) return;
    let cancelled = false;
    loadGoogle().then(
      () => {
        const id = window.google?.accounts.id;
        const target = box.current;
        if (cancelled || !id || !target) return;
        id.initialize({
          client_id: clientId,
          nonce,
          ux_mode: 'popup',
          callback: ({ credential }) => void signIn(credential),
        });
        target.replaceChildren();
        id.renderButton(target, {
          theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          width: Math.min(320, target.clientWidth || 320),
          locale: 'es',
        });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [clientId, nonce]);

  if (!clientId || failed) return null;
  return (
    <div className="mt-4 flex flex-col gap-4">
      <div aria-hidden className="flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-rule" />o<span className="h-px flex-1 bg-rule" />
      </div>
      <div ref={box} className="flex min-h-11 justify-center overflow-hidden" />
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
