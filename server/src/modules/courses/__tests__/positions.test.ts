import type { Course } from '@gestora/shared/courses';
import { and, eq, isNull } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../../config/db';
import { courses } from '../../../db/schema/index';
import { resetTables, verifyEmailOf } from '../../../test/helpers';
import { app, call, createCourseAs, createStudentAs } from '../../../test/teaching';
import { cookieOf, refresh, register } from '../../auth/__tests__/http';

let token: string;
let userId: string;
let cookie: string;

beforeEach(async () => {
  await resetTables();
  const session = await register(app);
  token = session.body.data.accessToken;
  userId = session.body.data.user.id;
  await verifyEmailOf(userId);
  cookie = cookieOf(session);
});

/** Las posiciones no salen de la API: se leen de la base. */
async function activePositions(): Promise<number[]> {
  const rows = await getDb()
    .select({ position: courses.position })
    .from(courses)
    .where(and(eq(courses.userId, userId), isNull(courses.archivedAt)));
  return rows.map((row) => row.position).sort((a, b) => a - b);
}

const newCourse = {
  school: 'Colegio Inventado',
  gradeDivision: '3° B',
  schoolYear: 2027,
  color: '#336699',
  icon: 'book-open',
};
const archive = (id: string) => call('post', `/courses/${id}/archive`, token);
const restore = (id: string) => call('post', `/courses/${id}/restore`, token);
const sequence = (length: number) => Array.from({ length }, (_, index) => index);

describe('posición de los cursos con pedidos a la vez', () => {
  it('crear en paralelo no repite posiciones', async () => {
    for (let round = 1; round <= 5; round += 1) {
      await Promise.all(sequence(6).map(() => createCourseAs(token)));
      expect(await activePositions()).toEqual(sequence(round * 6));
    }
  });

  it('restaurar en paralelo, también mientras se crea, no repite posiciones', async () => {
    const old: Course[] = [];
    for (let i = 0; i < 5; i += 1) old.push(await createCourseAs(token));
    for (const course of old) await archive(course.id);

    const answers = await Promise.all([
      ...old.map((course) => restore(course.id).then((res) => res.status)),
      ...sequence(3).map(() => createCourseAs(token).then(() => 201)),
    ]);
    expect(answers).toEqual([200, 200, 200, 200, 200, 201, 201, 201]);
    expect(await activePositions()).toEqual(sequence(8));
  });

  it(
    'crear, restaurar, ordenar, cargar notas y renovar la sesión a la vez no se traba',
    { timeout: 60_000 },
    async () => {
      const graded = await createCourseAs(token);
      const moving = await createCourseAs(token);
      const students = [
        await createStudentAs(token, graded.id),
        await createStudentAs(token, moving.id),
      ];
      const after = <T>(ms: number, send: () => PromiseLike<T>) =>
        new Promise((resolve) => setTimeout(resolve, ms)).then(send);

      const orders: number[] = [];

      for (let trial = 0; trial < 40; trial += 1) {
        await archive(moving.id);
        const list = await call('get', '/courses', token);
        const ids: string[] = list.body.data.courses.map((course: Course) => course.id);
        if (trial % 2) ids.push(moving.id);
        const sends = [
          () => call('post', '/courses', token).send(newCourse),
          () => restore(moving.id),
          () => call('put', '/courses/order', token).send({ courseIds: ids.toReversed() }),
          ...students.map(
            (student) => () =>
              call('put', `/students/${student.id}/grades/1/exam`, token).send({ score: 8 }),
          ),
          () => call('patch', '/me', token).send({ name: 'Profe Inventada' }),
          () => refresh(app, cookie),
        ];
        // Cada vuelta arranca en otro orden.
        const answers = await Promise.all(
          sends.map((send, i) => after((i * 3 + trial * 5) % 11, send)),
        );
        const [created, restored, ordered, inGraded, inMoving, me, renewed] = answers;
        cookie = cookieOf(renewed!);

        const what = `vuelta ${trial}: ${answers.map((res) => res.status).join(' ')}`;
        expect(created!.status, what).toBe(201);
        expect(restored!.status, what).toBe(200);
        expect([200, 400], what).toContain(ordered!.status);
        expect(inGraded!.status, what).toBe(200);
        expect([200, 409], what).toContain(inMoving!.status);
        expect(me!.status, what).toBe(200);
        expect(renewed!.status, what).toBe(200);
        const positions = await activePositions();
        expect(new Set(positions).size, what).toBe(positions.length);
        orders.push(ordered!.status);
      }
      // Si todos los órdenes llegaran tarde, no se habría probado ordenar en medio de lo demás.
      expect(orders).toContain(200);
    },
  );
});
