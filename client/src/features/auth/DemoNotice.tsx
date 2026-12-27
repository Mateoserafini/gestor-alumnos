import { useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { useConfirmLeave } from '../../core/navigation/unsaved';
import { useAuth } from './AuthProvider';

/** Día y hora en el reloj de quien mira; dura un día, así que alcanza con el nombre del día. */
function when(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('es-AR', { weekday: 'long' });
  const time = date.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `el ${day} a las ${time}`;
}

/** Lo que se ve en toda la app mientras es una demo, con la salida a una cuenta propia. */
export function DemoNotice({ expiresAt }: { expiresAt: string }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const confirmLeave = useConfirmLeave();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function leave() {
    setError(undefined);
    setPending(true);
    try {
      await logout();
      // `flushSync`: llega junto con la salida; si no, la pantalla privada manda antes al ingreso.
      await navigate('/register', { replace: true, flushSync: true });
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
      return false;
    }
  }

  return (
    <aside aria-label="Cuenta demo" className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 basis-40 text-sm text-ink-2">
          Es una demo con datos inventados. Se borra {when(expiresAt)}.
        </p>
        <Button variant="secondary" loading={pending} onClick={() => confirmLeave(leave)}>
          Crear mi cuenta
        </Button>
      </div>
      {error && <Notice tone="error">No se pudo salir de la demo. {error}</Notice>}
    </aside>
  );
}
