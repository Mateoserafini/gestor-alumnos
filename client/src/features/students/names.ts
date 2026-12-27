import { fieldIssueSchema } from '@gestora/shared/api';
import { createStudentInputSchema } from '@gestora/shared/students';

export type NameErrors = { firstName?: string; lastName?: string };

/** El primer mensaje de cada campo. */
export function fieldErrors(issues: unknown[]): NameErrors {
  const errors: NameErrors = {};
  for (const issue of issues) {
    const parsed = fieldIssueSchema.safeParse(issue);
    if (!parsed.success) continue;
    const field = createStudentInputSchema.keyof().safeParse(parsed.data.path[0]);
    if (field.success) errors[field.data] ??= parsed.data.message;
  }
  return errors;
}

/** Lleva el foco al primer campo con error, ya pintado: así el lector de pantalla lo dice. */
export const focusInvalid = (form: HTMLFormElement) =>
  form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();

// Sin distinguir mayúsculas, tildes ni espacios de más.
const collator = new Intl.Collator('es', { sensitivity: 'base' });
const clean = (text: string) => text.trim().replace(/\s+/g, ' ');

type Name = { firstName: string; lastName: string };

export const sameName = (a: Name, b: Name) =>
  collator.compare(clean(a.firstName), clean(b.firstName)) === 0 &&
  collator.compare(clean(a.lastName), clean(b.lastName)) === 0;
