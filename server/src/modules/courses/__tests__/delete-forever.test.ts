import type { Course } from '@gestora/shared/courses';
import type { Student } from '@gestora/shared/students';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { courses, grades, students, users } from '../../../db/schema/index';
import { TEST_DATABASE_URL } from '../../../test/database-url';
import { createGrade, createTeacher, resetTables } from '../../../test/helpers';
import { call, createCourseAs, createStudentAs, NOT_FOUND } from '../../../test/teaching';

// Todo inventado.
const COURSE_NOT_ARCHIVED = {
  error: {
    code: 'COURSE_NOT_ARCHIVED',
    message: 'Primero archivá el curso. Después lo podés eliminar para siempre.',
    details: [],
  },
};
const STUDENT_NOT_ARCHIVED = {
  error: {
    code: 'STUDENT_NOT_ARCHIVED',
    message: 'Primero archivá al alumno. Después lo podés eliminar para siempre.',
    details: [],
  },
};

let token: string;
let course: Course;
let other: Course;
let gone: Student;
let kept: Student;

/** Dos cursos propios, uno ajeno, y alumnos con notas y observaciones. */
beforeEach(async () => {
  await resetTables();
  token = (await createTeacher()).token;
  other = await createCourseAs(token, { school: 'Colegio Otro' });
  course = await createCourseAs(token);
  gone = await createStudentAs(token, course.id, { lastName: 'Borrable' });
  kept = await createStudentAs(token, course.id, { lastName: 'Quedada' });
  const elsewhere = await createStudentAs(token, other.id);
  const stranger = (await createTeacher()).token;
  const theirs = await createStudentAs(stranger, (await createCourseAs(stranger)).id);
  for (const { id } of [gone, kept, elsewhere, theirs]) {
    await createGrade(id, 1, 8);
    await createGrade(id, 2, 'absent');
  }
  await call('patch', `/students/${gone.id}`, token).send({ observations: 'Texto privado' });
});

const archiveStudent = () => call('post', `/students/${gone.id}/archive`, token);
const archiveCourse = () => call('post', `/courses/${course.id}/archive`, token);
const deleteStudent = (as = token) => call('delete', `/students/${gone.id}`, as);
const deleteCourse = (as = token) => call('delete', `/courses/${course.id}`, as);

const stored = async () => ({
  users: await getDb().select().from(users).orderBy(users.id),
  courses: await getDb().select().from(courses).orderBy(courses.id),
  students: await getDb().select().from(students).orderBy(students.id),
  grades: await getDb().select().from(grades).orderBy(grades.id),
});
type Stored = Awaited<ReturnType<typeof stored>>;

const without = (all: Stored, studentIds: string[], courseId?: string): Stored => ({
  users: all.users,
  courses: all.courses.filter((row) => row.id !== courseId),
  students: all.students.filter((row) => !studentIds.includes(row.id)),
  grades: all.grades.filter((row) => !studentIds.includes(row.studentId)),
});

describe('DELETE /api/v1/students/:studentId', () => {
  it('un alumno sin archivar no se elimina', async () => {
    const before = await stored();
    const res = await deleteStudent();
    expect(res.status).toBe(409);
    expect(res.body).toEqual(STUDENT_NOT_ARCHIVED);
    expect(await stored()).toEqual(before);
  });

  it('archivado, se va con sus notas y observaciones, y nada más cambia', async () => {
    await archiveStudent();
    const before = await stored();
    const res = await deleteStudent();
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await stored()).toEqual(without(before, [gone.id]));
  });

  // Decisión: eliminar no es modificar. Pedir restaurar el curso lo reabriría entero y lo movería.
  it('archivado dentro de un curso archivado, se elimina sin restaurar el curso', async () => {
    await archiveStudent();
    await archiveCourse();
    const before = await stored();
    expect((await deleteStudent()).status).toBe(204);
    expect(await stored()).toEqual(without(before, [gone.id]));
  });

  it('sin archivar dentro de un curso archivado, no se elimina', async () => {
    await archiveCourse();
    const before = await stored();
    const res = await deleteStudent();
    expect(res.status).toBe(409);
    expect(res.body).toEqual(STUDENT_NOT_ARCHIVED);
    expect(await stored()).toEqual(before);
  });
});

