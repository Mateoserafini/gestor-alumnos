import type { Shift } from '@gestora/shared/courses';

/** El turno solo, para elegirlo en el formulario. */
export const SHIFT_NAMES: Record<Shift, string> = {
  morning: 'Mañana',
  afternoon: 'Tarde',
  evening: 'Vespertino',
  night: 'Noche',
};

const label = (shift: Shift) => `Turno ${SHIFT_NAMES[shift].toLowerCase()}`;

export const SHIFT_LABELS: Record<Shift, string> = {
  morning: label('morning'),
  afternoon: label('afternoon'),
  evening: label('evening'),
  night: label('night'),
};
