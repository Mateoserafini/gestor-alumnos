import type { Course } from '@gestora/shared/courses';
import type { Student } from '@gestora/shared/students';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../config/db';
import { courses, grades, students, users } from '../db/schema/index';
import { ana, login, register } from '../modules/auth/__tests__/http';
import { createTeacher, resetTables } from './helpers';
import { app, call, createCourseAs, createStudentAs, type Method } from './teaching';

let token: string;
let course: Course;
let student: Student;

beforeEach(async () => {
  await resetTables();
  token = (await createTeacher()).token;
  course = await createCourseAs(token, { subject: 'Historia' });
  student = await createStudentAs(token, course.id);
});

const stored = async () => ({
  users: await getDb().select().from(users).orderBy(users.id),
  courses: await getDb().select().from(courses).orderBy(courses.id),
  students: await getDb().select().from(students).orderBy(students.id),
  grades: await getDb().select().from(grades).orderBy(grades.id),
});

const newCourse = {
  school: 'Colegio Nuevo',
  gradeDivision: '1° A',
  schoolYear: 2027,
  color: '#336699',
  icon: 'leaf',
};
const newStudent = { firstName: 'Bruno', lastName: 'Inventado' };

/** Cada ruta privada con cuerpo, con un cuerpo válido. */
const writes = (): [Method, string, Record<string, unknown>][] => [
  ['patch', '/me', { name: 'Ana Ficticia', theme: 'dark', accentColor: '#336699' }],
  ['post', '/courses', { ...newCourse, subject: 'Arte', shift: 'night' }],
  ['patch', `/courses/${course.id}`, { ...newCourse, subject: 'Arte', shift: 'night' }],
  ['put', '/courses/order', { courseIds: [course.id] }],
  ['post', `/courses/${course.id}/students`, newStudent],
  ['patch', `/students/${student.id}`, newStudent],
  ['put', `/students/${student.id}/grades/1/exam`, { score: 8 }],
];

const issuesOnlyPathAndMessage = (details: object[]) => {
  for (const issue of details) expect(Object.keys(issue).sort()).toEqual(['message', 'path']);
};

