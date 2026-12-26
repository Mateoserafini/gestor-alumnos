import { z } from 'zod';

/** Intentos de un núcleo, en el orden en que se rinden. */
export const ATTEMPTS = ['exam', 'makeup_1', 'makeup_2'] as const;
export type Attempt = (typeof ATTEMPTS)[number];

export const MIN_SCORE = 1;
export const MAX_SCORE = 10;

/** Un casillero cargado: con nota o ausente. Un casillero vacío no tiene datos. */
export const gradeEntrySchema = z.object({
  score: z.number().int().min(MIN_SCORE).max(MAX_SCORE).nullable(),
  absent: z.boolean(),
});
export type GradeEntry = z.infer<typeof gradeEntrySchema>;

export const finalGradeSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('none') }),
  z.object({ status: z.literal('absent') }),
  z.object({
    status: z.enum(['passed', 'failed']),
    score: z.number().int().min(MIN_SCORE).max(MAX_SCORE),
  }),
]);
export type FinalGrade = z.infer<typeof finalGradeSchema>;

/** Un núcleo de un alumno: sus tres casilleros (`null` es vacío) y la nota final. */
export const nucleusGradesSchema = z.object({
  nucleus: z.number().int().min(1),
  attempts: z.record(z.enum(ATTEMPTS), gradeEntrySchema.nullable()),
  final: finalGradeSchema,
});
export type NucleusGrades = z.infer<typeof nucleusGradesSchema>;

/** `PUT` y `DELETE` de un casillero: el núcleo como quedó. */
export const gradeResponseSchema = z.object({
  data: z.object({ nucleus: nucleusGradesSchema }),
});
export type GradeResponse = z.infer<typeof gradeResponseSchema>;

const GRADE_INVALID = `Cargá una nota entera de ${MIN_SCORE} a ${MAX_SCORE} o marcá "Ausente".`;

/** Cuerpo de `PUT` de un casillero: la nota o "Ausente", una sola de las dos. */
export const gradeInputSchema = z.union(
  [
    // El mensaje va en cada control: si falla uno, Zod informa ese y no el de la unión.
    z.strictObject(
      {
        score: z
          .number()
          .int(GRADE_INVALID)
          .min(MIN_SCORE, GRADE_INVALID)
          .max(MAX_SCORE, GRADE_INVALID),
      },
      GRADE_INVALID,
    ),
    z.strictObject({ absent: z.literal(true) }, GRADE_INVALID),
  ],
  GRADE_INVALID,
);
export type GradeInput = z.infer<typeof gradeInputSchema>;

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
