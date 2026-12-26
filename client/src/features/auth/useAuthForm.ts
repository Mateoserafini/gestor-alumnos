import { fieldIssueSchema } from '@gestora/shared/api';
import { useRef, useState, type FormEvent } from 'react';
import type { ZodType } from 'zod';
import { ApiRequestError } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';

type FieldErrors = Partial<Record<string, string>>;

/** El primer mensaje de cada campo que el formulario tiene. */
function fieldErrors(form: HTMLFormElement, issues: unknown[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const parsed = fieldIssueSchema.safeParse(issue);
    if (!parsed.success) continue;
    const field = String(parsed.data.path[0]);
    if (form.elements.namedItem(field)) errors[field] ??= parsed.data.message;
  }
  return errors;
}

function serverFieldErrors(form: HTMLFormElement, error: unknown): FieldErrors {
  if (!(error instanceof ApiRequestError)) return {};
  if (error.code === 'EMAIL_TAKEN') return { email: error.message };
  return error.code === 'VALIDATION_ERROR' ? fieldErrors(form, error.details) : {};
}

/**
 * Formularios de ingreso y registro: valida con el esquema compartido, no envía dos veces y pone
 * cada error junto a su campo (o arriba del botón si no es de ninguno).
 */
export function useAuthForm<T>(schema: ZodType<T>, submit: (input: T) => Promise<void>) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  function showFields(form: HTMLFormElement, next: FieldErrors) {
    setErrors(next);
    const first = form.elements.namedItem(Object.keys(next)[0] ?? '');
    if (first instanceof HTMLElement) first.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    setFormError(undefined);
    const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
    if (!parsed.success) {
      showFields(form, fieldErrors(form, parsed.error.issues));
      return;
    }

    busy.current = true;
    setPending(true);
    setErrors({});
    try {
      await submit(parsed.data);
    } catch (error) {
      const fields = serverFieldErrors(form, error);
      if (Object.keys(fields).length > 0) showFields(form, fields);
      else setFormError(errorMessage(error));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Al corregir un campo se le saca el error. */
  function onChange(event: FormEvent<HTMLFormElement>) {
    const { name } = event.target as HTMLInputElement;
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  }

  return { errors, formError, pending, formProps: { noValidate: true, onSubmit, onChange } };
}
