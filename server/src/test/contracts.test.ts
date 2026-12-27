import { courseResponseSchema, coursesResponseSchema } from '@gestora/shared/courses';
import { gradeResponseSchema } from '@gestora/shared/grades';
import {
  studentDetailResponseSchema,
  studentResponseSchema,
  studentsResponseSchema,
} from '@gestora/shared/students';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../config/db';
import { students } from '../db/schema/index';
import { createTeacher, resetTables } from './helpers';
import { call, createCourseAs, createStudentAs, listStudentsAs, type Method } from './teaching';

let token: string;

beforeEach(async () => {
  await resetTables();
  token = (await createTeacher()).token;
});

describe('respuestas', () => {
  it('cumplen el esquema compartido, sin campos de más', async () => {
    const course = await createCourseAs(token, { subject: 'Historia', shift: 'night' });
    const student = await createStudentAs(token, course.id);
    const own = `/students/${student.id}`;
    const cases: [Method, string, object | undefined, { parse(body: unknown): unknown }][] = [
      ['get', '/courses', undefined, coursesResponseSchema],
      ['put', '/courses/order', { courseIds: [course.id] }, coursesResponseSchema],
      ['get', `/courses/${course.id}`, undefined, courseResponseSchema],
      ['patch', `/courses/${course.id}`, {}, courseResponseSchema],
      [
        'post',
        `/courses/${course.id}/students`,
        { firstName: 'Bruno', lastName: 'Inventado' },
        studentResponseSchema,
      ],
      ['put', `${own}/grades/1/exam`, { score: 8 }, gradeResponseSchema],
      ['put', `${own}/grades/2/makeup_1`, { absent: true }, gradeResponseSchema],
      ['delete', `${own}/grades/2/makeup_1`, undefined, gradeResponseSchema],
      ['get', `/courses/${course.id}/students`, undefined, studentsResponseSchema],
      ['get', own, undefined, studentDetailResponseSchema],
      ['patch', own, {}, studentDetailResponseSchema],
      ['post', `${own}/archive`, undefined, studentResponseSchema],
      ['post', `${own}/restore`, undefined, studentResponseSchema],
      ['post', `/courses/${course.id}/archive`, undefined, courseResponseSchema],
      ['post', `/courses/${course.id}/restore`, undefined, courseResponseSchema],
    ];
    for (const [method, path, body, schema] of cases) {
      const res = await call(method, path, token).send(body);
      expect(res.status, `${method} ${path}`).toBeLessThan(300);
      expect(schema.parse(res.body), `${method} ${path}`).toEqual(res.body);
    }
  });
});

describe('texto hostil', () => {
  const texts = [
    "O'Brien",
    '"comillas" \\ barra',
    "'; drop table students; --",
    '<script>alert(1)</script>',
    '100%',
    'a_b',
  ];

  it('en nombres de alumnos se guarda tal cual', async () => {
    const course = await createCourseAs(token);
    for (const text of texts) {
      const student = await createStudentAs(token, course.id, { firstName: text, lastName: text });
      expect(student).toMatchObject({ firstName: text, lastName: text });
      const res = await call('patch', `/students/${student.id}`, token).send({ firstName: text });
      expect(res.body.data.student).toMatchObject({ firstName: text, lastName: text });
    }
    const list = await listStudentsAs(token, course.id);
    expect(list.map((s) => s.lastName).sort()).toEqual([...texts].sort());
    expect(await getDb().select().from(students)).toHaveLength(texts.length);
  });

  it('en el colegio se guarda y se filtra literal, sin comodines', async () => {
    const schools = [...texts, '100 puntos', 'axb'];
    const ids = new Map<string, string>();
    for (const school of schools) {
      ids.set(school, (await createCourseAs(token, { school, subject: school })).id);
    }
    const find = async (school: string) => {
      const res = await call('get', `/courses?school=${encodeURIComponent(school)}`, token);
      expect(res.status).toBe(200);
      return res.body.data.courses.map((c: { id: string; school: string }) => [c.id, c.school]);
    };
    for (const school of schools) expect(await find(school)).toEqual([[ids.get(school), school]]);
    for (const pattern of ['%', '_', "' or '1'='1", '100_']) expect(await find(pattern)).toEqual([]);
  });
});
