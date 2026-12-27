import { fieldIssueSchema } from '@gestora/shared/api';
import { createStudentInputSchema } from '@gestora/shared/students';
import { sameText } from '../../core/text/sameText';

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

type Name = { firstName: string; lastName: string };

export const sameName = (a: Name, b: Name) =>
  sameText(a.firstName, b.firstName) && sameText(a.lastName, b.lastName);
