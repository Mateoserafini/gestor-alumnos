import { ATTEMPTS, finalGrade, type Attempt, type NucleusGrades } from '@gestora/shared/grades';

export interface LoadedGrade {
  nucleus: number;
  attempt: Attempt;
  score: number | null;
  absent: boolean;
}

/** Arma un núcleo con los casilleros cargados de un alumno (puede recibir los de otros núcleos). */
export function toNucleus(
  nucleus: number,
  grades: readonly LoadedGrade[],
  passingScore: number,
): NucleusGrades {
  const loaded = grades.filter((grade) => grade.nucleus === nucleus);
  const entryOf = (attempt: Attempt) => {
    const grade = loaded.find((row) => row.attempt === attempt);
    return grade ? { score: grade.score, absent: grade.absent } : null;
  };
  return {
    nucleus,
    attempts: Object.fromEntries(
      ATTEMPTS.map((attempt) => [attempt, entryOf(attempt)]),
    ) as NucleusGrades['attempts'],
    final: finalGrade(loaded, passingScore),
  };
}
