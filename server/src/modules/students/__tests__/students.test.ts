import type { Course } from '@gestora/shared/courses';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { grades, students } from '../../../db/schema/index';
import { createGrade, createTeacher, resetTables } from '../../../test/helpers';
import {
  app,
  call,
  COURSE_ARCHIVED,
  createCourseAs,
  createStudentAs,
  getStudentAs,
  listStudentsAs,
  MISSING_ID,
  NOT_FOUND,
  STUDENT_ARCHIVED,
} from '../../../test/teaching';

let token: string;
let course: Course;

beforeEach(async () => {
  await resetTables();
  token = (await createTeacher()).token;
  course = await createCourseAs(token, { nucleusCount: 3 });
});

const create = (body: object, courseId = course.id) =>
  call('post', `/courses/${courseId}/students`, token).send(body);
const patch = (id: string, body: object) => call('patch', `/students/${id}`, token).send(body);
const archive = (id: string) => call('post', `/students/${id}/archive`, token);
const restore = (id: string) => call('post', `/students/${id}/restore`, token);

const stored = async () => ({
  students: await getDb().select().from(students).orderBy(students.id),
  grades: await getDb().select().from(grades).orderBy(grades.id),
});

const emptyNucleus = (nucleus: number) => ({
  nucleus,
  attempts: { exam: null, makeup_1: null, makeup_2: null },
  final: { status: 'none' },
});

describe('POST /api/v1/courses/:courseId/students', () => {
  it('crea el alumno recortando los textos, con sus núcleos vacíos', async () => {
    const res = await create({ firstName: '  Lucía ', lastName: ' Inventada  ' });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: {
        student: {
          id: expect.any(String),
          courseId: course.id,
          firstName: 'Lucía',
          lastName: 'Inventada',
          archivedAt: null,
          nuclei: [emptyNucleus(1), emptyNucleus(2), emptyNucleus(3)],
        },
      },
    });
    expect(await listStudentsAs(token, course.id)).toEqual([res.body.data.student]);
    expect(await getStudentAs(token, res.body.data.student.id)).toEqual({
      ...res.body.data.student,
      observations: '',
    });
  });

  it('admite homónimos', async () => {
    const first = await createStudentAs(token, course.id);
    const second = await createStudentAs(token, course.id);
    expect(second.id).not.toBe(first.id);
    expect(await listStudentsAs(token, course.id)).toEqual([first, second]);
  });

  it.each([
    [{ lastName: 'Inventada' }, 'Ingresá el nombre.'],
    [{ firstName: '  ', lastName: 'Inventada' }, 'Ingresá el nombre.'],
    [{ firstName: 'Lucía', lastName: '' }, 'Ingresá el apellido.'],
    [{ firstName: 'Lucía', lastName: 'a'.repeat(81) }, 'El apellido admite hasta 80 caracteres.'],
  ])('rechaza %o sin crear nada', async (body, message) => {
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message });
    expect(await stored()).toEqual({ students: [], grades: [] });
  });

  it('ignora id, courseId y archivedAt del pedido', async () => {
    const other = await createCourseAs(token);
    const student = await createStudentAs(token, course.id, {
      id: MISSING_ID,
      courseId: other.id,
      archivedAt: '2027-01-01T00:00:00Z',
    });
    expect(student.id).not.toBe(MISSING_ID);
    expect(student).toMatchObject({ courseId: course.id, archivedAt: null });
    expect(await listStudentsAs(token, other.id)).toEqual([]);
  });
});

