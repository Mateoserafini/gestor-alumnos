import type { CreateCourseInput, ListCoursesQuery, UpdateCourseInput } from '@gestora/shared/courses';
import { and, asc, count, eq, getTableColumns, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db, Executor } from '../../config/db';
import { courses, grades, students } from '../../db/schema/index';

export type CourseRow = typeof courses.$inferSelect;
export type CourseWithCount = CourseRow & { studentCount: number };
export type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

const ownedBy = (userId: string, courseId: string) =>
  and(eq(courses.id, courseId), eq(courses.userId, userId));

const activeOf = (userId: string) => and(eq(courses.userId, userId), isNull(courses.archivedAt));

/** El lugar siguiente al último curso activo. */
const lastPosition = (userId: string) =>
  sql<number>`(select coalesce(max(${courses.position}) + 1, 0) from ${courses} where ${activeOf(userId)})`;

/** Cursos con la cantidad de alumnos sin archivar, en el orden del panel. */
function selectCourses(db: Executor, where: ReturnType<typeof and>): Promise<CourseWithCount[]> {
  return db
    .select({ ...getTableColumns(courses), studentCount: count(students.id) })
    .from(courses)
    .leftJoin(students, and(eq(students.courseId, courses.id), isNull(students.archivedAt)))
    .where(where)
    .groupBy(courses.id)
    .orderBy(asc(courses.position), asc(courses.createdAt), asc(courses.id));
}

export function findCourses(
  db: Executor,
  userId: string,
  { school, schoolYear, archived = false }: ListCoursesQuery,
): Promise<CourseWithCount[]> {
  return selectCourses(
    db,
    and(
      eq(courses.userId, userId),
      archived ? isNotNull(courses.archivedAt) : isNull(courses.archivedAt),
      school === undefined ? undefined : eq(courses.school, school),
      schoolYear === undefined ? undefined : eq(courses.schoolYear, schoolYear),
    ),
  );
}

export async function findCourse(
  db: Executor,
  userId: string,
  courseId: string,
): Promise<CourseWithCount | undefined> {
  const [row] = await selectCourses(db, ownedBy(userId, courseId));
  return row;
}

/** `SELECT … FOR UPDATE`: la fila queda tomada hasta que termine la transacción. */
export async function findCourseForUpdate(
  tx: Transaction,
  userId: string,
  courseId: string,
): Promise<CourseRow | undefined> {
  const [row] = await tx.select().from(courses).where(ownedBy(userId, courseId)).for('update');
  return row;
}

export async function insertCourse(
  db: Executor,
  userId: string,
  input: CreateCourseInput,
): Promise<string> {
  const [row] = await db
    .insert(courses)
    .values({ ...input, userId, position: lastPosition(userId) })
    .returning({ id: courses.id });
  return row!.id;
}

export async function updateCourse(
  db: Executor,
  courseId: string,
  input: UpdateCourseInput,
): Promise<void> {
  await db
    .update(courses)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(courses.id, courseId));
}

/** Hay notas o ausentes por encima de ese núcleo, de cualquier alumno del curso. */
export async function hasGradesAbove(
  db: Executor,
  courseId: string,
  nucleus: number,
): Promise<boolean> {
  const rows = await db
    .select({ id: grades.id })
    .from(grades)
    .innerJoin(students, eq(grades.studentId, students.id))
    .where(and(eq(students.courseId, courseId), gt(grades.nucleus, nucleus)))
    .limit(1);
  return rows.length > 0;
}

/** Sus alumnos y las notas de cada uno se van en cascada. */
export async function deleteCourse(db: Executor, courseId: string): Promise<void> {
  await db.delete(courses).where(eq(courses.id, courseId));
}

/** No hace nada si ya estaba archivado. */
export async function setArchived(db: Executor, userId: string, courseId: string): Promise<void> {
  const now = new Date();
  await db
    .update(courses)
    .set({ archivedAt: now, updatedAt: now })
    .where(and(ownedBy(userId, courseId), isNull(courses.archivedAt)));
}

/** Vuelve al final del panel. No hace nada si no estaba archivado. */
export async function setRestored(db: Executor, userId: string, courseId: string): Promise<void> {
  await db
    .update(courses)
    .set({ archivedAt: null, position: lastPosition(userId), updatedAt: new Date() })
    .where(and(ownedBy(userId, courseId), isNotNull(courses.archivedAt)));
}

export async function lockActiveCourseIds(tx: Transaction, userId: string): Promise<string[]> {
  const rows = await tx.select({ id: courses.id }).from(courses).where(activeOf(userId)).for('update');
  return rows.map((row) => row.id);
}

export async function setPosition(db: Executor, courseId: string, position: number): Promise<void> {
  await db
    .update(courses)
    .set({ position, updatedAt: new Date() })
    .where(eq(courses.id, courseId));
}
