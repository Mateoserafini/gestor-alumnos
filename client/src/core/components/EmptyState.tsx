import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  heading: Heading = 'h3',
}: {
  icon?: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  /** `h2` cuando es toda la pantalla y no hay otro título antes. */
  heading?: 'h2' | 'h3';
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-edge px-6 py-14 text-center">
      {Icon && <Icon aria-hidden className="size-10 text-accent" strokeWidth={1.5} />}
      <Heading className="text-xl font-bold">{title}</Heading>
      <p className="max-w-[44ch] text-ink-2">{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
