import { Folder } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '../../core/components/Card';

export const LINK_CLASS =
  'inline-flex min-h-11 items-center rounded-field px-1 font-semibold text-accent underline';

/** Pantallas sin sesión: la marca y una sola hoja. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-8">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Folder aria-hidden className="size-8 shrink-0 fill-accent-soft text-accent" />
        Gestora de Alumnos
      </h1>
      <Card className="w-full max-w-sm p-6 sm:p-8">{children}</Card>
    </main>
  );
}
