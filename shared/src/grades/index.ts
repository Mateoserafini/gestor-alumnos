/** Intentos de un núcleo, en el orden en que se rinden. */
export const ATTEMPTS = ['exam', 'makeup_1', 'makeup_2'] as const;
export type Attempt = (typeof ATTEMPTS)[number];

export const MIN_SCORE = 1;
export const MAX_SCORE = 10;

/** Un casillero cargado: con nota o ausente. Un casillero vacío no se informa. */
export interface GradeEntry {
  score: number | null;
  absent: boolean;
}

export type FinalGrade =
  | { status: 'none' }
  | { status: 'absent' }
  | { status: 'passed' | 'failed'; score: number };

/**
 * Nota final de un núcleo (spec §3.3): la mayor nota cargada. Vacíos y ausentes se ignoran;
 * si todo lo cargado es ausente, el núcleo queda "ausente". Se calcula al leer, nunca se guarda.
 */
export function finalGrade(entries: readonly GradeEntry[], passingScore: number): FinalGrade {
  const scores = entries.flatMap((entry) =>
    entry.absent || entry.score === null ? [] : [entry.score],
  );
  if (scores.length === 0) {
    return { status: entries.some((entry) => entry.absent) ? 'absent' : 'none' };
  }
  const score = Math.max(...scores);
  return { status: score >= passingScore ? 'passed' : 'failed', score };
}
