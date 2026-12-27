import type {
  CreateStudentInput,
  ListStudentsQuery,
  Student,
  StudentDetail,
  UpdateStudentInput,
} from '@gestora/shared/students';
import { getDb } from '../../config/db';
import { AppError, NotFoundError } from '../../core/errors/app-error';
import type { CourseRow, Transaction } from '../courses/courses.repository';
import { assertNotArchived, getCourse, lockCourse } from '../courses/courses.service';
import * as gradesRepository from '../grades/grades.repository';
import { toNucleus, type LoadedGrade } from '../grades/grades.view';
import * as repository from './students.repository';

/** Apellido y nombre en castellano, sin distinguir mayúsculas ni tildes; la ñ va después de la n. */
const collator = new Intl.Collator('es', { sensitivity: 'base' });

function toStudent(
  row: repository.StudentRow,
  grades: readonly LoadedGrade[],
  course: { nucleusCount: number; passingScore: number },
): Student {
  return {
    id: row.id,
    courseId: row.courseId,
    firstName: row.firstName,
    lastName: row.lastName,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    nuclei: Array.from({ length: course.nucleusCount }, (_, index) =>
      toNucleus(index + 1, grades, course.passingScore),
    ),
  };
}

/** El alumno abierto, con sus observaciones. */
const toStudentDetail = (...args: Parameters<typeof toStudent>): StudentDetail => ({
  ...toStudent(...args),
  observations: args[0].observations,
});

/**
 * Toma la fila del curso del alumno y lo entrega leído ya con el curso tomado. 404 si no es de la
 * profesora o si se eliminó mientras se esperaba.
 */
function withStudent<T>(
  userId: string,
  studentId: string,
  run: (tx: Transaction, owned: repository.OwnedStudent, course: CourseRow) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    // Un alumno no cambia de curso: esta primera lectura solo dice qué curso tomar.
    const found = await repository.findOwnedStudent(tx, userId, studentId);
    if (!found) throw new NotFoundError();
    const course = await lockCourse(tx, userId, found.course.id);
    // Con el curso tomado, se vuelve a leer: pudo cambiar mientras se esperaba.
    const owned = await repository.findOwnedStudent(tx, userId, studentId);
    if (!owned) throw new NotFoundError();
    return run(tx, owned, course);
  });
}

/**
 * Toda escritura sobre un alumno o sus notas pasa por acá: como `withStudent`, y además exige que
 * el curso no esté archivado.
 */
export function writeStudent<T>(
  userId: string,
  studentId: string,
  write: (tx: Transaction, owned: repository.OwnedStudent) => Promise<T>,
): Promise<T> {
  return withStudent(userId, studentId, (tx, owned, course) => {
    assertNotArchived(course);
    return write(tx, owned);
  });
}

/**
 * Borra para siempre a un alumno archivado, con sus notas (en cascada). No pide el curso activo:
 * eliminar no lo modifica, y restaurarlo solo para esto lo reabriría entero.
 */
export function deleteStudent(userId: string, studentId: string): Promise<void> {
  return withStudent(userId, studentId, async (tx, { student }) => {
    if (!student.archivedAt) {
      throw new AppError(
        409,
        'STUDENT_NOT_ARCHIVED',
        'Primero archivá al alumno. Después lo podés eliminar para siempre.',
      );
    }
    await repository.deleteStudent(tx, studentId);
  });
}

/** Lo archivado es de solo lectura hasta restaurarlo. */
export function assertStudentActive(student: repository.StudentRow): void {
  if (student.archivedAt) {
    throw new AppError(
      409,
      'STUDENT_ARCHIVED',
      'El alumno está archivado. Restauralo para poder modificarlo.',
    );
  }
}

export async function listStudents(
  userId: string,
  courseId: string,
  { archived = false }: ListStudentsQuery,
): Promise<Student[]> {
  const course = await getCourse(userId, courseId);
  const rows = await repository.findStudentsWithGrades(getDb(), courseId, archived);
  // El orden es estable: entre homónimos queda primero el que se cargó antes.
  return rows
    .sort(
      (a, b) =>
        collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName),
    )
    .map((row) => toStudent(row, row.grades, course));
}

export async function getStudent(userId: string, studentId: string): Promise<StudentDetail> {
  const found = await repository.findOwnedStudent(getDb(), userId, studentId);
  if (!found) throw new NotFoundError();
  const grades = await gradesRepository.findGrades(getDb(), studentId);
  return toStudentDetail(found.student, grades, found.course);
}

export function createStudent(
  userId: string,
  courseId: string,
  input: CreateStudentInput,
): Promise<Student> {
  return getDb().transaction(async (tx) => {
    const course = await lockCourse(tx, userId, courseId);
    assertNotArchived(course);
    return toStudent(await repository.insertStudent(tx, courseId, input), [], course);
  });
}

export function updateStudent(
  userId: string,
  studentId: string,
  input: UpdateStudentInput,
): Promise<StudentDetail> {
  return writeStudent(userId, studentId, async (tx, { student, course }) => {
    assertStudentActive(student);
    const updated = await repository.updateStudent(tx, studentId, input);
    return toStudentDetail(updated, await gradesRepository.findGrades(tx, studentId), course);
  });
}

/** Archiva o restaura; repetirlo no cambia nada. */
function setArchived(userId: string, studentId: string, archived: boolean): Promise<Student> {
  return writeStudent(userId, studentId, async (tx, { student, course }) => {
    const row =
      (student.archivedAt !== null) === archived
        ? student
        : await repository.setArchivedAt(tx, studentId, archived ? new Date() : null);
    return toStudent(row, await gradesRepository.findGrades(tx, studentId), course);
  });
}

export const archiveStudent = (userId: string, studentId: string) =>
  setArchived(userId, studentId, true);

export const restoreStudent = (userId: string, studentId: string) =>
  setArchived(userId, studentId, false);
