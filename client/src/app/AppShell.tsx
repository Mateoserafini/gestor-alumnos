import { Folder } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useRescueFocus } from '../core/navigation/useRescueFocus';

const WIDTH = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10';

export function AppShell({
  userMenu,
  notice,
  children,
}: {
  userMenu?: ReactNode;
  /** Franja fija bajo el encabezado. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  // Abrir el panel de un alumno no es cambiar de pantalla.
  useRescueFocus(pathname.replace(/\/students\/[^/]+$/, ''));

  return (
    <div className="min-h-dvh">
      <header data-behind-panel className="border-b border-rule bg-sheet">
        <div className={`${WIDTH} flex min-h-16 items-center justify-between gap-3`}>
          <h1 className="text-lg font-bold">
            <Link to="/" className="flex min-h-11 items-center gap-2 rounded-field">
              <Folder aria-hidden className="size-6 shrink-0 fill-accent-soft text-accent" />
              Gestora de Alumnos
            </Link>
          </h1>
          {userMenu}
        </div>
      </header>
      {notice && (
        <div data-behind-panel className="border-b border-rule bg-paper-3">
          <div className={WIDTH}>{notice}</div>
        </div>
      )}
      <main tabIndex={-1} className={`${WIDTH} py-6 outline-none lg:py-8`}>
        {children}
      </main>
    </div>
  );
}