describe('GET /api/v1/courses/:courseId/students', () => {
  it('ordena por apellido y nombre en castellano, sin distinguir mayúsculas ni tildes', async () => {
    const names = [
      ['Zárate', 'Ana'],
      ['Muñoz', 'Ana'],
      ['alvarez', 'Carla'],
      ['Ñandú', 'Ana'],
      ['Álvarez', 'Ana'],
      ['Munzio', 'Ana'],
      ['Nuzzi', 'Ana'],
      ['Alvarez', 'bruno'],
      ['Álvarez', 'Delia'],
    ];
    for (const [lastName, firstName] of names) {
      await createStudentAs(token, course.id, { lastName, firstName });
    }
    const list = await listStudentsAs(token, course.id);
    expect(list.map((s) => `${s.lastName}, ${s.firstName}`)).toEqual([
      'Álvarez, Ana',
      'Alvarez, bruno',
      'alvarez, Carla',
      'Álvarez, Delia',
      'Munzio, Ana',
      'Muñoz, Ana',
      'Nuzzi, Ana',
      'Ñandú, Ana',
      'Zárate, Ana',
    ]);
  });

  it('trae las notas de cada alumno y la final de cada núcleo, sin caché', async () => {
    const first = await createStudentAs(token, course.id, { lastName: 'Abad' });
    const second = await createStudentAs(token, course.id, { lastName: 'Bustos' });
    await createGrade(first.id, 1, 8);
    await createGrade(second.id, 3, 'absent');

    const res = await call('get', `/courses/${course.id}/students`, token);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: {
        students: [
          {
            ...first,
            nuclei: [
              {
                nucleus: 1,
                attempts: { exam: { score: 8, absent: false }, makeup_1: null, makeup_2: null },
                final: { status: 'passed', score: 8 },
              },
              emptyNucleus(2),
              emptyNucleus(3),
            ],
          },
          {
            ...second,
            nuclei: [
              emptyNucleus(1),
              emptyNucleus(2),
              {
                nucleus: 3,
                attempts: { exam: { score: null, absent: true }, makeup_1: null, makeup_2: null },
                final: { status: 'absent' },
              },
            ],
          },
        ],
      },
    });
  });

  it('no hace una consulta por alumno', async () => {
    const spy = vi.spyOn(getDb().$client, 'query');
    const queries = async () => {
      spy.mockClear();
      await listStudentsAs(token, course.id);
      return spy.mock.calls.length;
    };
    await createStudentAs(token, course.id);
    const withOne = await queries();
    for (let i = 0; i < 4; i += 1) await createStudentAs(token, course.id);
    expect(await queries()).toBe(withOne);
    spy.mockRestore();
  });

  it('separa los archivados y rechaza un filtro inválido', async () => {
    const active = await createStudentAs(token, course.id);
    const old = await createStudentAs(token, course.id);
    const archived = (await archive(old.id)).body.data.student;

    expect(await listStudentsAs(token, course.id)).toEqual([active]);
    expect(await listStudentsAs(token, course.id, '?archived=false')).toEqual([active]);
    expect(await listStudentsAs(token, course.id, '?archived=true')).toEqual([archived]);
    const res = await call('get', `/courses/${course.id}/students?archived=si`, token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET y PATCH /api/v1/students/:studentId', () => {
  it('cambia solo lo que llega, recortado, y conserva las notas', async () => {
    const student = await createStudentAs(token, course.id);
    await createGrade(student.id, 1, 9);
    const before = await getStudentAs(token, student.id);

    const res = await patch(student.id, { lastName: '  Otra ', courseId: MISSING_ID });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ data: { student: { ...before, lastName: 'Otra' } } });
    expect(await getStudentAs(token, student.id)).toEqual(res.body.data.student);
  });

  it.each([{ firstName: ' ' }, { lastName: null }, { firstName: 'a'.repeat(81) }])(
    'rechaza %o sin cambiar nada',
    async (body) => {
      const student = await createStudentAs(token, course.id);
      const before = await stored();
      const res = await patch(student.id, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await stored()).toEqual(before);
    },
  );
});

