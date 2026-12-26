import type { ComponentProps } from 'react';

/** Hoja sobre el escritorio. No va una Card dentro de otra. */
export function Card({ className = '', ...props }: ComponentProps<'div'>) {
  return <div className={`rounded-card bg-sheet shadow-sheet ${className}`} {...props} />;
}
