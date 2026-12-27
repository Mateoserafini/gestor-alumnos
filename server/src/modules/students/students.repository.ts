import type { CreateStudentInput, UpdateStudentInput } from '@gestora/shared/students';
import { and, asc, eq, getTableColumns, isNotNull, isNull } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { courses, grades, students } from '../../db/schema/index';
import { gradeColumns } from '../grades/grades.repository';
import type { LoadedGrade } from '../grades/grades.view';

export type StudentRow = typeof students.$inferSelect;
export type StudentWithGrades = StudentRow & { grades: LoadedGrade[] };
export interface OwnedStudent {
  student: StudentRow;
  course: { id: string; nucleusCount: number; passingScore: number };
}

/** El alumno con su curso, solo si el curso es de la profesora. */
export async function findOwnedStudent(
  db: Executor,
  userId: string,
  studentId: string,
): Promise<OwnedStudent | undefined> {
  const [row] = await db
    .select({
      student: getTableColumns(students),
      course: {
        id: courses.id,
        nucleusCount: courses.nucleusCount,
        passingScore: courses.passingScore,
      },
    })
    .from(students)
    .innerJoin(courses, eq(students.courseId, courses.id))
    .where(and(eq(students.id, studentId), eq(courses.userId, userId)));
  return row;
}

/** Los alumnos de un curso con sus casilleros, en una sola consulta y en orden de carga. */
export async function findStudentsWithGrades(
  db: Executor,
  courseId: string,
  archived: boolean,
): Promise<StudentWithGrades[]> {
  const rows = await db
    .select({
      student: getTableColumns(students),
      grade: gradeColumns,
    })
    .from(students)
    .leftJoin(grades, eq(grades.studentId, students.id))
    .where(
      and(
        eq(students.courseId, courseId),
        archived ? isNotNull(students.archivedAt) : isNull(students.archivedAt),
      ),
    )
    .orderBy(asc(students.createdAt), asc(students.id));

  const byId = new Map<string, StudentWithGrades>();
  for (const { student, grade } of rows) {
    const entry = byId.get(student.id) ?? { ...student, grades: [] };
    if (grade) entry.grades.push(grade);
    byId.set(student.id, entry);
  }
  return [...byId.values()];
}

export async function insertStudent(
  db: Executor,
  courseId: string,
  input: CreateStudentInput,
): Promise<StudentRow> {
  const [row] = await db
    .insert(students)
    .values({ ...input, courseId })
    .returning();
  return row!;
}

export async function updateStudent(
  db: Executor,
  studentId: string,
  input: UpdateStudentInput,
): Promise<StudentRow> {
  const [row] = await db
    .update(students)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(students.id, studentId))
    .returning();
  return row!;
}

/** Sus notas se van en cascada. */
export async function deleteStudent(db: Executor, studentId: string): Promise<void> {
  await db.delete(students).where(eq(students.id, studentId));
}

export async function setArchivedAt(
  db: Executor,
  studentId: string,
  archivedAt: Date | null,
): Promise<StudentRow> {
  const [row] = await db
    .update(students)
    .set({ archivedAt, updatedAt: new Date() })
    .where(eq(students.id, studentId))
    .returning();
  return row!;
}