describe('tipos equivocados', () => {
  it('un arreglo, un objeto o un número donde va un texto responde 400 sin cambiar nada', async () => {
    const before = await stored();
    for (const [method, path, body] of writes()) {
      for (const [field, value] of Object.entries(body)) {
        if (typeof value !== 'string') continue;
        for (const wrong of [[value], { value }, 7, true]) {
          const res = await call(method, path, token).send({ ...body, [field]: wrong });
          const what = `${method} ${path} ${field}=${JSON.stringify(wrong)}`;
          expect(res.status, what).toBe(400);
          expect(res.body.error.code, what).toBe('VALIDATION_ERROR');
          issuesOnlyPathAndMessage(res.body.error.details);
        }
      }
    }
    expect(await stored()).toEqual(before);
  });

  it('un cuerpo que es un arreglo responde 400 en todas las rutas que escriben', async () => {
    const own = `/students/${student.id}`;
    const all: [Method, string][] = [
      ...writes().map(([method, path]) => [method, path] as [Method, string]),
      ['post', `/courses/${course.id}/archive`],
      ['post', `/courses/${course.id}/restore`],
      ['post', `${own}/archive`],
      ['post', `${own}/restore`],
      ['delete', `${own}/grades/1/exam`],
    ];
    const before = await stored();
    for (const [method, path] of all) {
      const res = await call(method, path, token).send([1, 2]);
      expect(res.status, `${method} ${path}`).toBe(400);
    }
    expect(await stored()).toEqual(before);
  });

  it.each([
    ['schoolYear', '2027'],
    ['schoolYear', 9007199254740993],
    ['nucleusCount', '8'],
    ['nucleusCount', 1e300],
    ['passingScore', '7'],
    ['passingScore', Number.MAX_SAFE_INTEGER],
  ])('rechaza %s = %o', async (field, value) => {
    const before = await stored();
    const res = await call('post', '/courses', token).send({ ...newCourse, [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await stored()).toEqual(before);
  });

  it('una nota como texto o enorme, y un núcleo enorme, responden 400', async () => {
    const path = `/students/${student.id}/grades`;
    for (const body of ['{"score":"8"}', '{"score":1e999}', '{"score":99999999999999999999}']) {
      const res = await call('put', `${path}/1/exam`, token).type('json').send(body);
      expect(res.body.error.code, body).toBe('VALIDATION_ERROR');
    }
    for (const nucleus of ['99999999999999999999', '9'.repeat(400), '1e3', '01', '-1']) {
      const res = await call('put', `${path}/${nucleus}/exam`, token).send({ score: 8 });
      expect(res.status, nucleus).toBe(400);
      expect(res.body.error.code).toBe('INVALID_NUCLEUS');
    }
    expect((await stored()).grades).toEqual([]);
  });
});

describe('query string', () => {
  it.each([
    '/courses?school=a&school=b',
    '/courses?schoolYear=2027&schoolYear=2028',
    '/courses?archived=true&archived=false',
    '/courses?schoolYear=99999999999999999999',
    `/courses?school=${'a'.repeat(121)}`,
  ])('%s responde 400', async (path) => {
    const res = await call('get', path, token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('un parámetro repetido en la lista de alumnos responde 400', async () => {
    const res = await call('get', `/courses/${course.id}/students?archived=true&archived=true`, token);
    expect(res.status).toBe(400);
  });

  it('corchetes, __proto__ y constructor se ignoran', async () => {
    const res = await call(
      'get',
      '/courses?school[]=x&__proto__=1&constructor=2&archived[a]=true',
      token,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.courses).toHaveLength(1);
  });
});

describe('filtro por colegio', () => {
  it.each(['%E2%80%AE', '%E2%80%8B', '%E2%81%A6', '%09', '%C2%AD'])(
    'con un carácter invisible (%s) responde 400, como al guardar',
    async (hidden) => {
      const res = await call('get', `/courses?school=Cole${hidden}gio`, token);
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'El texto tiene caracteres no permitidos.',
        details: [{ path: ['school'], message: 'El texto tiene caracteres no permitidos.' }],
      });
    },
  );
});

describe('claves __proto__ y constructor', () => {
  const hostile = '"__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}}';

  it('no contaminan nada ni se guardan', async () => {
    const res = await call('post', `/courses/${course.id}/students`, token)
      .type('json')
      .send(`{"firstName":"Eva","lastName":"Inventada",${hostile}}`);
    expect(res.status).toBe(201);
    expect(res.body.data.student).not.toHaveProperty('constructor.prototype.admin');
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });

  it('en una nota, constructor responde 400', async () => {
    const res = await call('put', `/students/${student.id}/grades/1/exam`, token)
      .type('json')
      .send('{"score":8,"constructor":{}}');
    expect(res.status).toBe(400);
    expect((await stored()).grades).toEqual([]);
  });
});

describe('Content-Type', () => {
  const UNSUPPORTED = {
    error: {
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'El cuerpo tiene que ser JSON.',
      details: [],
    },
  };

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'application/xml'])(
    'un cuerpo %s responde 415 sin hacer nada',
    async (type) => {
      const before = await stored();
      for (const [method, path] of writes()) {
        const res = await call(method, path, token).set('Content-Type', type).send('name=Otra');
        expect(res.status, `${method} ${path}`).toBe(415);
        expect(res.body).toEqual(UNSUPPORTED);
      }
      expect(await stored()).toEqual(before);
    },
  );

  it('un POST sin cuerpo no necesita Content-Type, aunque mande Content-Length: 0', async () => {
    const path = `/students/${student.id}/archive`;
    expect((await call('post', path, token)).status).toBe(200);
    const res = await call('post', path, token)
      .set('Content-Type', 'text/plain')
      .set('Content-Length', '0');
    expect(res.status).toBe(200);
  });
});

describe('textos larguísimos', () => {
  it('se rechazan rápido, sin guardar nada', async () => {
    const long = 'a'.repeat(90 * 1024);
    const dotted = `a@${'a.'.repeat(45 * 1024)}1`;
    const before = await stored();
    const started = Date.now();
    for (const [method, path, body] of writes()) {
      for (const [field, value] of Object.entries(body)) {
        if (typeof value !== 'string') continue;
        const res = await call(method, path, token).send({ ...body, [field]: long });
        expect(res.status, `${method} ${path} ${field}`).toBe(400);
      }
    }
    for (const email of [`${long}@example.test`, dotted]) {
      expect((await login(app, { email, password: ana.password })).status).toBe(400);
    }
    expect((await register(app, { ...ana, password: long })).status).toBe(400);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await stored()).toEqual(before);
  });
});

