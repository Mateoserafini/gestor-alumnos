import { sql } from 'drizzle-orm';
import pg from 'pg';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../config/db';
import { ana, cookieOf, login, ORIGIN, refresh, register } from '../modules/auth/__tests__/http';
import { createTeacher, resetTables } from './helpers';
import { app, call, createCourseAs, createStudentAs } from './teaching';

beforeEach(resetTables);
afterEach(() => vi.restoreAllMocks());

const RATE_LIMITED = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Demasiados intentos. Probá de nuevo en unos minutos.',
    details: [],
  },
};

describe('tope por cuenta en las rutas privadas', () => {
  it('deja cargar 300 notas seguidas', { timeout: 60_000 }, async () => {
    const { token } = await createTeacher();
    const course = await createCourseAs(token);
    const student = await createStudentAs(token, course.id);
    for (let i = 0; i < 300; i += 1) {
      const res = await call('put', `/students/${student.id}/grades/1/exam`, token).send({
        score: (i % 10) + 1,
      });
      expect(res.status).toBe(200);
    }
  });

  it('corta en el pedido 1501 con 429 y Retry-After, contando por cuenta', async () => {
    const first = await createTeacher();
    const second = await createTeacher();
    const res = await call('get', '/me', first.token);
    expect(res.headers['ratelimit-policy']).toMatch(/q=1500; w=900/);
    const { rowCount } = await getDb().execute(
      sql`update rate_limits set hits = 1499 where key = ${`account:${first.user.id}`}`,
    );
    expect(rowCount).toBe(1);

    expect((await call('get', '/me', first.token)).status).toBe(200);
    for (const path of ['/me', '/courses']) {
      const limited = await call('get', path, first.token);
      expect(limited.status).toBe(429);
      expect(limited.body).toEqual(RATE_LIMITED);
      expect(limited.headers['cache-control']).toBe('no-store');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    }
    // Otra cuenta, desde la misma IP, sigue.
    expect((await call('get', '/me', second.token)).status).toBe(200);
  });

  it('un pedido sin sesión no gasta el contador', async () => {
    await request(app).get('/api/v1/me').set('Authorization', 'Bearer falso');
    const { rows } = await getDb().execute(sql`select key from rate_limits`);
    expect(rows).toEqual([]);
  });
});

describe('base de datos', () => {
  it('tiene tope de conexiones y corta la consulta lenta', async () => {
    expect(getDb().$client.options).toMatchObject({
      max: 5,
      connectionTimeoutMillis: 3000,
      query_timeout: 5000,
    });
    const { rows } = await getDb().execute(sql`select current_setting('statement_timeout') as t`);
    expect(rows).toEqual([{ t: '5s' }]);
  });
});

describe('cabeceras', () => {
  it('son las de una API JSON, sin huella del server, también en errores y rutas que no existen', async () => {
    for (const path of ['/api/v1/health', '/api/v1/nada', '/', '/api/v1/me']) {
      const { headers } = await request(app).get(path);
      expect(headers['cache-control'], path).toBe('no-store');
      expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('no-referrer');
      expect(headers['strict-transport-security']).toMatch(/max-age=31536000/);
      expect(headers['x-powered-by']).toBeUndefined();
      expect(headers.server).toBeUndefined();
    }
  });
});

describe('el hash de la contraseña', () => {
  it('solo lo leen el registro y el login', async () => {
    const queries: string[] = [];
    const original = pg.Client.prototype.query as (...args: unknown[]) => unknown;
    vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (
      this: pg.Client,
      ...args: unknown[]
    ) {
      const [query] = args;
      queries.push(typeof query === 'string' ? query : (query as { text: string }).text);
      return original.apply(this, args) as never;
    });
    const taken = () => queries.splice(0).join('\n');

    const session = await register(app);
    expect(taken()).not.toMatch(/returning[^\n]*password_hash/);
    expect((await login(app)).status).toBe(200);
    expect(taken()).toContain('password_hash');

    const token = session.body.data.accessToken;
    await call('get', '/me', token);
    await call('patch', '/me', token).send({ name: ana.name });
    expect((await refresh(app, cookieOf(session)).set('Origin', ORIGIN)).status).toBe(200);
    await request(app).post('/api/v1/auth/logout').set('Cookie', cookieOf(session));
    const rest = taken();
    expect(rest).toContain('"users"');
    expect(rest).not.toContain('password_hash');
  });
});
