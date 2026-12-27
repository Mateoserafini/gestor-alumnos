import type { PublicUser } from '@gestora/shared/auth';
import { ChevronDown, LogOut, Moon, Settings, Sun, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { InstallApp } from '../../app/pwa/InstallApp';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { useConfirmLeave } from '../../core/navigation/unsaved';
import { useAuth } from './AuthProvider';

export function UserMenu({ user }: { user: PublicUser }) {
  const { logout, savePreferences } = useAuth();
  const dark = user.theme === 'dark';
  const confirmLeave = useConfirmLeave();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  async function signOut() {
    setError(undefined);
    setPending(true);
    try {
      await logout();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
      // La pregunta por lo que falta guardar cierra el menú, y el aviso está acá.
      setOpen(true);
      return false;
    }
  }

  return (
    <div
      ref={root}
      className="relative min-w-0"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <Button
        ref={trigger}
        variant="quiet"
        icon={UserRound}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="max-w-full"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="max-w-[24ch] truncate max-sm:sr-only">{user.name}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </Button>
      {open && (
        <div
          id={panelId}
          className="absolute top-full right-0 z-40 mt-1 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-card bg-sheet p-4 shadow-pop"
        >
          <div className="min-w-0 break-words">
            <p className="font-bold">{user.name}</p>
            {!user.demoExpiresAt && <p className="text-sm text-muted">{user.email}</p>}
          </div>
          <div className="flex flex-col gap-1 border-y border-rule py-2">
            <Button
              variant="quiet"
              icon={dark ? Sun : Moon}
              className="justify-start"
              onClick={() => savePreferences({ theme: dark ? 'light' : 'dark' })}
            >
              {dark ? 'Usar tema claro' : 'Usar tema oscuro'}
            </Button>
            <Link
              to="/settings"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-11 items-center gap-2 rounded-field px-4 text-sm font-semibold hovered:bg-paper-3"
            >
              <Settings aria-hidden className="size-4" />
              Preferencias
            </Link>
            <InstallApp />
          </div>
          {error && (
            <Notice tone="error">
              No se pudo cerrar la sesión. Sigue abierta en este equipo. {error}
            </Notice>
          )}
          <Button
            variant="secondary"
            icon={LogOut}
            loading={pending}
            onClick={() => confirmLeave(signOut)}
          >
            Cerrar sesión
          </Button>
        </div>
      )}
    </div>
  );
}
