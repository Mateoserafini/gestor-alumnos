import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../config/db';
import { TEST_DATABASE_URL } from '../../test/database-url';
import { createTeacher, resetTables } from '../../test/helpers';
import { app, call, createCourseAs, createStudentAs } from '../../test/teaching';
import { assertDemoPassword, DEMO_PROD_EMAIL, seedProductionDemo } from '../seed-demo';
import { DEMO_PASSWORD, seedDemo } from '../seed-dev';

const PASSWORD = 'clave-demo-inventada-1';

const seed = (password = PASSWORD) =>
  seedProductionDemo({ url: TEST_DATABASE_URL, password, passwordCost: 4 });

const login = (email: string, password: string) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

/** Todo lo de las cuentas que no son la demo de producción, tal como está guardado. */
async function otherAccounts() {
  const { rows } = await getDb().execute(sql`
    with otras as (select id from users where email <> ${DEMO_PROD_EMAIL})
    select
      (select jsonb_agg(u order by u.id) from users u where u.id in (select id from otras)) as users,
      (select jsonb_agg(t order by t.id) from refresh_tokens t where t.user_id in (select id from otras)) as tokens,
      (select jsonb_agg(c order by c.id) from courses c where c.user_id in (select id from otras)) as courses,
      (select jsonb_agg(s order by s.id) from students s join courses c on c.id = s.course_id
        where c.user_id in (select id from otras)) as students,
      (select jsonb_agg(g order by g.id) from grades g join students s on s.id = g.student_id
        join courses c on c.id = s.course_id where c.user_id in (select id from otras)) as grades`);
  return rows[0];
}

/** Los datos de una cuenta sin ids ni fechas, para comparar dos cuentas entre sí. */
async function contents(email: string) {
  const { rows } = await getDb().execute(sql`
    select c.school, c.subject, c.grade_division, c.school_year, c.shift, c.color, c.icon,
      c.position, c.nucleus_count, c.passing_score, c.archived_at is not null as archived,
      s.first_name, s.last_name, s.observations, g.nucleus, g.attempt, g.score, g.absent
    from users u
    join courses c on c.user_id = u.id
    join students s on s.course_id = c.id
    left join grades g on g.student_id = s.id
    where u.email = ${email}
    order by c.position, s.last_name, s.first_name, g.nucleus, g.attempt`);
  return rows;
}

describe('assertDemoPassword', () => {
  it.each([
    [undefined, /falta DEMO_PASSWORD/],
    ['', /falta DEMO_PASSWORD/],
    ['corta12', /al menos 8/],
    ['x'.repeat(73), /demasiado larga/],
    [DEMO_PASSWORD, /cuenta demo local/],
  ])('rechaza %j', (password, message) => {
    expect(() => assertDemoPassword(password)).toThrow(message);
  });

  it('admite una propia de 8 caracteres o más', () => {
    expect(assertDemoPassword('12345678')).toBe('12345678');
  });
});

describe('seedProductionDemo', () => {
  beforeEach(resetTables);
  afterEach(async () => {
    await getDb().execute(sql`drop trigger if exists seed_demo_prueba on grades`);
    await getDb().execute(sql`drop trigger if exists seed_demo_prueba on users`);
    await getDb().execute(sql`drop function if exists seed_demo_prueba()`);
  });

  it('rechaza la contraseña local sin escribir nada', async () => {
    await expect(seed(DEMO_PASSWORD)).rejects.toThrow(/cuenta demo local/);
    expect((await getDb().execute(sql`select 1 from users`)).rows).toHaveLength(0);
  });

  it('crea la cuenta verificada con los mismos datos que la local', { timeout: 120_000 }, async () => {
    const local = await seedDemo({ passwordCost: 4 });
    const result = await seed();

    expect(result).toMatchObject(local);
    expect(await contents(DEMO_PROD_EMAIL)).toEqual(await contents('demo@gestora.test'));
    const session = await login(DEMO_PROD_EMAIL, PASSWORD);
    expect(session.status).toBe(200);
    const list = await call('get', '/courses', session.body.data.accessToken);
    expect(list.status).toBe(200);
    expect(list.body.data.courses).toHaveLength(5);
    const { rows } = await getDb().execute(
      sql`select email_verified from users where email = ${DEMO_PROD_EMAIL}`,
    );
    expect(rows).toEqual([{ email_verified: true }]);
  });

  it('al rehacerla no toca ninguna otra cuenta', { timeout: 120_000 }, async () => {
    const other = await createTeacher();
    const course = await createCourseAs(other.token);
    await createStudentAs(other.token, course.id);
    await seedDemo({ passwordCost: 4 });
    await seed();
    const before = await otherAccounts();
    const first = await contents(DEMO_PROD_EMAIL);

    const result = await seed('otra-clave-inventada-2');

    expect(await otherAccounts()).toEqual(before);
    expect(await contents(DEMO_PROD_EMAIL)).toEqual(first);
    expect((await login(DEMO_PROD_EMAIL, PASSWORD)).status).toBe(401);
    expect((await login(DEMO_PROD_EMAIL, 'otra-clave-inventada-2')).status).toBe(200);
    // Las otras dos cuentas: la profesora inventada y la demo local.
    expect(result.otherRows.before).toEqual(result.otherRows.after);
    expect(result.otherRows.after).toMatchObject({ users: 2, courses: 7, students: 123 });
  });

  it('si falla a mitad de camino deja la cuenta como estaba', { timeout: 120_000 }, async () => {
    await seed();
    const before = await contents(DEMO_PROD_EMAIL);
    await getDb().execute(sql`create function seed_demo_prueba() returns trigger language plpgsql
      as $$ begin raise exception 'falla inventada'; end $$`);
    await getDb().execute(sql`create trigger seed_demo_prueba before insert on grades
      for each row execute function seed_demo_prueba()`);

    await expect(seed('otra-clave-inventada-2')).rejects.toThrow();

    expect(await contents(DEMO_PROD_EMAIL)).toEqual(before);
    expect((await login(DEMO_PROD_EMAIL, PASSWORD)).status).toBe(200);
  });

  it('si cambian las filas de otras cuentas, no deja nada hecho', { timeout: 120_000 }, async () => {
    await seed();
    const before = await contents(DEMO_PROD_EMAIL);
    await getDb().execute(sql`create function seed_demo_prueba() returns trigger language plpgsql
      as $$ begin
        insert into users (email, name) values ('intrusa@example.test', 'Intrusa');
        return old;
      end $$`);
    await getDb().execute(sql`create trigger seed_demo_prueba before delete on users
      for each row execute function seed_demo_prueba()`);

    await expect(seed('otra-clave-inventada-2')).rejects.toThrow(/otras cuentas/);

    expect(await contents(DEMO_PROD_EMAIL)).toEqual(before);
    expect((await getDb().execute(sql`select 1 from users`)).rows).toHaveLength(1);
  });
});