describe('caracteres invisibles', () => {
  it('en un nombre responden 400 sin guardar ni registrar el valor', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = await stored();
    const res = await call('post', `/courses/${course.id}/students`, token).send({
      firstName: 'Eva\u202e',
      lastName: 'Inventada',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'El texto tiene caracteres no permitidos.',
      details: [{ path: ['firstName'], message: 'El texto tiene caracteres no permitidos.' }],
    });
    expect(await stored()).toEqual(before);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('un byte nulo no llega a la base desde ningún texto', async () => {
    const before = await stored();
    for (const res of [
      await call('get', '/courses?school=a%00', token),
      await call('put', '/courses/order', token).send({ courseIds: ['\u0000'] }),
      await login(app, { email: ana.email, password: 'clave\u0000' }),
      await request(app).post('/api/v1/auth/logout').send({ extra: ['\u0000'] }),
    ]) {
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'El texto tiene caracteres no permitidos.',
        details: [],
      });
    }
    expect(await stored()).toEqual(before);
  });
});

describe('intentos de inyección', () => {
  const attacks = [
    "' or '1'='1",
    "'; drop table users; --",
    "\\'; select pg_sleep(10); --",
    '1) union select password_hash from users --',
    '$1',
    '${7*7}',
  ];

  it('en cada nombre se guardan tal cual', async () => {
    for (const text of attacks) {
      const me = await call('patch', '/me', token).send({ name: text });
      expect(me.body.data.user.name).toBe(text);
      const created = await createCourseAs(token, {
        school: text,
        subject: text,
        gradeDivision: text,
      });
      expect(created).toMatchObject({ school: text, subject: text, gradeDivision: text });
      const found = await call('get', `/courses?school=${encodeURIComponent(text)}`, token);
      expect(found.body.data.courses.map((c: Course) => c.id)).toEqual([created.id]);
    }
    expect((await stored()).users).toHaveLength(1);
  });

  it('en el resto de las entradas se rechazan', async () => {
    const before = await stored();
    for (const text of attacks) {
      const encoded = encodeURIComponent(text);
      for (const res of [
        await login(app, { email: text, password: 'x' }),
        await call('get', `/courses?schoolYear=${encoded}`, token),
        await call('get', `/courses?archived=${encoded}`, token),
        await call('patch', '/me', token).send({ theme: text }),
        await call('patch', '/me', token).send({ accentColor: text }),
        await call('patch', `/courses/${course.id}`, token).send({ color: text }),
        await call('patch', `/courses/${course.id}`, token).send({ icon: text }),
        await call('patch', `/courses/${course.id}`, token).send({ shift: text }),
        await call('put', '/courses/order', token).send({ courseIds: [text] }),
        await call('put', `/students/${student.id}/grades/${encoded}/exam`, token).send({ score: 1 }),
        await call('put', `/students/${student.id}/grades/1/${encoded}`, token).send({ score: 1 }),
      ]) {
        expect(res.status, `${text} ${JSON.stringify(res.body)}`).toBe(400);
      }
      const wrong = await login(app, { email: 'nadie@example.test', password: text });
      expect(wrong.status).toBe(401);
    }
    expect(await stored()).toEqual(before);
  });
});
