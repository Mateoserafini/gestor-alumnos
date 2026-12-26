import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { CONTROL_CLASS, Field, type FieldProps } from './Field';

/** Select nativo: con el teclado se elige escribiendo el número o la primera letra. */
export function SelectField({
  id,
  label,
  hideLabel,
  description,
  error,
  className = '',
  children,
  ...props
}: ComponentProps<'select'> & FieldProps) {
  return (
    <Field {...{ id, label, hideLabel, description, error }}>
      {(control) => (
        <div className="relative">
          <select
            {...control}
            className={`${CONTROL_CLASS} appearance-none pr-8 ${className}`}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted max-sm:right-1"
          />
        </div>
      )}
    </Field>
  );
}
