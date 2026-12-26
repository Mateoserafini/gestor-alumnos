import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-field text-sm font-semibold text-ink-2"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}
