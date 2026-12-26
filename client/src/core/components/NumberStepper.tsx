import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { CONTROL_CLASS, Field, type FieldProps } from './Field';
import { IconButton } from './IconButton';

type NumberStepperProps = Omit<FieldProps, 'hideLabel'> & {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** Número entero entre `min` y `max`: botones, flechas del teclado o escrito a mano. */
export function NumberStepper({
  label,
  description,
  error,
  value,
  min,
  max,
  disabled,
  onChange,
}: NumberStepperProps) {
  // Mientras se escribe puede haber texto fuera de rango o vacío; se ajusta al salir del campo.
  const [draft, setDraft] = useState<string | null>(null);

  const step = (delta: number) => {
    setDraft(null);
    onChange(Math.min(max, Math.max(min, value + delta)));
  };

  const commit = () => {
    if (draft) {
      const next = Math.min(max, Math.max(min, Math.round(Number(draft))));
      if (next !== value) onChange(next);
    }
    setDraft(null);
  };

  return (
    <Field {...{ label, description, error }}>
      {(control) => (
        <div className="flex items-center gap-1">
          <IconButton
            label={`Restar uno a ${label}`}
            icon={Minus}
            className="border border-edge bg-sheet"
            disabled={disabled || value <= min}
            onClick={() => step(-1)}
          />
          <input
            {...control}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            disabled={disabled}
            value={draft ?? value}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              const next = Number(text);
              if (text && Number.isInteger(next) && next >= min && next <= max) onChange(next);
            }}
            onBlur={commit}
            // Enter no envía el formulario con un valor distinto del que se ve: primero se ajusta.
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || draft === null) return;
              if (!draft || Number(draft) !== value) event.preventDefault();
              commit();
            }}
            className={`${CONTROL_CLASS} w-16! [appearance:textfield] text-center font-semibold tabular-nums [&::-webkit-inner-spin-button]:appearance-none`}
          />
          <IconButton
            label={`Sumar uno a ${label}`}
            icon={Plus}
            className="border border-edge bg-sheet"
            disabled={disabled || value >= max}
            onClick={() => step(1)}
          />
        </div>
      )}
    </Field>
  );
}