describe('DELETE /api/v1/courses/:courseId', () => {
  it('un curso sin archivar no se elimina', async () => {
    await archiveStudent();
    const before = await stored();
    const res = await deleteCourse();
    expect(res.status).toBe(409);
    expect(res.body).toEqual(COURSE_NOT_ARCHIVED);
    expect(await stored()).toEqual(before);
  });

  it('archivado, se va con sus alumnos, notas y observaciones, y nada más cambia', async () => {
    await archiveStudent();
    await archiveCourse();
    const before = await stored();
    const res = await deleteCourse();
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await stored()).toEqual(without(before, [gone.id, kept.id], course.id));
    for (const query of ['', '?archived=true']) {
      const list = await call('get', `/courses${query}`, token);
      expect(list.body.data.courses.map((c: Course) => c.id)).not.toContain(course.id);
    }
  });
});

describe('eliminar: quién, repetir y después', () => {
  it('ajeno da el mismo 404, archivado o no, sin cambiar nada', async () => {
    const stranger = (await createTeacher()).token;
    for (const archive of [false, true]) {
      if (archive) {
        await archiveStudent();
        await archiveCourse();
      }
      const before = await stored();
      for (const res of [await deleteStudent(stranger), await deleteCourse(stranger)]) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual(NOT_FOUND);
      }
      expect(await stored()).toEqual(before);
    }
  });

  it('dos veces: la segunda da 404 y no toca nada', async () => {
    await archiveStudent();
    expect((await deleteStudent()).status).toBe(204);
    await archiveCourse();
    const afterStudent = await stored();
    expect((await deleteStudent()).body).toEqual(NOT_FOUND);
    expect(await stored()).toEqual(afterStudent);
    expect((await deleteCourse()).status).toBe(204);
    const afterCourse = await stored();
    expect((await deleteCourse()).body).toEqual(NOT_FOUND);
    expect(await stored()).toEqual(afterCourse);
  });

  it('lo eliminado ya no se lee, edita, restaura ni califica', async () => {
    await archiveCourse();
    await deleteCourse();
    const own = `/students/${gone.id}`;
    for (const res of [
      await call('get', own, token),
      await call('get', `/courses/${course.id}`, token),
      await call('get', `/courses/${course.id}/students`, token),
      await call('patch', own, token).send({ observations: 'Otra' }),
      await call('post', `${own}/restore`, token),
      await call('put', `${own}/grades/1/exam`, token).send({ score: 2 }),
      await call('post', `/courses/${course.id}/restore`, token),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    }
  });

  it('un cuerpo que es un arreglo responde 400 sin eliminar', async () => {
    await archiveStudent();
    await archiveCourse();
    const before = await stored();
    for (const res of [await deleteStudent().send([1]), await deleteCourse().send([1])]) {
      expect(res.status).toBe(400);
    }
    expect(await stored()).toEqual(before);
  });
});

/**
 * Otra transacción ya tiene el curso tomado y lo cambia; el pedido llega, espera y sigue recién
 * cuando esa confirma. Así el cruce pasa siempre, no a veces.
 */