describe('archivar y restaurar alumnos', () => {
  it('conserva las notas, se puede repetir y cuenta en el curso', async () => {
    const student = await createStudentAs(token, course.id);
    await createGrade(student.id, 2);
    // El alumno como viaja fuera de `GET`: sin las observaciones.
    const { observations, ...before } = await getStudentAs(token, student.id);
    const storedGrades = (await stored()).grades;

    const res = await archive(student.id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ data: { student: { ...before, archivedAt: expect.any(String) } } });
    expect((await archive(student.id)).body).toEqual(res.body);
    expect(await getStudentAs(token, student.id)).toEqual({ ...res.body.data.student, observations });
    expect((await call('get', `/courses/${course.id}`, token)).body.data.course.studentCount).toBe(0);

    const restored = await restore(student.id);
    expect(restored.status).toBe(200);
    expect(restored.body).toEqual({ data: { student: before } });
    expect((await restore(student.id)).body).toEqual(restored.body);
    expect((await stored()).grades).toEqual(storedGrades);
  });

  it('un alumno archivado no se puede editar', async () => {
    const student = await createStudentAs(token, course.id);
    await archive(student.id);
    const before = await stored();

    const res = await patch(student.id, { firstName: 'Otra' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(STUDENT_ARCHIVED);
    expect(await stored()).toEqual(before);
  });
});

describe('curso archivado', () => {
  it('rechaza toda escritura sin cambiar nada, y deja leer', async () => {
    const active = await createStudentAs(token, course.id, { lastName: 'Abad' });
    const old = await createStudentAs(token, course.id, { lastName: 'Bustos' });
    await archive(old.id);
    await call('post', `/courses/${course.id}/archive`, token);
    const before = await stored();

    const writes = [
      create({ firstName: 'Nueva', lastName: 'Alumna' }),
      patch(active.id, { firstName: 'Otra' }),
      archive(active.id),
      archive(old.id),
      restore(old.id),
      restore(active.id),
      patch(old.id, { firstName: 'Otra' }),
    ];
    for (const write of writes) {
      const res = await write;
      expect(res.status).toBe(409);
      expect(res.body).toEqual(COURSE_ARCHIVED);
    }
    expect(await stored()).toEqual(before);
    expect(await getStudentAs(token, active.id)).toEqual({ ...active, observations: '' });
    expect(await listStudentsAs(token, course.id)).toEqual([active]);
    expect((await listStudentsAs(token, course.id, '?archived=true')).map((s) => s.id)).toEqual([
      old.id,
    ]);
  });
});

describe('aislamiento y sesión', () => {
  const studentRoutes = [
    ['get', '', undefined],
    ['patch', '', { firstName: 'Ajena' }],
    ['post', '/archive', undefined],
    ['post', '/restore', undefined],
  ] as const;

  async function otherTeacherData() {
    const other = await createTeacher();
    const theirCourse = await createCourseAs(other.token);
    const active = await createStudentAs(other.token, theirCourse.id);
    const old = await createStudentAs(other.token, theirCourse.id);
    await call('post', `/students/${old.id}/archive`, other.token);
    return { course: theirCourse, active, old };
  }

  it.each(studentRoutes)(
    '%s /students/:studentId%s responde el mismo 404 con ajeno, inexistente o mal formado',
    async (method, suffix, body) => {
      const theirs = await otherTeacherData();
      const before = await stored();

      for (const id of [theirs.active.id, theirs.old.id, MISSING_ID, 'no-es-un-id']) {
        const res = await call(method, `/students/${id}${suffix}`, token).send(body);
        expect(res.status, id).toBe(404);
        expect(res.body).toEqual(NOT_FOUND);
        expect(res.headers['cache-control']).toBe('no-store');
      }
      expect(await stored()).toEqual(before);
    },
  );

  it.each(['get', 'post'] as const)(
    '%s /courses/:courseId/students responde el mismo 404 con curso ajeno, inexistente o mal formado',
    async (method) => {
      const theirs = await otherTeacherData();
      const before = await stored();

      for (const id of [theirs.course.id, MISSING_ID, 'no-es-un-id']) {
        const res = await call(method, `/courses/${id}/students`, token).send({
          firstName: 'Ajena',
          lastName: 'Ajena',
        });
        expect(res.status, id).toBe(404);
        expect(res.body).toEqual(NOT_FOUND);
      }
      expect(await stored()).toEqual(before);
    },
  );

  it.each([
    ['get', `/courses/${MISSING_ID}/students`],
    ['post', `/courses/${MISSING_ID}/students`],
    ['get', `/students/${MISSING_ID}`],
    ['patch', `/students/${MISSING_ID}`],
    ['post', `/students/${MISSING_ID}/archive`],
    ['post', `/students/${MISSING_ID}/restore`],
  ] as const)('%s /api/v1%s sin token responde 401', async (method, path) => {
    const res = await request(app)[method](`/api/v1${path}`).send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
