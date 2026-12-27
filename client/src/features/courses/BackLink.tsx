import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { usePanelMemory } from './PanelMemory';

export function BackLink({ to, children }: { to: string; children: string }) {
  const { panelPath } = usePanelMemory();
  return (
    <Link
      // Al panel se vuelve como lo dejó.
      to={to === '/' ? panelPath : to}
      className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-field text-sm font-semibold text-ink-2"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}
