import { CircleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export type FieldProps = {
  label: string;
  /** El rótulo queda solo para lectores de pantalla (p. ej. en una grilla con encabezados). */
  hideLabel?: boolean;
  description?: string;
  error?: string;
};

export const CONTROL_CLASS =
  'min-h-11 w-full rounded-field border border-edge bg-sheet px-3 text-base text-ink placeholder:text-muted hovered:bg-paper-2 disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-fail';

type ControlProps = {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
};

/** Une el rótulo, la ayuda y el error con el control. */
export function Field({
  id,
  label,
  hideLabel,
  description,
  error,
  children,
}: FieldProps & { id?: string; children: (control: ControlProps) => ReactNode }) {
  const generated = useId();
  const controlId = id ?? generated;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={controlId} className={hideLabel ? 'sr-only' : 'text-sm font-semibold'}>
        {label}
      </label>
      {children({
        id: controlId,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [descriptionId, errorId].filter(Boolean).join(' ') || undefined,
      })}
      {description && (
        <p id={descriptionId} className="text-xs text-muted">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-xs font-semibold text-fail">
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
