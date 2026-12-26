import { beforeEach, describe, expect, it } from 'vitest';
import { createTeacher, resetTables } from '../../../test/helpers';
import { call, createCourseAs } from '../../../test/teaching';

beforeEach(resetTables);

const namesOf = async (token: string) => {
  const res = await call('get', '/courses', token);
  return res.body.data.courses.map((course: { school: string }) => course.school);
};

describe('ordenar carpetas habiendo otras profesoras', () => {
  it('cada una ordena las suyas', async () => {
    const own = await createTeacher();
    const other = await createTeacher();
    const first = await createCourseAs(own.token, { school: 'Primero' });
    const second = await createCourseAs(own.token, { school: 'Segundo' });
    await createCourseAs(other.token, { school: 'Ajeno' });

    const res = await call('put', '/courses/order', own.token).send({
      courseIds: [second.id, first.id],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.courses.map((course: { id: string }) => course.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(await namesOf(own.token)).toEqual(['Segundo', 'Primero']);
    expect(await namesOf(other.token)).toEqual(['Ajeno']);
  });
});
