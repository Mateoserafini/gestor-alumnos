import type { Course } from '@gestora/shared/courses';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../../config/db';
import { NotFoundError } from '../../../core/errors/app-error';
import { grades, students } from '../../../db/schema/index';
import { createGrade, createStudent, createTeacher, resetTables } from '../../../test/helpers';
import { testApp } from '../../auth/__tests__/http';
import { lockCourse } from '../courses.service';

const app = testApp();

const NOT_FOUND = {
  error: { code: 'NOT_FOUND', message: 'Recurso no encontrado.', details: [] },
};
const MISSING_ID = '3f0c2a4e-9b1d-4c7a-8e25-6a1b2c3d4e5f';

const input = {
  school: 'Colegio Inventado',
  gradeDivision: '3° B',
  schoolYear: 2027,
  color: '#336699',
  icon: 'book-open',
};

let token: string;
let userId: string;

beforeEach(async () => {
  await resetTables();
  const teacher = await createTeacher();
  token = teacher.token;
  userId = teacher.user.id;
});

type Method = 'get' | 'post' | 'patch' | 'put';

function call(method: Method, path: string, as: string = token) {
  return request(app)[method](`/api/v1/courses${path}`).set('Authorization', `Bearer ${as}`);
}

async function createCourse(body: object = {}, as: string = token): Promise<Course> {
  const res = await call('post', '', as).send({ ...input, ...body });
  expect(res.status).toBe(201);
  return res.body.data.course;
}

async function listCourses(query = '', as: string = token): Promise<Course[]> {
  const res = await call('get', query, as);
  expect(res.status).toBe(200);
  return res.body.data.courses;
}

const getCourse = async (id: string, as: string = token): Promise<Course> =>
  (await call('get', `/${id}`, as)).body.data.course;

const idsOf = async (query = '', as: string = token) =>
  (await listCourses(query, as)).map((course) => course.id);

const archive = (id: string, as: string = token) => call('post', `/${id}/archive`, as);
const restore = (id: string, as: string = token) => call('post', `/${id}/restore`, as);
const patch = (id: string, body: object, as: string = token) =>
  call('patch', `/${id}`, as).send(body);
const order = (courseIds: unknown, as: string = token) =>
  call('put', '/order', as).send({ courseIds });

describe('POST /api/v1/courses', () => {
  it('crea el curso con los valores por defecto, recortando los textos', async () => {
    const res = await call('post', '').send({ ...input, school: '  Colegio Inventado ' });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      data: {
        course: {
          ...input,
          id: expect.any(String),
          subject: null,
          shift: null,
          nucleusCount: 8,
          passingScore: 7,
          archivedAt: null,
          studentCount: 0,
        },
      },
    });
    expect(await listCourses()).toEqual([res.body.data.course]);
  });

  it('guarda los campos opcionales y los valores elegidos', async () => {
    const extra = { subject: 'Historia', shift: 'night', nucleusCount: 20, passingScore: 1 };
    const course = await createCourse(extra);
    expect(course).toMatchObject(extra);
    expect(await getCourse(course.id)).toEqual(course);
  });

  it('deja el curso nuevo al final', async () => {
    const first = await createCourse();
    const second = await createCourse();
    await order([second.id, first.id]);
    const third = await createCourse();
    expect(await idsOf()).toEqual([second.id, first.id, third.id]);
  });

  it.each([
    [{ school: ' ' }, 'Ingresá el colegio.'],
    [{ gradeDivision: undefined }, 'Ingresá el año y división.'],
    [{ schoolYear: 1999 }, 'El ciclo lectivo tiene que ser un año entre 2000 y 2100.'],
    [{ color: undefined }, 'Elegí un color válido.'],
    [{ icon: 'No Vale' }, 'Elegí un ícono.'],
    [{ shift: 'siesta' }, 'Elegí un turno válido.'],
    [{ nucleusCount: 21 }, 'Los núcleos tienen que ser un número entero entre 1 y 20.'],
    [{ passingScore: 0 }, 'La nota de aprobación tiene que ser un número entero entre 1 y 10.'],
  ])('rechaza %o sin crear nada', async (change, message) => {
    const res = await call('post', '').send({ ...input, ...change });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message });
    expect(await listCourses()).toEqual([]);
  });

  it('ignora userId, id, position y archivedAt del pedido', async () => {
    const other = await createTeacher();
    const first = await createCourse();
    const course = await createCourse({
      userId: other.user.id,
      id: MISSING_ID,
      position: -5,
      archivedAt: '2027-01-01T00:00:00Z',
    });
    expect(course.id).not.toBe(MISSING_ID);
    expect(course.archivedAt).toBeNull();
    expect(await idsOf()).toEqual([first.id, course.id]);
    expect(await listCourses('', other.token)).toEqual([]);
  });
});

