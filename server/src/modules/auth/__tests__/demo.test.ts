// "Probar sin registrarte": cuentas demo de 24 horas, sus límites y cómo se borran.
import { authResponseSchema } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import { decodeJwt } from 'jose';
import pg from 'pg';
import request, { type Response } from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { seedProductionDemo } from '../../../db/seed-demo';
import { TEST_DATABASE_URL } from '../../../test/database-url';
import { createTeacher, resetTables } from '../../../test/helpers';
import { app, call, createCourseAs, createStudentAs, listStudentsAs } from '../../../test/teaching';
import { cookieOf, login, mailbox, post, refresh, register, setCookie, testApp } from './http';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Un test crea varias cuentas con sus datos: en una máquina cargada no entra en 5 s. */
const SLOW = { timeout: 60_000 };

beforeEach(resetTables);
afterEach(() => vi.restoreAllMocks());

const startDemo = (target = app) => request(target).post('/api/v1/auth/demo');

/** Una app cuyo reloj quedó `ago` ms atrás: lo que crea, vence antes. */
const appBehind = (ago: number) => testApp({ now: () => new Date(Date.now() - ago) });

async function demo(target = app) {
  const res = await startDemo(target);
  expect(res.status, res.text).toBe(201);
  const { user, accessToken } = authResponseSchema.parse(res.body).data;
  return { res, user, token: accessToken, cookie: cookieOf(res) };
}

async function rows<T extends Record<string, unknown>>(query: ReturnType<typeof sql>) {
  return (await getDb().execute<T>(query)).rows as T[];
}

/** Demos sin datos, directo en la base; `hours` es cuánto falta para que venzan (negativo: ya). */
const insertDemos = (count: number, hours: number) =>
  getDb().execute(sql`
    insert into users (email, name, email_verified, demo_expires_at)
    select 'demo-' || gen_random_uuid() || '@demo.invalid', 'Profe Demo', true,
      now() + make_interval(hours => ${hours}::int)
    from generate_series(1, ${count}::int)`);

const demoCounts = async () =>
  (
    await rows<{ live: number; expired: number }>(sql`
      select count(*) filter (where demo_expires_at > now())::int as live,
        count(*) filter (where demo_expires_at <= now())::int as expired
      from users`)
  )[0]!;

/** Todo lo guardado de las cuentas que cumplen `where`, tal como está. */
async function storedFor(where: ReturnType<typeof sql>) {
  return (
    await rows(sql`
      with cuentas as (select id from users where ${where})
      select
        (select jsonb_agg(u order by u.id) from users u where u.id in (select id from cuentas)) as users,
        (select jsonb_agg(t order by t.id) from refresh_tokens t
          where t.user_id in (select id from cuentas)) as tokens,
        (select jsonb_agg(c order by c.id) from courses c
          where c.user_id in (select id from cuentas)) as courses,
        (select jsonb_agg(s order by s.id) from students s join courses c on c.id = s.course_id
          where c.user_id in (select id from cuentas)) as students,
        (select jsonb_agg(g order by g.id) from grades g join students s on s.id = g.student_id
          join courses c on c.id = s.course_id where c.user_id in (select id from cuentas)) as grades`)
  )[0]!;
}

const totals = async () =>
  (
    await rows<Record<string, number>>(sql`
      select (select count(*) from users)::int as users,
        (select count(*) from courses)::int as courses,
        (select count(*) from students)::int as students,
        (select count(*) from grades)::int as grades,
        (select count(*) from refresh_tokens)::int as tokens`)
  )[0]!;

const NOTHING = { users: 0, courses: 0, students: 0, grades: 0, tokens: 0 };
const ONE_DEMO = { users: 1, courses: 6, students: 122, grades: 1572, tokens: 1 };

