import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { resetTables } from '../../../test/helpers';
import { PASSWORD, ana, login, register, testApp } from './http';

/** Con proxy, para que cada pedido pueda venir de otra IP. */
let app: ReturnType<typeof testApp>;
let lastIp = 0;

beforeEach(async () => {
  await resetTables();
  vi.stubEnv('VERCEL', '1');
  app = testApp();
});
afterEach(() => vi.unstubAllEnvs());

function attempt(email: string, password = 'no-es-la-clave') {
  lastIp += 1;
  const ip = `198.51.${lastIp >> 8}.${lastIp & 255}`;
  return login(app, { email, password }).set('X-Forwarded-For', ip);
}

async function fail(times: number, email = ana.email) {
  for (let i = 0; i < times; i += 1) expect((await attempt(email)).status).toBe(401);
}

/** Lo que quedó guardado en el contador por email. */
async function storedCounters(): Promise<string[]> {
  const { rows } = await getDb().execute<{ name: string }>(
    sql`select key as name from rate_limits where key like 'auth:login-email:%'`,
  );
  return rows.map(({ name }) => name);
}

const RATE_LIMITED = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Demasiados intentos. Probá de nuevo en unos minutos.',
    details: [],
  },
};

describe('intentos fallidos de login por email', () => {
  it('al 31º responde 429 aunque vengan de IPs distintas y la clave sea la buena', async () => {
    await register(app);
    await fail(30);
    for (const password of ['no-es-la-clave', PASSWORD]) {
      const res = await attempt(ana.email, password);
      expect(res.status).toBe(429);
      expect(res.body).toEqual(RATE_LIMITED);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(14 * 60);
    }
    // Otro email sigue.
    expect((await attempt('berta@example.test')).status).toBe(401);
    await getDb().execute(sql`update rate_limits set reset_at = now() - interval '1 second'`);
    expect((await attempt(ana.email, PASSWORD)).status).toBe(200);
  });

  it('responde igual si el email no existe', async () => {
    await fail(30, 'nadie@example.test');
    const res = await attempt('nadie@example.test');
    expect(res.status).toBe(429);
    expect(res.body).toEqual(RATE_LIMITED);
  });

  it('cuenta el mismo email escrito de otra forma', async () => {
    await fail(15);
    await fail(15, '  ANA@Example.TEST ');
    expect((await attempt('Ana@example.test')).status).toBe(429);
  });

  it('las entradas que salen bien no cuentan', async () => {
    await register(app);
    for (let i = 0; i < 10; i += 1) expect((await attempt(ana.email, PASSWORD)).status).toBe(200);
    await fail(30);
    expect((await attempt(ana.email)).status).toBe(429);
  });

  it('en la base queda un HMAC, nunca el email', async () => {
    await fail(1);
    const counters = await storedCounters();
    expect(counters).toHaveLength(1);
    expect(counters[0]).toMatch(/^auth:login-email:[0-9a-f]{64}$/);
    // Sin el secreto no se puede saber de quién es: no es un hash a secas.
    expect(counters[0]).not.toContain(createHash('sha256').update(ana.email).digest('hex'));
  });

  it('un pedido sin un email válido no suma a ningún contador', async () => {
    expect((await attempt('no-es-un-email')).status).toBe(400);
    expect(await storedCounters()).toEqual([]);
  });
});
