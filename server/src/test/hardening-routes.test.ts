import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../config/db';
import { courses, grades, students, users } from '../db/schema/index';
import { createGrade, createTeacher, resetTables } from './helpers';
import { mountedApp, nameOf, paramsOf, type MountedRoute } from './routes';
import { call, createCourseAs, createStudentAs, MISSING_ID, NOT_FOUND, type Method } from './teaching';

const { app, routes, middleware } = mountedApp();

/** Lo único que se puede pedir sin sesión. Sumar algo acá es una decisión de seguridad. */
const PUBLIC = [
  'get /api/v1/health',
  'post /api/v1/auth/register',
  'post /api/v1/auth/login',
  'post /api/v1/auth/refresh',
  'post /api/v1/auth/logout',
  'get /api/v1/auth/config',
  'post /api/v1/auth/google',
  'post /api/v1/auth/verify-email',
  'post /api/v1/auth/forgot-password',
  'post /api/v1/auth/reset-password',
  // Crea una cuenta demo sin credenciales, con su límite por IP y un tope de demos vivas.
  'post /api/v1/auth/demo',
];
const PRIVATE = routes.filter((route) => !PUBLIC.includes(nameOf(route)));

const concrete = (path: string, values: Record<string, string> = {}) =>
  path.replace(/:(\w+)/g, (_match, name: string) => values[name] ?? MISSING_ID);

beforeEach(resetTables);

/**
 * Todo lo que corre por `use`, en orden. Ahí se puede responder sin ruta, así que sin estar acá no
 * entra: sumar algo es una decisión de seguridad.
 */
const MIDDLEWARE = [
  '/ <anonymous>', // helmet
  '/ noStore',
  '/ <anonymous>', // rejectForeignOrigins
  '/ corsMiddleware',
  '/ requireJson',
  '/ jsonParser',
  '/ cookieParser',
  '/api/v1/me requireAuth',
  '/api/v1/me <anonymous>', // accountRateLimit
  '/api/v1/courses requireAuth',
  '/api/v1/courses <anonymous>',
  '/api/v1/courses requireVerified',
  '/api/v1/courses <anonymous>', // demoWriteLimit
  '/api/v1/courses demoTextLimit',
  '/api/v1/students requireAuth',
  '/api/v1/students <anonymous>',
  '/api/v1/students requireVerified',
  '/api/v1/students <anonymous>',
  '/api/v1/students demoTextLimit',
  '/ notFound',
  '/ errorHandler',
];

describe('middleware montado', () => {
  it('es solo el de la lista', () => {
    expect(middleware).toEqual(MIDDLEWARE);
  });
});

describe('rutas montadas', () => {
  it('se recorren todas, también las anidadas', () => {
    expect(routes.map(nameOf)).toEqual(
      expect.arrayContaining([
        ...PUBLIC,
        'get /api/v1/me',
        'put /api/v1/courses/order',
        'post /api/v1/courses/:courseId/students',
        'put /api/v1/students/:studentId/grades/:nucleus/:attempt',
      ]),
    );
    expect(routes.length).toBeGreaterThanOrEqual(PUBLIC.length + 17);
  });

  it.each(routes.map((route) => [nameOf(route), route] as const))(
    '%s valida lo que entra y lo que sale',
    (_name, route) => {
      expect(route.contract, 'la ruta no termina en un endpoint()').toBeDefined();
      expect(route.contract!.response).toBeDefined();
      expect(Object.keys(route.contract!.params ?? {})).toEqual(paramsOf(route));
    },
  );

  it.each(PRIVATE.map((route) => [nameOf(route), route] as const))(
    '%s exige sesión',
    async (_name, { method, path }) => {
      const res = await request(app)[method](concrete(path)).send({});
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    },
  );

  it.each(routes.map((route) => [nameOf(route), route] as const))(
    '%s responde con no-store',
    async (_name, { method, path }) => {
      const res = await request(app)[method](concrete(path)).send({});
      expect(res.headers['cache-control']).toBe('no-store');
    },
  );
});

describe('email sin verificar', () => {
  /** Lo que una cuenta sin verificar sí puede usar con su sesión. Sumar algo es de seguridad. */
  const WITHOUT_VERIFYING = [
    'get /api/v1/me',
    'patch /api/v1/me',
    'post /api/v1/auth/resend-verification',
    'post /api/v1/auth/logout-all',
  ];
  const DATA = PRIVATE.filter((route) => !WITHOUT_VERIFYING.includes(nameOf(route)));

  it.each(DATA.map((route) => [nameOf(route), route] as const))(
    '%s responde 403 EMAIL_NOT_VERIFIED',
    async (_name, { method, path }) => {
      const { token } = await createTeacher({ verified: false });
      const res = await request(app)
        [method](concrete(path))
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verificá tu email para continuar.',
          details: [],
        },
      });
      expect(await getDb().select().from(courses)).toEqual([]);
    },
  );

  it('son todas las de cursos, alumnos y notas', () => {
    expect(DATA.length).toBeGreaterThanOrEqual(15);
    for (const route of DATA) expect(route.path).toMatch(/^\/api\/v1\/(courses|students)/);
  });
});

