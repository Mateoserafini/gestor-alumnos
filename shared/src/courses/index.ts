export const DEFAULT_NUCLEUS_COUNT = 8;
export const MIN_NUCLEUS_COUNT = 1;
export const MAX_NUCLEUS_COUNT = 20;
export const DEFAULT_PASSING_SCORE = 7;

/** Turnos: mañana, tarde, vespertino y noche. */
export const SHIFTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type Shift = (typeof SHIFTS)[number];

export const SCHOOL_MAX_LENGTH = 120;
export const SUBJECT_MAX_LENGTH = 80;
export const GRADE_DIVISION_MAX_LENGTH = 60;
export const ICON_MAX_LENGTH = 40;
