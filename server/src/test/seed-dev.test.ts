import type { Course } from '@gestora/shared/courses';
import { updateStudentInputSchema, type Student } from '@gestora/shared/students';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../config/db';
import { courses, grades, students, users } from '../db/schema/index';
import { assertSeedAllowed, DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from '../db/seed-dev';
import { createTeacher, resetTables } from './helpers';
import { app, call, createCourseAs, createStudentAs, listStudentsAs } from './teaching';

const LOCAL = 'postgres://gestora:gestora@localhost:5434/gestor_dev';

describe('assertSeedAllowed', () => {
  it('admite la base local de desarrollo, también sin DATABASE_URL', () => {
    expect(() => assertSeedAllowed({ DATABASE_URL: LOCAL })).not.toThrow();
    expect(() => assertSeedAllowed({})).not.toThrow();
    const long = LOCAL.replace('postgres:', 'postgresql:');
    expect(() => assertSeedAllowed({ DATABASE_URL: long })).not.toThrow();
  });

  it.each([
    { DATABASE_URL: 'postgres://u:p@db.example.test:5432/gestor_dev' },
    { DATABASE_URL: 'postgres://u:p@localhost:5434/gestor_test' },
    { DATABASE_URL: 'postgres://u:p@localhost:5434/gestor_dev_copia' },
    { DATABASE_URL: `${LOCAL}?host=db.example.test` },
    { DATABASE_URL: LOCAL, NODE_ENV: 'production' },
    { DATABASE_URL: LOCAL, VERCEL: '1' },
    { DATABASE_URL: LOCAL, VERCEL_ENV: 'preview' },
    { DATABASE_URL: LOCAL, VERCEL_ENV: 'development' },
    { DATABASE_URL: 'https://localhost:5434/gestor_dev' },
    { DATABASE_URL: 'mysql://gestora:gestora@localhost:5434/gestor_dev' },
    { DATABASE_URL: `${LOCAL}?` },
  ])('se niega con %o', (env) => {
    expect(() => assertSeedAllowed(env)).toThrow(/datos de prueba/);
  });
});

/** Lo que ve la profesora demo, sin ids ni fechas. */
async function demoSnapshot() {
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
  expect(login.status).toBe(200);
  const token: string = login.body.data.accessToken;
  const list: (Omit<Course, 'id' | 'archivedAt'> & {
    id: undefined;
    archivedAt: boolean;
    students: Pick<Student, 'firstName' | 'lastName' | 'nuclei'>[];
  })[] = [];
  for (const query of ['', '?archived=true']) {
    const res = await call('get', `/courses${query}`, token);
    for (const course of res.body.data.courses) {
      const roster = await listStudentsAs(token, course.id);
      list.push({
        ...course,
        id: undefined,
        archivedAt: course.archivedAt !== null,
        students: roster.map(({ firstName, lastName, nuclei }) => ({ firstName, lastName, nuclei })),
      });
    }
  }
  return list;
}

describe('seedDemo', () => {
  beforeEach(resetTables);

  it('da observaciones a unos pocos alumnos, siempre las mismas', { timeout: 120_000 }, async () => {
    const written = async () => {
      const rows = await getDb().select().from(students);
      return rows
        .filter((row) => row.observations !== '')
        .map((row) => `${row.lastName}, ${row.firstName}: ${row.observations}`)
        .sort();
    };
    await seedDemo({ passwordCost: 4 });
    const first = await written();
    await seedDemo({ passwordCost: 4 });

    expect(await written()).toEqual(first);
    const total = (await getDb().select().from(students)).length;
    expect(first.length).toBeGreaterThanOrEqual(6);
    expect(first.length).toBeLessThan(total / 4);
    // Alguna con más de un renglón, y todas dentro de lo que admite la app.
    expect(first.some((note) => note.includes('\n'))).toBe(true);
    for (const row of await getDb().select().from(students)) {
      const { observations } = row;
      expect(updateStudentInputSchema.parse({ observations }).observations).toBe(observations);
    }
  });

  it('arma siempre lo mismo y no toca otras cuentas', { timeout: 120_000 }, async () => {
    const other = await createTeacher();
    const theirCourse = await createCourseAs(other.token);
    const theirStudent = await createStudentAs(other.token, theirCourse.id);
    const theirs = async () => ({
      courses: await getDb().select().from(courses).where(eq(courses.userId, other.user.id)),
      students: await getDb().select().from(students).where(eq(students.id, theirStudent.id)),
    });
    const before = await theirs();

    await seedDemo({ passwordCost: 4 });
    const first = await demoSnapshot();
    const totals = async () => ({
      users: (await getDb().select().from(users)).length,
      courses: (await getDb().select().from(courses)).length,
      students: (await getDb().select().from(students)).length,
      grades: (await getDb().select().from(grades)).length,
    });
    const firstTotals = await totals();
    await seedDemo({ passwordCost: 4 });

    expect(await demoSnapshot()).toEqual(first);
    expect(await totals()).toEqual(firstTotals);
    expect(await theirs()).toEqual(before);

    const active = first.filter((course) => !course.archivedAt);
    expect(active).toHaveLength(5);
    expect(first).toHaveLength(6);
    expect(new Set(first.map((course) => course.school)).size).toBe(3);
    for (const key of ['color', 'icon'] as const) {
      expect(new Set(active.map((course) => course[key])).size).toBe(5);
    }
    expect(new Set(active.map((course) => course.shift)).size).toBeGreaterThan(1);
    expect(active).toContainEqual(expect.objectContaining({ nucleusCount: 6, passingScore: 6 }));
    for (const course of first) {
      expect(course.students.length).toBeGreaterThanOrEqual(15);
      expect(course.students.length).toBeLessThanOrEqual(28);
      const cases = new Set(
        course.students.flatMap((s) =>
          s.nuclei.map(({ attempts, final }) => {
            const values = [attempts.exam, attempts.makeup_1, attempts.makeup_2];
            const loaded = values.filter((value) => value !== null);
            if (final.status === 'none') return 'empty';
            if (final.status === 'absent') return loaded.length === 3 ? 'all absent' : 'absent';
            if (final.status === 'failed') return loaded.length === 3 ? 'failed after three' : 'failed';
            if (attempts.exam?.absent) return 'passed after absent';
            if ((attempts.exam?.score ?? 0) < course.passingScore) return 'passed in makeup';
            return loaded.length > 1 ? 'improved' : 'passed';
          }),
        ),
      );
      for (const expected of [
        'passed',
        'improved',
        'passed in makeup',
        'failed after three',
        'absent',
        'all absent',
        'empty',
      ]) {
        expect(cases).toContain(expected);
      }
    }
  });
});
