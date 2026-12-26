import type { GradeInput, NucleusGrades } from '@gestora/shared/grades';
import { AppError } from '../../core/errors/app-error';
import type { Transaction } from '../courses/courses.repository';
import { assertStudentActive, writeStudent } from '../students/students.service';
import * as repository from './grades.repository';
import { toNucleus } from './grades.view';

/** Escribe un casillero y devuelve su núcleo como quedó. */
function writeCell(
  userId: string,
  cell: repository.Cell,
  write: (tx: Transaction) => Promise<void>,
): Promise<NucleusGrades> {
  return writeStudent(userId, cell.studentId, async (tx, { student, course }) => {
    assertStudentActive(student);
    if (cell.nucleus > course.nucleusCount) throw invalidNucleus();
    await write(tx);
    const grades = await repository.findGrades(tx, cell.studentId);
    return toNucleus(cell.nucleus, grades, course.passingScore);
  });
}

export const invalidNucleus = () =>
  new AppError(400, 'INVALID_NUCLEUS', 'Ese núcleo no existe en el curso.');

export const saveGrade = (userId: string, cell: repository.Cell, input: GradeInput) =>
  writeCell(userId, cell, (tx) => repository.upsertGrade(tx, cell, input));

export const clearGrade = (userId: string, cell: repository.Cell) =>
  writeCell(userId, cell, (tx) => repository.deleteGrade(tx, cell));
