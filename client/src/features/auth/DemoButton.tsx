import { DEMO_HOURS } from '@gestora/shared/auth';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { useAuth } from './AuthProvider';

/** "Probar sin registrarte": un clic y adentro, con datos inventados. */
export function DemoButton() {
  const { startDemo } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function start() {
    setError(undefined);
    setPending(true);
    try {
      // La página que pedía otra cuenta no existe en una demo: se empieza en la portada.
      await navigate('.', { replace: true, state: null });
      await startDemo();
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-rule pt-4">
      {error && <Notice tone="error">{error}</Notice>}
      <Button variant="secondary" loading={pending} onClick={() => void start()}>
        Probar sin registrarte
      </Button>
      <p className="text-center text-xs text-muted">
        Con datos inventados. Se borra en {DEMO_HOURS} horas.
      </p>
    </div>
  );
}