describe('GET /api/v1/courses', () => {
  it('filtra por colegio, ciclo lectivo y archivados', async () => {
    const a = await createCourse({ school: 'Norte', schoolYear: 2026 });
    const b = await createCourse({ school: 'Norte', schoolYear: 2027 });
    const c = await createCourse({ school: 'Sur', schoolYear: 2027 });
    const d = await createCourse({ school: 'Norte', schoolYear: 2027 });
    await archive(d.id);

    expect(await idsOf()).toEqual([a.id, b.id, c.id]);
    expect(await idsOf('?school=Norte')).toEqual([a.id, b.id]);
    expect(await idsOf('?schoolYear=2027')).toEqual([b.id, c.id]);
    expect(await idsOf('?school=Norte&schoolYear=2027')).toEqual([b.id]);
    expect(await idsOf('?archived=false')).toEqual([a.id, b.id, c.id]);
    expect(await idsOf('?archived=true')).toEqual([d.id]);
    expect(await idsOf('?archived=true&school=Sur')).toEqual([]);
  });

  it('cuenta solo los alumnos activos de cada curso', async () => {
    const full = await createCourse();
    const empty = await createCourse();
    await createStudent(full.id);
    await createStudent(full.id);
    await createStudent(full.id, { archived: true });

    expect((await listCourses()).map((course) => course.studentCount)).toEqual([2, 0]);
    expect((await getCourse(full.id)).studentCount).toBe(2);
    expect((await getCourse(empty.id)).studentCount).toBe(0);
  });

  it('solo lista los cursos propios, sin caché', async () => {
    const other = await createTeacher();
    const mine = await createCourse();
    const theirs = await createCourse({}, other.token);

    const res = await call('get', '');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ data: { courses: [mine] } });
    expect(await idsOf('?school=Colegio%20Inventado', other.token)).toEqual([theirs.id]);
    await archive(theirs.id, other.token);
    expect(await listCourses('?archived=true')).toEqual([]);
  });

  it.each(['?schoolYear=abc', '?archived=si', '?school=a&school=b'])(
    'rechaza el filtro %s',
    async (query) => {
      const res = await call('get', query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    },
  );
});