describe('POST /auth/demo', SLOW, () => {
  it('crea una cuenta privada con los datos inventados y la deja adentro', async () => {
    const before = Date.now();
    const { res, user, token } = await demo();
    const after = Date.now();

    expect(res.body).toEqual(authResponseSchema.parse(res.body));
    expect(user).toEqual({
      id: expect.any(String),
      email: expect.stringMatching(/^demo-[0-9a-f-]{36}@demo\.invalid$/),
      name: 'Profe Demo',
      emailVerified: true,
      theme: 'light',
      accentColor: null,
      demoExpiresAt: expect.any(String),
    });
    const expires = Date.parse(user.demoExpiresAt!);
    expect(expires).toBeGreaterThanOrEqual(before + DAY);
    expect(expires).toBeLessThanOrEqual(after + DAY);
    expect(setCookie(res)).toMatch(/HttpOnly/i);
    expect(
      await rows(sql`select password_hash, google_id from users where id = ${user.id}`),
    ).toEqual([{ password_hash: null, google_id: null }]);
    expect(await totals()).toEqual(ONE_DEMO);

    const active = (await call('get', '/courses', token)).body.data.courses;
    expect(active.map((c: { studentCount: number }) => c.studentCount)).toEqual([
      24, 18, 28, 15, 21,
    ]);
    const archived = (await call('get', '/courses?archived=true', token)).body.data.courses;
    expect(archived).toHaveLength(1);
    const roster = await listStudentsAs(token, active[0].id);
    expect(roster).toHaveLength(24);
    const observed = await rows(sql`select 1 from students where observations <> ''`);
    expect(observed.length).toBeGreaterThan(0);
    // La sesión sigue al recargar.
    const again = await refresh(app, cookieOf(res));
    expect(again.body.data.user).toEqual(user);
    expect((await call('get', '/me', token)).body.data.user).toEqual(user);
  });

  it('cada pedido da una cuenta propia, que no ve la de al lado', async () => {
    const first = await demo();
    const second = await demo();
    expect(second.user.id).not.toBe(first.user.id);
    expect(second.user.email).not.toBe(first.user.email);
    const [course] = (await call('get', '/courses', first.token)).body.data.courses;
    expect((await call('get', `/courses/${course.id}`, second.token)).status).toBe(404);
  });

  it('usa pocas consultas: los datos entran en bloque', async () => {
    await demo();
    let statements = 0;
    const original = pg.Client.prototype.query as (...args: unknown[]) => unknown;
    vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (
      this: pg.Client,
      ...args: unknown[]
    ) {
      statements += 1;
      return original.apply(this, args) as never;
    });
    await demo();
    expect(statements).toBeLessThanOrEqual(16);
  });

  it('rechaza un Origin ajeno sin crear nada', async () => {
    const res = await startDemo().set('Origin', 'https://otro.example.test');
    expect(res.status).toBe(403);
    expect(await totals()).toEqual(NOTHING);
  });

  it('puede hacer todo lo de una profesora', async () => {
    const { token } = await demo();
    const course = await createCourseAs(token);
    const student = await createStudentAs(token, course.id);
    const own = `/students/${student.id}`;
    const steps = [
      ['put', `${own}/grades/1/exam`, { score: 9 }, 200],
      ['patch', own, { observations: 'Inventada' }, 200],
      ['post', `${own}/archive`, {}, 200],
      ['delete', own, {}, 204],
      ['post', `/courses/${course.id}/archive`, {}, 200],
      ['delete', `/courses/${course.id}`, {}, 204],
      ['patch', '/me', { name: 'Ana Inventada', theme: 'dark' }, 200],
    ] as const;
    for (const [method, path, body, status] of steps) {
      const res = await call(method, path, token).send(body);
      expect(res.status, `${method} ${path}`).toBe(status);
    }
  });
});

describe('la sesión de una demo', SLOW, () => {
  const expOf = (token: string) => decodeJwt(token).exp! * 1000;
  const refreshTokenOf = (cookie: string) => cookie.slice('refresh_token='.length);

  it('ningún token ni la cookie pasan de su vencimiento, tampoco al renovar', async () => {
    // Le queda un minuto: menos que lo que dura un access token.
    const soon = appBehind(DAY - 60_000);
    const { res, user, token, cookie } = await demo(soon);
    const expires = Date.parse(user.demoExpiresAt!);
    const check = (response: Response, access: string) => {
      expect(expOf(access)).toBeLessThanOrEqual(expires);
      expect(expOf(refreshTokenOf(cookieOf(response)))).toBeLessThanOrEqual(expires);
      const cookieExpires = /Expires=([^;]+)/.exec(setCookie(response))![1]!;
      expect(Date.parse(cookieExpires)).toBeLessThanOrEqual(expires);
    };
    check(res, token);

    const rotated = await refresh(soon, cookie);
    expect(rotated.status).toBe(200);
    check(rotated, rotated.body.data.accessToken);
    // Repetirlo en la tolerancia devuelve el mismo sucesor, igual de corto.
    const replayed = await refresh(soon, cookie);
    expect(replayed.status).toBe(200);
    check(replayed, replayed.body.data.accessToken);
    expect(cookieOf(replayed)).toBe(cookieOf(rotated));

    const stored = await rows(sql`
      select 1 from refresh_tokens t join users u on u.id = t.user_id
      where t.expires_at > u.demo_expires_at`);
    expect(stored).toEqual([]);
  });

  it('vencida responde como una sesión vencida', async () => {
    const past = appBehind(DAY + 1000);
    const { token, cookie } = await demo(past);
    for (const [method, path] of [
      ['get', '/me'],
      ['get', '/courses'],
      ['post', '/courses'],
      ['post', '/auth/logout-all'],
    ] as const) {
      const res = await call(method, path, token).send({});
      expect(res.status, path).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
    const res = await refresh(app, cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: {
        code: 'INVALID_SESSION',
        message: 'La sesión expiró. Volvé a iniciar sesión.',
        details: [],
      },
    });
    expect(setCookie(res)).toMatch(/refresh_token=;/);
  });
});