describe('eliminar cruzado con otra escritura', () => {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
  afterAll(() => pool.end());

  async function crossedWith(change: string[], send: () => PromiseLike<{ status: number; body: unknown }>) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('select 1 from courses where id = $1 for update', [course.id]);
      for (const statement of change) await client.query(statement);
      const answer = send().then((res) => res);
      await vi.waitFor(async () => {
        const { rows } = await pool.query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        expect(rows.length).toBeGreaterThan(0);
      }, { timeout: 4000 });
      await client.query('commit');
      return await answer;
    } finally {
      // Tras el commit no hace nada; si algo falló, suelta el curso.
      await client.query('rollback');
      client.release();
    }
  }

  const removeStudent = () => [`delete from students where id = '${gone.id}'`];
  const removeCourse = () => [`delete from courses where id = '${course.id}'`];

  it.each([
    ['guardar una nota', () => call('put', `/students/${gone.id}/grades/1/exam`, token).send({ score: 2 })],
    ['vaciar una nota', () => call('delete', `/students/${gone.id}/grades/1/exam`, token)],
    ['escribir observaciones', () => call('patch', `/students/${gone.id}`, token).send({ observations: 'x' })],
    ['restaurar', () => call('post', `/students/${gone.id}/restore`, token)],
    ['eliminar', () => deleteStudent()],
  ])('%s mientras se elimina al alumno da 404', async (_case, send) => {
    await archiveStudent();
    const res = await crossedWith(removeStudent(), send);
    expect(res).toMatchObject({ status: 404, body: NOT_FOUND });
    expect((await stored()).grades.filter((row) => row.studentId === gone.id)).toEqual([]);
  });

  it.each([
    ['guardar una nota', () => call('put', `/students/${gone.id}/grades/1/exam`, token).send({ score: 2 })],
    ['restaurar', () => call('post', `/courses/${course.id}/restore`, token)],
    ['eliminar', () => deleteCourse()],
  ])('%s mientras se elimina el curso da 404', async (_case, send) => {
    await archiveCourse();
    const res = await crossedWith(removeCourse(), send);
    expect(res).toMatchObject({ status: 404, body: NOT_FOUND });
  });

  it('eliminar un curso que se está restaurando lo deja restaurado y entero', async () => {
    await archiveCourse();
    const res = await crossedWith(
      [`update courses set archived_at = null where id = '${course.id}'`],
      () => deleteCourse(),
    );
    expect(res).toMatchObject({ status: 409, body: COURSE_NOT_ARCHIVED });
    expect((await stored()).students.filter((row) => row.courseId === course.id)).toHaveLength(2);
  });

  it('eliminar a un alumno que se está restaurando lo deja restaurado y entero', async () => {
    await archiveStudent();
    const res = await crossedWith(
      [`update students set archived_at = null where id = '${gone.id}'`],
      () => deleteStudent(),
    );
    expect(res).toMatchObject({ status: 409, body: STUDENT_NOT_ARCHIVED });
    expect((await stored()).grades.filter((row) => row.studentId === gone.id)).toHaveLength(2);
  });

  it('a la vez por la API: nunca un 500 ni algo a medias', { timeout: 60_000 }, async () => {
    const statuses = async (...requests: PromiseLike<{ status: number }>[]) =>
      (await Promise.all(requests)).map((res) => res.status);
    for (let round = 0; round < 8; round += 1) {
      const student = await createStudentAs(token, course.id);
      await createGrade(student.id, 1, 5);
      const own = `/students/${student.id}`;
      await call('post', `${own}/archive`, token);
      const [deleted, restored, graded] = await statuses(
        call('delete', own, token),
        call('post', `${own}/restore`, token),
        call('put', `${own}/grades/1/makeup_1`, token).send({ score: 7 }),
      );
      const left = (await stored()).students.some((row) => row.id === student.id);
      if (deleted === 204) {
        expect([restored, graded].every((s) => [200, 404, 409].includes(s!))).toBe(true);
        expect(left).toBe(false);
      } else {
        expect([deleted, restored]).toEqual([409, 200]);
        expect(left).toBe(true);
      }

      const extra = await createCourseAs(token);
      await createStudentAs(token, extra.id);
      await call('post', `/courses/${extra.id}/archive`, token);
      const pair = await statuses(
        call('delete', `/courses/${extra.id}`, token),
        call('delete', `/courses/${extra.id}`, token),
      );
      expect(pair.sort()).toEqual([204, 404]);
    }
  });
});

describe('eliminar y logs', () => {
  afterEach(async () => {
    await getDb().execute(sql`drop trigger if exists eliminar_prueba on grades`);
    await getDb().execute(sql`drop function if exists eliminar_prueba()`);
  });

  it('eliminar no registra nada', async () => {
    const logs = (['log', 'error', 'warn', 'info'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    await deleteStudent();
    await archiveStudent();
    await deleteStudent();
    for (const log of logs) {
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    }
  });

  it('si la base falla a mitad de camino no se borra nada, ni queda el texto en el log', async () => {
    await archiveCourse();
    const before = await stored();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute(sql`create function eliminar_prueba() returns trigger language plpgsql
      as $$ begin raise exception 'falla con Borrable y Texto privado'; end $$`);
    await getDb().execute(sql`create trigger eliminar_prueba before delete on grades
      for each row execute function eliminar_prueba()`);

    const res = await deleteCourse();

    expect(res.status).toBe(500);
    expect(await stored()).toEqual(before);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls) + res.text).not.toMatch(/Borrable|privado/);
    log.mockRestore();
  });
});
