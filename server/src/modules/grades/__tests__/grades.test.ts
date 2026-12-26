import type { Course } from '@gestora/shared/courses';
import type { Attempt } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../../config/db';
import { courses, grades } from '../../../db/schema/index';
import { createTeacher, resetTables } from '../../../test/helpers';
import {
  app,
  call,
  COURSE_ARCHIVED,
  createCourseAs,
  createStudentAs,
  getStudentAs,
  MISSING_ID,
  NOT_FOUND,
  STUDENT_ARCHIVED,
} from '../../../test/teaching';
import { lockCourse } from '../../courses/courses.service';

let token: string;
let userId: string;
let course: Course;
let student: Student;

beforeEach(async () => {
  await resetTables();
  const teacher = await createTeacher();
  token = teacher.token;
  userId = teacher.user.id;
  course = await createCourseAs(token);
  student = await createStudentAs(token, course.id);
});

const path = (nucleus: number | string, attempt: string, id = student.id) =>
  `/students/${id}/grades/${nucleus}/${attempt}`;
const put = (nucleus: number | string, attempt: string, body: object | string, id?: string) =>
  call('put', path(nucleus, attempt, id), token).send(body);
const remove = (nucleus: number | string, attempt: string, id?: string) =>
  call('delete', path(nucleus, attempt, id), token);

const stored = () => getDb().select().from(grades).orderBy(grades.id);

const finalOf = async (nucleus: number) =>
  (await getStudentAs(token, student.id)).nuclei[nucleus - 1]!.final;

/** Carga los intentos en orden; `null` deja el casillero vacío. */
async function load(values: (number | 'absent' | null)[], nucleus = 1) {
  const attempts: Attempt[] = ['exam', 'makeup_1', 'makeup_2'];
  for (const [index, value] of values.entries()) {
    if (value === null) continue;
    const body = value === 'absent' ? { absent: true } : { score: value };
    expect((await put(nucleus, attempts[index]!, body)).status).toBe(200);
  }
}

