import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  /** Nombre accesible; también se muestra al pasar el mouse. */
  label: string;
  icon: LucideIcon;
};

export function IconButton({
  label,
  icon: Icon,
  className = '',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-field text-ink-2 transition-[translate,background-color] duration-120 ease-out hovered:bg-paper-3 active:not-disabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 ${className}`}
      {...props}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