describe('matriz de acceso entre dos profesoras', () => {
  /** Cuerpos válidos: así el 404 no puede salir de la validación. */
  const BODIES: Record<string, object> = {
    'patch /api/v1/courses/:courseId': { school: 'Colegio Ajeno', nucleusCount: 1 },
    'post /api/v1/courses/:courseId/students': { firstName: 'Ajena', lastName: 'Ajena' },
    'patch /api/v1/students/:studentId': { firstName: 'Ajena' },
    'put /api/v1/students/:studentId/grades/:nucleus/:attempt': { score: 2 },
  };
  const WITH_ID = PRIVATE.filter((route) => paramsOf(route).length > 0);

  async function teacherData() {
    const { token, user } = await createTeacher();
    const active = await createCourseAs(token, { school: `Colegio ${user.id}` });
    const archived = await createCourseAs(token);
    const student = await createStudentAs(token, active.id);
    const archivedStudent = await createStudentAs(token, active.id);
    const inArchivedCourse = await createStudentAs(token, archived.id);
    for (const { id } of [student, archivedStudent, inArchivedCourse]) await createGrade(id, 1, 8);
    await call('post', `/students/${archivedStudent.id}/archive`, token);
    await call('post', `/courses/${archived.id}/archive`, token);
    return {
      token,
      user,
      ids: {
        courseId: { active: active.id, archived: archived.id },
        studentId: {
          active: student.id,
          archived: archivedStudent.id,
          inArchivedCourse: inArchivedCourse.id,
        },
      },
    };
  }

  const stored = async () => ({
    users: await getDb().select().from(users).orderBy(users.id),
    courses: await getDb().select().from(courses).orderBy(courses.id),
    students: await getDb().select().from(students).orderBy(students.id),
    grades: await getDb().select().from(grades).orderBy(grades.id),
  });

  const send = (token: string, route: MountedRoute, values: Record<string, string>) =>
    call(route.method, concrete(route.path, values).replace('/api/v1', ''), token).send(
      BODIES[nameOf(route)],
    );

  const resourceOf = (route: MountedRoute) =>
    paramsOf(route)[0] as 'courseId' | 'studentId';

  it.each(WITH_ID.map((route) => [nameOf(route), route] as const))(
    '%s: ajeno, inexistente y mal formado dan el mismo 404 sin cambiar nada',
    async (_name, route) => {
      expect(['courseId', 'studentId']).toContain(resourceOf(route));
      const own = await teacherData();
      const other = await teacherData();
      const resource = resourceOf(route);
      const before = await stored();

      const ids = [
        ...Object.values(other.ids[resource]),
        MISSING_ID,
        'no-es-un-id',
        `${own.ids[resource].active}x`,
        '%27%20or%201%3D1--',
        '%E0%A4%A',
        '%00',
      ];
      const answers = new Set<string>();
      for (const id of ids) {
        const res = await send(own.token, route, { [resource]: id, nucleus: '1', attempt: 'exam' });
        expect(res.status, id).toBe(404);
        expect(res.body, id).toEqual(NOT_FOUND);
        answers.add(res.text);
      }
      expect(answers.size).toBe(1);
      expect(await stored()).toEqual(before);
    },
  );

  it.each(WITH_ID.map((route) => [nameOf(route), route] as const))(
    '%s: lo propio, activo o archivado, no da 404',
    async (_name, route) => {
      const own = await teacherData();
      const resource = resourceOf(route);
      // Eliminar para siempre: 204 lo archivado, 409 lo que no.
      const forever = ['delete /api/v1/courses/:courseId', 'delete /api/v1/students/:studentId'];
      const expected = forever.includes(nameOf(route)) ? [204, 409] : [200, 201, 409];
      for (const id of Object.values(own.ids[resource])) {
        const res = await send(own.token, route, { [resource]: id, nucleus: '1', attempt: 'exam' });
        expect(expected, `${id} ${res.text}`).toContain(res.status);
      }
    },
  );

  it('las rutas sin id solo ven y cambian lo propio', async () => {
    const own = await teacherData();
    const other = await teacherData();
    const theirs = async () => {
      const all = await stored();
      const theirCourses = all.courses.filter((c) => c.userId === other.user.id);
      return { user: all.users.find((u) => u.id === other.user.id), theirCourses };
    };
    const before = await theirs();
    const theirIds = Object.values(other.ids.courseId);
    const as = (method: Method, path: string, body?: object) =>
      call(method, path, own.token).send(body);

    expect((await as('get', '/me')).body.data.user.id).toBe(own.user.id);
    for (const query of ['', '?archived=true', `?school=Colegio%20${other.user.id}`]) {
      const res = await as('get', `/courses${query}`);
      expect(res.status).toBe(200);
      for (const course of res.body.data.courses) expect(theirIds).not.toContain(course.id);
    }
    const created = await as('post', '/courses', {
      school: 'Colegio Propio',
      gradeDivision: '1° A',
      schoolYear: 2027,
      color: '#336699',
      icon: 'leaf',
      userId: other.user.id,
    });
    expect(created.status).toBe(201);
    const order = await as('put', '/courses/order', { courseIds: theirIds });
    expect(order.status).toBe(400);
    expect((await as('patch', '/me', { id: other.user.id, name: 'Ana Propia' })).status).toBe(200);
    expect(await theirs()).toEqual(before);

    // Una ruta nueva sin id tiene que sumarse acá.
    expect(PRIVATE.filter((route) => paramsOf(route).length === 0).map(nameOf).sort()).toEqual([
      'get /api/v1/courses',
      'get /api/v1/me',
      'patch /api/v1/me',
      'post /api/v1/auth/logout-all',
      'post /api/v1/auth/resend-verification',
      'post /api/v1/courses',
      'put /api/v1/courses/order',
    ]);
  });
});
