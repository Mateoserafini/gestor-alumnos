import { Folder } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

const WIDTH = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10';

export function AppShell({ userMenu, children }: { userMenu?: ReactNode; children: ReactNode }) {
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
      <main className={`${WIDTH} py-6 lg:py-8`}>{children}</main>
    </div>
  );
}
