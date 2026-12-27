import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

const VARIANTS = {
  primary: 'bg-accent text-accent-ink hovered:bg-accent-hover',
  secondary: 'border border-edge bg-sheet text-ink hovered:bg-paper-3',
  quiet: 'text-ink hovered:bg-paper-3',
  /** Solo para confirmar lo que no se puede deshacer. */
  danger: 'bg-fail text-sheet hovered:brightness-92',
};

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof VARIANTS;
  icon?: LucideIcon;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  icon: Icon,
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-field px-4 text-sm font-semibold whitespace-nowrap transition-[translate,background-color] duration-120 ease-out active:not-disabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {loading ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      ) : (
        Icon && <Icon aria-hidden className="size-4" />
      )}
      {children}
    </button>
  );
}