describe('PUT y DELETE /api/v1/students/:studentId/grades/:nucleus/:attempt', () => {
  it('guarda la nota y devuelve el núcleo con su final, sin caché', async () => {
    const res = await put(2, 'exam', { score: 4 });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: {
        nucleus: {
          nucleus: 2,
          attempts: { exam: { score: 4, absent: false }, makeup_1: null, makeup_2: null },
          final: { status: 'failed', score: 4 },
        },
      },
    });
    expect((await getStudentAs(token, student.id)).nuclei[1]).toEqual(res.body.data.nucleus);
    expect(await finalOf(1)).toEqual({ status: 'none' });
  });

  it('repetir o cambiar un casillero no agrega filas', async () => {
    const first = await put(1, 'exam', { score: 6 });
    expect((await put(1, 'exam', { score: 6 })).body).toEqual(first.body);
    expect(await finalOf(1)).toEqual({ status: 'failed', score: 6 });
    await put(1, 'exam', { score: 7 });
    expect(await finalOf(1)).toEqual({ status: 'passed', score: 7 });
    expect(await stored()).toHaveLength(1);
  });

  it('pasa de ausente a nota y de vuelta', async () => {
    expect((await put(1, 'exam', { absent: true })).body.data.nucleus).toMatchObject({
      attempts: { exam: { score: null, absent: true } },
      final: { status: 'absent' },
    });
    expect((await put(1, 'exam', { score: 9 })).body.data.nucleus).toMatchObject({
      attempts: { exam: { score: 9, absent: false } },
      final: { status: 'passed', score: 9 },
    });
    expect((await put(1, 'exam', { absent: true })).body.data.nucleus).toMatchObject({
      attempts: { exam: { score: null, absent: true } },
      final: { status: 'absent' },
    });
    expect(await stored()).toHaveLength(1);
  });

  it('vaciar borra solo ese casillero, devuelve el núcleo y se puede repetir', async () => {
    await load([4, 8]);
    const res = await remove(1, 'makeup_1');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: {
        nucleus: {
          nucleus: 1,
          attempts: { exam: { score: 4, absent: false }, makeup_1: null, makeup_2: null },
          final: { status: 'failed', score: 4 },
        },
      },
    });
    expect((await remove(1, 'makeup_1')).body).toEqual(res.body);
    await remove(1, 'exam');
    expect(await finalOf(1)).toEqual({ status: 'none' });
    expect(await stored()).toEqual([]);
  });

  it.each([
    ['aprueba de una', [8], { status: 'passed', score: 8 }],
    ['aprueba y sube la nota', [7, 9], { status: 'passed', score: 9 }],
    ['aprueba en el recuperatorio', [4, 7], { status: 'passed', score: 7 }],
    ['no aprueba tras las tres', [3, 5, 6], { status: 'failed', score: 6 }],
    ['ausente y después aprueba', ['absent', 8], { status: 'passed', score: 8 }],
    ['un recuperatorio más bajo no baja la final', [9, 2], { status: 'passed', score: 9 }],
    ['todo ausente', ['absent', 'absent', 'absent'], { status: 'absent' }],
    ['solo un recuperatorio, sin evaluación', [null, null, 7], { status: 'passed', score: 7 }],
    ['nada cargado', [], { status: 'none' }],
  ] as const)('%s', async (_, values, final) => {
    await load([...values]);
    expect(await finalOf(1)).toEqual(final);
  });

  it('usa la nota de aprobación del curso, también si cambia después', async () => {
    course = await createCourseAs(token, { passingScore: 6 });
    student = await createStudentAs(token, course.id);
    expect((await put(1, 'exam', { score: 6 })).body.data.nucleus.final).toEqual({
      status: 'passed',
      score: 6,
    });
    await call('patch', `/courses/${course.id}`, token).send({ passingScore: 7 });
    expect(await finalOf(1)).toEqual({ status: 'failed', score: 6 });
  });

  it.each([
    {},
    { score: 8, absent: true },
    { score: 8, absent: false },
    { absent: false },
    { score: 0 },
    { score: 11 },
    { score: 7.5 },
    { score: '7' },
    { score: null },
  ])('rechaza %o sin cambiar nada', async (body) => {
    await load([5]);
    const before = await stored();
    const res = await put(1, 'exam', body);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Cargá una nota entera de 1 a 10 o marcá "Ausente".',
    });
    expect(await stored()).toEqual(before);
  });

  it('rechaza un cuerpo null sin cambiar nada', async () => {
    await load([5]);
    const before = await stored();
    const res = await put(1, 'exam', 'null').set('Content-Type', 'application/json');
    expect(res.status).toBe(400);
    expect(await stored()).toEqual(before);
  });

  it.each(['0', '9', '21', '-1', '1.5', '01', 'abc', '99999999999'])(
    'rechaza el núcleo %s sin cambiar nada',
    async (nucleus) => {
      await load([5]);
      const before = await stored();
      for (const res of [await put(nucleus, 'exam', { score: 8 }), await remove(nucleus, 'exam')]) {
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          error: {
            code: 'INVALID_NUCLEUS',
            message: 'Ese núcleo no existe en el curso.',
            details: [],
          },
        });
      }
      expect(await stored()).toEqual(before);
    },
  );

  it.each(['final', 'Exam', 'makeup_3'])('rechaza el intento %s sin cambiar nada', async (attempt) => {
    await load([5]);
    const before = await stored();
    for (const res of [await put(1, attempt, { score: 8 }), await remove(1, attempt)]) {
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        error: { code: 'INVALID_ATTEMPT', message: 'Ese intento no existe.', details: [] },
      });
    }
    expect(await stored()).toEqual(before);
  });

  it('admite el último núcleo del curso', async () => {
    expect((await put(8, 'makeup_2', { score: 10 })).status).toBe(200);
  });

  it.each([
    ['alumno', () => `/students/${student.id}/archive`, STUDENT_ARCHIVED],
    ['curso', () => `/courses/${course.id}/archive`, COURSE_ARCHIVED],
  ])('con el %s archivado no escribe y deja leer', async (_, archivePath, error) => {
    await load([5]);
    await call('post', archivePath(), token);
    const before = await stored();
    const writes = [
      put(1, 'exam', { score: 10 }),
      put(2, 'exam', { absent: true }),
      remove(1, 'exam'),
      remove(2, 'exam'),
    ];
    for (const write of writes) {
      const res = await write;
      expect(res.status).toBe(409);
      expect(res.body).toEqual(error);
    }
    expect(await stored()).toEqual(before);
    expect(await finalOf(1)).toEqual({ status: 'failed', score: 5 });
  });

  it('cargas simultáneas del mismo casillero dejan una sola fila', async () => {
    const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const results = await Promise.all(scores.map((score) => put(1, 'exam', { score })));
    expect(results.map((res) => res.status)).toEqual(scores.map(() => 200));
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(scores).toContain(rows[0]!.score);
  });

  it('una nota espera a la baja de núcleos en curso y se valida contra el resultado', async () => {
    let pending!: Promise<request.Response>;
    await getDb().transaction(async (tx) => {
      await lockCourse(tx, userId, course.id);
      pending = put(8, 'exam', { score: 8 }).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.update(courses).set({ nucleusCount: 5 }).where(eq(courses.id, course.id));
    });
    const res = await pending;
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_NUCLEUS');
    expect(await stored()).toEqual([]);
  });

  it('nunca quedan una nota y una baja de núcleos cruzadas', async () => {
    for (let i = 0; i < 10; i += 1) {
      await call('patch', `/courses/${course.id}`, token).send({ nucleusCount: 8 });
      const [grade, reduction] = await Promise.all([
        put(8, 'exam', { score: 8 }),
        call('patch', `/courses/${course.id}`, token).send({ nucleusCount: 5 }),
      ]);
      expect([
        [200, 409],
        [400, 200],
      ]).toContainEqual([grade.status, reduction.status]);
      const rows = await stored();
      expect(rows).toHaveLength(grade.status === 200 ? 1 : 0);
      await remove(8, 'exam');
    }
  });
});

describe('aislamiento y sesión', () => {
  it.each(['put', 'delete'] as const)(
    '%s responde el mismo 404 con alumno ajeno, inexistente o id mal formado',
    async (method) => {
      const other = await createTeacher();
      const theirCourse = await createCourseAs(other.token);
      const theirs = await createStudentAs(other.token, theirCourse.id);
      await call('put', path(1, 'exam', theirs.id), other.token).send({ score: 3 });
      const before = await stored();

      for (const id of [theirs.id, MISSING_ID, 'no-es-un-id']) {
        for (const nucleus of [1, 20]) {
          const res = await call(method, path(nucleus, 'exam', id), token).send({ score: 10 });
          expect(res.status, id).toBe(404);
          expect(res.body).toEqual(NOT_FOUND);
          expect(res.headers['cache-control']).toBe('no-store');
        }
      }
      expect(await stored()).toEqual(before);
    },
  );

  it.each(['put', 'delete'] as const)('%s sin token responde 401', async (method) => {
    const res = await request(app)[method](`/api/v1${path(1, 'exam')}`).send({ score: 8 });
    expect(res.status).toBe(401);
    expect(await stored()).toEqual([]);
  });
});
