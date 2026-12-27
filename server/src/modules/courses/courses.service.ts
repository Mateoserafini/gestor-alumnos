import type {
  Course,
  CreateCourseInput,
  ListCoursesQuery,
  UpdateCourseInput,
} from '@gestora/shared/courses';
import { getDb, type Executor } from '../../config/db';
import { AppError, NotFoundError } from '../../core/errors/app-error';
import { lockUser } from '../auth/auth.repository';
import * as repository from './courses.repository';

function toCourse(row: repository.CourseWithCount): Course {
  return {
    id: row.id,
    school: row.school,
    subject: row.subject,
    gradeDivision: row.gradeDivision,
    schoolYear: row.schoolYear,
    shift: row.shift,
    color: row.color,
    icon: row.icon,
    nucleusCount: row.nucleusCount,
    passingScore: row.passingScore,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    studentCount: row.studentCount,
  };
}

/**
 * Toma la fila del curso hasta que termine la transacción y la devuelve; 404 si no es de la
 * profesora. Todo lo que escriba notas tiene que llamarlo primero y validar contra la fila que
 * devuelve (archivado y `nucleusCount`): así no se cruza con una baja de núcleos.
 */
export async function lockCourse(
  tx: repository.Transaction,
  userId: string,
  courseId: string,
): Promise<repository.CourseRow> {
  const course = await repository.findCourseForUpdate(tx, userId, courseId);
  if (!course) throw new NotFoundError();
  return course;
}

/** Lo archivado es de solo lectura hasta restaurarlo. */
export function assertNotArchived(course: repository.CourseRow): void {
  if (course.archivedAt) {
    throw new AppError(
      409,
      'COURSE_ARCHIVED',
      'El curso está archivado. Restauralo para poder modificarlo.',
    );
  }
}

/**
 * Lo que asigna posiciones toma primero la fila de la profesora, así va de a uno. El orden es siempre
 * profesora y después cursos: quien ya tiene un curso tomado no pide la profesora.
 */
function writePanel<T>(userId: string, write: (tx: repository.Transaction) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await lockUser(tx, userId);
    return write(tx);
  });
}

export async function listCourses(userId: string, query: ListCoursesQuery): Promise<Course[]> {
  return (await repository.findCourses(getDb(), userId, query)).map(toCourse);
}

export async function getCourse(
  userId: string,
  courseId: string,
  db: Executor = getDb(),
): Promise<Course> {
  const row = await repository.findCourse(db, userId, courseId);
  if (!row) throw new NotFoundError();
  return toCourse(row);
}

export function createCourse(userId: string, input: CreateCourseInput): Promise<Course> {
  return writePanel(userId, async (tx) =>
    getCourse(userId, await repository.insertCourse(tx, userId, input), tx),
  );
}

export async function updateCourse(
  userId: string,
  courseId: string,
  input: UpdateCourseInput,
): Promise<Course> {
  return getDb().transaction(async (tx) => {
    const course = await lockCourse(tx, userId, courseId);
    assertNotArchived(course);
    const { nucleusCount } = input;
    if (
      nucleusCount !== undefined &&
      nucleusCount < course.nucleusCount &&
      (await repository.hasGradesAbove(tx, courseId, nucleusCount))
    ) {
      throw new AppError(
        409,
        'NUCLEI_IN_USE',
        'No se puede bajar la cantidad de núcleos porque los que se quitan tienen notas o ausentes. ' +
          'Borralos primero (si son de un alumno archivado, restauralo antes) y volvé a intentar.',
      );
    }
    await repository.updateCourse(tx, courseId, input);
    return getCourse(userId, courseId, tx);
  });
}

export async function archiveCourse(userId: string, courseId: string): Promise<Course> {
  await repository.setArchived(getDb(), userId, courseId);
  return getCourse(userId, courseId);
}

/** Borra para siempre un curso archivado. No asigna posiciones: alcanza con tomar el curso. */
export function deleteCourse(userId: string, courseId: string): Promise<void> {
  return getDb().transaction(async (tx) => {
    const course = await lockCourse(tx, userId, courseId);
    if (!course.archivedAt) {
      throw new AppError(
        409,
        'COURSE_NOT_ARCHIVED',
        'Primero archivá el curso. Después lo podés eliminar para siempre.',
      );
    }
    await repository.deleteCourse(tx, courseId);
  });
}

export function restoreCourse(userId: string, courseId: string): Promise<Course> {
  return writePanel(userId, async (tx) => {
    await repository.setRestored(tx, userId, courseId);
    return getCourse(userId, courseId, tx);
  });
}

/** Guarda el orden del panel: tienen que llegar todos los cursos activos, una vez cada uno. */
export async function reorderCourses(userId: string, courseIds: string[]): Promise<Course[]> {
  await writePanel(userId, async (tx) => {
    const active = new Set(await repository.lockActiveCourseIds(tx, userId));
    const complete =
      courseIds.length === active.size &&
      new Set(courseIds).size === active.size &&
      courseIds.every((id) => active.has(id));
    if (!complete) {
      throw new AppError(
        400,
        'INVALID_COURSE_ORDER',
        'El orden no coincide con tus cursos. Actualizá la página y volvé a intentar.',
      );
    }
    for (const [position, id] of courseIds.entries()) {
      await repository.setPosition(tx, id, position);
    }
  });
  return listCourses(userId, {});
}