describe('GET y PATCH /api/v1/courses/:courseId', () => {
  it('devuelve el curso sin caché', async () => {
    const course = await createCourse();
    const res = await call('get', `/${course.id}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ data: { course } });
  });

  it('cambia solo lo que llega, y borra materia y turno con null o en blanco', async () => {
    const course = await createCourse({ subject: 'Historia', shift: 'morning' });
    const changes = {
      school: 'Otro Colegio',
      gradeDivision: '4° A',
      schoolYear: 2028,
      color: '#AA0000',
      icon: 'globe',
      nucleusCount: 5,
      passingScore: 6,
    };
    const res = await patch(course.id, changes);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ data: { course: { ...course, ...changes } } });
    expect(await getCourse(course.id)).toEqual(res.body.data.course);

    const cleared = await patch(course.id, { subject: ' ', shift: null });
    expect(cleared.body.data.course).toEqual({
      ...res.body.data.course,
      subject: null,
      shift: null,
    });
  });

  it('ignora userId, id, position y archivedAt del pedido', async () => {
    const other = await createTeacher();
    const first = await createCourse();
    const second = await createCourse();
    const res = await patch(second.id, {
      userId: other.user.id,
      id: MISSING_ID,
      position: -5,
      archivedAt: '2027-01-01T00:00:00Z',
    });
    expect(res.body).toEqual({ data: { course: second } });
    expect(await idsOf()).toEqual([first.id, second.id]);
    expect(await listCourses('', other.token)).toEqual([]);
  });

  it.each([{ school: '' }, { color: 'rojo' }, { nucleusCount: 0 }, { passingScore: 11 }])(
    'rechaza %o sin cambiar nada',
    async (body) => {
      const course = await createCourse();
      const res = await patch(course.id, { gradeDivision: '6° C', ...body });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await getCourse(course.id)).toEqual(course);
    },
  );
});

describe('bajar la cantidad de núcleos', () => {
  const IN_USE = {
    error: {
      code: 'NUCLEI_IN_USE',
      message:
        'No se puede bajar la cantidad de núcleos porque los que se quitan tienen notas o ausentes. ' +
        'Borralos primero (si son de un alumno archivado, restauralo antes) y volvé a intentar.',
      details: [],
    },
  };

  it.each([
    ['una nota de un alumno activo', false, 9],
    ['un ausente de un alumno activo', false, 'absent'],
    ['una nota de un alumno archivado', true, 9],
    ['un ausente de un alumno archivado', true, 'absent'],
  ] as const)('con %s en un núcleo que se quita responde 409', async (_case, archived, value) => {
    const course = await createCourse();
    await createGrade(await createStudent(course.id, { archived }), 5, value);
    const before = await getCourse(course.id);

    const res = await patch(course.id, { nucleusCount: 4, school: 'Otro Colegio' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(IN_USE);
    expect(await getCourse(course.id)).toEqual(before);
    expect(await getDb().select().from(grades)).toHaveLength(1);
  });

  it('se puede bajar hasta el último núcleo cargado; las notas de otro curso no cuentan', async () => {
    const course = await createCourse();
    const other = await createCourse();
    await createGrade(await createStudent(course.id), 5);
    await createGrade(await createStudent(other.id), 8);

    const res = await patch(course.id, { nucleusCount: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.course.nucleusCount).toBe(5);
    expect((await patch(course.id, { nucleusCount: 4 })).status).toBe(409);
    expect((await patch(course.id, { nucleusCount: 12 })).body.data.course.nucleusCount).toBe(12);
  });

  /** Espera a que otra conexión quede trabada esperando un lock. */
  async function waitForBlockedQuery(): Promise<void> {
    for (let i = 0; i < 100; i += 1) {
      const { rows } = await getDb().execute(
        sql`select 1 from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'`,
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Ninguna consulta quedó esperando el lock.');
  }

  it('espera a la nota que se está guardando y después responde 409', async () => {
    const course = await createCourse();
    const studentId = await createStudent(course.id);

    // Así tiene que escribir el módulo de notas: con el curso tomado en la transacción.
    let reduction!: Promise<request.Response>;
    await getDb().transaction(async (tx) => {
      await lockCourse(tx, userId, course.id);
      reduction = patch(course.id, { nucleusCount: 4 }).then((res) => res);
      await waitForBlockedQuery();
      await tx.insert(grades).values({ studentId, nucleus: 8, attempt: 'exam', score: 9 });
    });

    const res = await reduction;
    expect(res.status).toBe(409);
    expect(res.body).toEqual(IN_USE);
    expect((await getCourse(course.id)).nucleusCount).toBe(8);
  });

  it('lockCourse entrega el curso propio y responde 404 con el ajeno o uno inexistente', async () => {
    const other = await createTeacher();
    const course = await createCourse({ nucleusCount: 6 });
    await getDb().transaction(async (tx) => {
      expect(await lockCourse(tx, userId, course.id)).toMatchObject({
        id: course.id,
        nucleusCount: 6,
        archivedAt: null,
      });
      await expect(lockCourse(tx, other.user.id, course.id)).rejects.toThrow(NotFoundError);
      await expect(lockCourse(tx, userId, MISSING_ID)).rejects.toThrow(NotFoundError);
    });
  });
});

describe('archivar y restaurar', () => {
  it('saca el curso del panel sin tocar alumnos ni notas, y repetirlo no cambia nada', async () => {
    const course = await createCourse();
    const studentId = await createStudent(course.id);
    await createGrade(studentId, 2);
    await createStudent(course.id, { archived: true });
    const storedStudents = await getDb().select().from(students).orderBy(students.id);
    const storedGrades = await getDb().select().from(grades);

    const res = await archive(course.id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const archived = res.body.data.course;
    expect(archived).toEqual({ ...course, studentCount: 1, archivedAt: expect.any(String) });
    expect((await archive(course.id)).body).toEqual(res.body);
    expect(await idsOf()).toEqual([]);
    expect(await listCourses('?archived=true')).toEqual([archived]);
    expect(await getCourse(course.id)).toEqual(archived);

    const restored = await restore(course.id);
    expect(restored.status).toBe(200);
    expect(restored.body).toEqual({ data: { course: { ...course, studentCount: 1 } } });
    expect((await restore(course.id)).body).toEqual(restored.body);
    expect(await getDb().select().from(students).orderBy(students.id)).toEqual(storedStudents);
    expect(await getDb().select().from(grades)).toEqual(storedGrades);
  });

  it('al restaurar queda al final; restaurar uno activo no lo mueve', async () => {
    const first = await createCourse();
    const second = await createCourse();
    const third = await createCourse();

    await restore(first.id);
    expect(await idsOf()).toEqual([first.id, second.id, third.id]);
    await archive(first.id);
    await restore(first.id);
    expect(await idsOf()).toEqual([second.id, third.id, first.id]);
  });

  it('un curso archivado no se puede editar', async () => {
    const course = await createCourse();
    const archived = (await archive(course.id)).body.data.course;

    const res = await patch(course.id, { school: 'Otro Colegio', nucleusCount: 3 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: 'COURSE_ARCHIVED',
        message: 'El curso está archivado. Restauralo para poder modificarlo.',
        details: [],
      },
    });
    expect(await getCourse(course.id)).toEqual(archived);
  });
});

describe('PUT /api/v1/courses/order', () => {
  it('guarda el orden completo de los cursos activos', async () => {
    const a = await createCourse();
    const b = await createCourse();
    const c = await createCourse();
    const old = await createCourse();
    await archive(old.id);

    const res = await order([c.id, a.id, b.id]);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.courses.map((course: Course) => course.id)).toEqual([c.id, a.id, b.id]);
    expect(await idsOf()).toEqual([c.id, a.id, b.id]);
  });

  it('rechaza una lista incompleta, repetida o con ids que no son de la lista', async () => {
    const other = await createTeacher();
    const theirs = [await createCourse({}, other.token), await createCourse({}, other.token)];
    const a = await createCourse();
    const b = await createCourse();
    const old = await createCourse();
    await archive(old.id);

    const lists = [
      [],
      [b.id],
      [b.id, b.id],
      [b.id, a.id, a.id],
      [b.id, theirs[0]!.id],
      [b.id, a.id, theirs[0]!.id],
      [b.id, a.id, old.id],
      [b.id, MISSING_ID],
      [b.id, 'no-es-un-id'],
    ];
    for (const list of lists) {
      const res = await order(list);
      expect(res.status, JSON.stringify(list)).toBe(400);
      expect(res.body).toEqual({
        error: {
          code: 'INVALID_COURSE_ORDER',
          message: 'El orden no coincide con tus cursos. Actualizá la página y volvé a intentar.',
          details: [],
        },
      });
      expect(await idsOf()).toEqual([a.id, b.id]);
    }
    expect(await idsOf('', other.token)).toEqual(theirs.map((course) => course.id));
  });

  it('rechaza un cuerpo sin lista', async () => {
    const res = await order('a');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('aislamiento y sesión', () => {
  const routes = [
    ['get', '', undefined],
    ['patch', '', { school: 'Ajeno', nucleusCount: 2 }],
    ['post', '/archive', undefined],
    ['post', '/restore', undefined],
  ] as const;

  it.each(routes)(
    '%s /:courseId%s responde el mismo 404 con curso ajeno, inexistente o id mal formado',
    async (method, suffix, body) => {
      const other = await createTeacher();
      const active = await createCourse({}, other.token);
      const archived = await createCourse({}, other.token);
      await archive(archived.id, other.token);
      const before = [
        await getCourse(active.id, other.token),
        await getCourse(archived.id, other.token),
      ];

      for (const id of [active.id, archived.id, MISSING_ID, 'no-es-un-id']) {
        const res = await call(method, `/${id}${suffix}`).send(body);
        expect(res.status, id).toBe(404);
        expect(res.body).toEqual(NOT_FOUND);
        expect(res.headers['cache-control']).toBe('no-store');
      }
      expect([
        await getCourse(active.id, other.token),
        await getCourse(archived.id, other.token),
      ]).toEqual(before);
    },
  );

  it.each([
    ['get', ''],
    ['post', ''],
    ['put', '/order'],
    ['get', `/${MISSING_ID}`],
    ['patch', `/${MISSING_ID}`],
    ['post', `/${MISSING_ID}/archive`],
    ['post', `/${MISSING_ID}/restore`],
  ] as const)('%s /api/v1/courses%s sin token responde 401', async (method, path) => {
    const res = await request(app)[method](`/api/v1/courses${path}`).send(input);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(await listCourses()).toEqual([]);
  });
});
