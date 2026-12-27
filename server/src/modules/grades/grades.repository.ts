import type { Attempt, GradeInput } from '@gestora/shared/grades';
import { and, eq } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { grades } from '../../db/schema/index';
import type { LoadedGrade } from './grades.view';

export interface Cell {
  studentId: string;
  nucleus: number;
  attempt: Attempt;
}

/** Las columnas de un casillero cargado (`LoadedGrade`). */
export const gradeColumns = {
  nucleus: grades.nucleus,
  attempt: grades.attempt,
  score: grades.score,
  absent: grades.absent,
};

export function findGrades(db: Executor, studentId: string): Promise<LoadedGrade[]> {
  return db.select(gradeColumns).from(grades).where(eq(grades.studentId, studentId));
}

/** Cómo se guarda lo cargado: la nota o el ausente. */
export const gradeValue = (input: GradeInput) =>
  'score' in input ? { score: input.score, absent: false } : { score: null, absent: true };

/** Guarda el casillero, exista o no. */
export async function upsertGrade(db: Executor, cell: Cell, input: GradeInput): Promise<void> {
  const value = gradeValue(input);
  await db
    .insert(grades)
    .values({ ...cell, ...value })
    .onConflictDoUpdate({
      target: [grades.studentId, grades.nucleus, grades.attempt],
      set: { ...value, updatedAt: new Date() },
    });
}

/** Vaciar un casillero es borrar su fila. */
export async function deleteGrade(
  db: Executor,
  { studentId, nucleus, attempt }: Cell,
): Promise<void> {
  await db
    .delete(grades)
    .where(
      and(
        eq(grades.studentId, studentId),
        eq(grades.nucleus, nucleus),
        eq(grades.attempt, attempt),
      ),
    );
}
