import type { ComponentProps, ReactNode } from 'react';
import { CONTROL_CLASS, Field, type FieldProps } from './Field';

export type TextFieldProps = ComponentProps<'input'> &
  FieldProps & {
    /** Control pegado al borde derecho del campo. */
    trailing?: ReactNode;
  };

export function TextField({
  id,
  label,
  hideLabel,
  description,
  error,
  trailing,
  className = '',
  ...props
}: TextFieldProps) {
  return (
    <Field {...{ id, label, hideLabel, description, error }}>
      {(control) => (
        <div className="relative">
          <input
            {...control}
            className={`${CONTROL_CLASS} ${trailing ? 'pr-12' : ''} ${className}`}
            {...props}
          />
          {trailing && <div className="absolute inset-y-0 right-0 flex">{trailing}</div>}
        </div>
      )}
    </Field>
  );
}