describe('una demo no puede pasar a ser una cuenta real', SLOW, () => {
  it('no entra con contraseña, no recibe mails y su email no se puede registrar', async () => {
    const box = mailbox();
    const mailing = testApp({ mailer: box.mailer });
    const { user, token } = await demo(mailing);
    const email = user.email;

    const entered = await login(mailing, { email, password: 'clave-inventada-1' });
    expect(entered.status).toBe(401);
    expect(entered.body.error.code).toBe('INVALID_CREDENTIALS');
    // Responde igual que con cualquier email, sin link ni mail.
    expect((await post(mailing, 'forgot-password', { email })).status).toBe(204);
    const resent = await request(mailing)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${token}`);
    expect(resent.status).toBe(204);
    expect((await register(mailing, { name: 'Ana', email, password: 'clave-inventada-1' })).status)
      .toBe(409);
    await request(mailing)
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'ana@example.test', demoExpiresAt: null, emailVerified: true });

    expect(box.sent).toEqual([]);
    expect(await rows(sql`select 1 from password_reset_tokens`)).toEqual([]);
    expect(await rows(sql`select 1 from email_verification_tokens`)).toEqual([]);
    expect(
      await rows(
        sql`select email, password_hash, google_id, demo_expires_at is not null as demo from users`,
      ),
    ).toEqual([{ email, password_hash: null, google_id: null, demo: true }]);
  });
});

describe('límites', SLOW, () => {
  it('admite 4 demos por hora desde una misma IP', async () => {
    for (let i = 0; i < 4; i += 1) await demo();
    const res = await startDemo();
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.headers['ratelimit-policy']).toMatch(/q=4; w=3600/);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(900);
    expect((await demoCounts()).live).toBe(4);
  });

  const FULL = {
    error: {
      code: 'DEMO_FULL',
      message:
        'Hay muchas demos abiertas en este momento. Probá de nuevo más tarde o creá tu cuenta.',
      details: [],
    },
  };

  it('con 100 demos vivas no crea otra y lo dice; las vencidas no cuentan', async () => {
    await insertDemos(100, 1);
    const res = await startDemo();
    expect(res.status).toBe(503);
    expect(res.body).toEqual(FULL);
    expect(setCookie(res)).toBe('');
    expect(await totals()).toEqual({ ...NOTHING, users: 100 });

    await getDb().execute(sql`
      update users set demo_expires_at = now() - interval '1 second'
      where id = (select id from users limit 1)`);
    await demo();
    expect(await demoCounts()).toEqual({ live: 100, expired: 0 });
  });

  it('pedidos a la vez no pasan del tope', async () => {
    await insertDemos(99, 1);
    const results = await Promise.all([startDemo(), startDemo(), startDemo()]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 503, 503]);
    expect((await demoCounts()).live).toBe(100);
  });

  it('una demo tiene 600 cambios; leer no gasta, y una cuenta real no tiene ese tope', async () => {
    const own = await demo();
    const other = await demo();
    const teacher = await createTeacher();
    const course = await createCourseAs(own.token);
    const key = `demo:writes:${own.user.id}`;
    const { rowCount } = await getDb().execute(
      sql`update rate_limits set hits = 599 where key = ${key}`,
    );
    expect(rowCount).toBe(1);
    await createStudentAs(own.token, course.id);

    const before = await totals();
    for (const [method, path, body] of [
      ['post', `/courses/${course.id}/students`, { firstName: 'Ana', lastName: 'Inventada' }],
      ['patch', `/courses/${course.id}`, { school: 'Otro' }],
      ['post', `/courses/${course.id}/archive`, {}],
    ] as const) {
      const res = await call(method, path, own.token).send(body);
      expect(res.status, path).toBe(403);
      expect(res.body).toEqual({
        error: {
          code: 'DEMO_LIMIT',
          message: 'La demo llegó a su máximo de cambios. Creá tu cuenta para seguir.',
          details: [],
        },
      });
    }
    expect(await totals()).toEqual(before);
    const read = await call('get', `/courses/${course.id}`, own.token);
    expect(read.body.data.course).toMatchObject({ school: 'Colegio Inventado', archivedAt: null });

    await createCourseAs(other.token);
    await createCourseAs(teacher.token);
    expect(
      await rows(sql`select 1 from rate_limits where key = ${`demo:writes:${teacher.user.id}`}`),
    ).toEqual([]);
  });
});

describe('borrado de las demos vencidas', SLOW, () => {
  /** Cuentas normales con datos: una profesora y la demo de producción. Más una demo viva. */
  async function others() {
    const teacher = await createTeacher();
    const course = await createCourseAs(teacher.token);
    const student = await createStudentAs(teacher.token, course.id);
    await call('put', `/students/${student.id}/grades/1/exam`, teacher.token).send({ score: 8 });
    await seedProductionDemo({
      url: TEST_DATABASE_URL,
      password: 'clave-demo-inventada-1',
      passwordCost: 4,
    });
    const live = await demo();
    return sql`id in (${teacher.user.id}, ${live.user.id})
      or email = 'demo@gestora-alumnos.matuserafini.com'`;
  }

  it('se van con todo lo suyo, y no se toca ninguna otra cuenta', async () => {
    const keep = await others();
    const old = await demo(appBehind(DAY + 1000));
    const kept = await storedFor(keep);
    const before = await totals();

    await demo();

    expect(await storedFor(sql`id = ${old.user.id}`)).toEqual({
      users: null,
      tokens: null,
      courses: null,
      students: null,
      grades: null,
    });
    expect(await storedFor(keep)).toEqual(kept);
    // Se fue una demo y entró otra.
    expect(await totals()).toEqual(before);
  });

  it('se borran al crear una demo, de a 5', async () => {
    await demo();
    await insertDemos(12, -1);
    for (const left of [7, 2, 0]) {
      await demo();
      expect((await demoCounts()).expired).toBe(left);
    }
  });

  it('también al renovar la sesión, sin necesidad de crear otra demo', async () => {
    await insertDemos(2, -1);
    await insertDemos(2, 1);
    expect((await refresh(app)).status).toBe(401);
    expect(await demoCounts()).toEqual({ live: 2, expired: 0 });
  });

  it('y con los pedidos de una profesora', async () => {
    const teacher = await createTeacher();
    await insertDemos(2, -1);
    expect((await call('get', '/courses', teacher.token)).status).toBe(200);
    expect(await demoCounts()).toEqual({ live: 0, expired: 0 });
  });

  it('no espera a una demo que otro pedido tiene tomada', async () => {
    await insertDemos(3, -1);
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`
        select 1 from users where demo_expires_at is not null limit 1 for no key update`);
      await demo();
      expect((await demoCounts()).expired).toBe(1);
    });
  });

  it('con pedidos a la vez no falla ninguno y se borran todas', async () => {
    await insertDemos(12, -1);
    await Promise.all([demo(), demo(), demo(), demo()]);
    expect(await demoCounts()).toEqual({ live: 4, expired: 0 });
  });

  it('si el borrado falla, el pedido sigue y el log lleva solo el evento', async () => {
    await insertDemos(2, -1);
    await getDb().execute(sql`
      create function fail_delete() returns trigger language plpgsql
      as $$ begin raise exception 'dato-privado'; end $$`);
    await getDb().execute(
      sql`create trigger fail_delete before delete on users execute function fail_delete()`,
    );
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await demo();
      expect(new Set(error.mock.calls.map(String))).toEqual(
        new Set(['{"event":"demo.purge_failed"}']),
      );
      expect((await demoCounts()).expired).toBe(2);
    } finally {
      await getDb().execute(sql`drop function fail_delete cascade`);
    }
  });
});
