import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { SignJWT, UnsecuredJWT, decodeJwt } from 'jose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { getEnv } from '../../../config/env';
import { resetTables, waitForBlocked } from '../../../test/helpers';
import { cookieOf, getMe, login, refresh, register, setCookie, testApp } from './http';

let clock: Date;
const app = testApp({ now: () => clock });
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  clock = new Date();
  await resetTables();
});
afterEach(() => vi.restoreAllMocks());

const INVALID_SESSION = {
  error: {
    code: 'INVALID_SESSION',
    message: 'La sesión expiró. Volvé a iniciar sesión.',
    details: [],
  },
};

const logout = (cookie: string) =>
  request(app).post('/api/v1/auth/logout').set('Cookie', cookie);

async function expectRejectedRefresh(cookie?: string) {
  const res = await refresh(app, cookie);
  expect(res.status).toBe(401);
  expect(res.body).toEqual(INVALID_SESSION);
  // Y borra la cookie que ya no sirve.
  expect(setCookie(res)).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
}

describe('cookie refresh_token', () => {
  const attributes = (cookie: string) => cookie.split('; ').slice(1);

  it('en desarrollo es httpOnly, Lax, con path /api/v1/auth, 30 días y sin Secure', async () => {
    const res = await register(app);
    const cookie = attributes(setCookie(res));
    expect(cookie).toEqual(
      expect.arrayContaining(['HttpOnly', 'SameSite=Lax', 'Path=/api/v1/auth']),
    );
    expect(cookie).not.toContain('Secure');
    const expires = cookie.find((value) => value.startsWith('Expires='))!.slice('Expires='.length);
    expect(Math.abs(Date.parse(expires) - (clock.getTime() + 30 * DAY))).toBeLessThan(5000);
  });

  it('en producción además es Secure, al crearla y al borrarla', async () => {
    const env = getEnv();
    const previous = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try {
      const res = await register(app);
      expect(attributes(setCookie(res))).toEqual(
        expect.arrayContaining(['HttpOnly', 'SameSite=Lax', 'Path=/api/v1/auth', 'Secure']),
      );
      expect(attributes(setCookie(await logout(cookieOf(res))))).toContain('Secure');
    } finally {
      env.NODE_ENV = previous;
    }
  });

  it('la base guarda solo el hash SHA-256 del refresh token', async () => {
    const token = cookieOf(await register(app)).split('=')[1]!;
    const { rows } = await getDb().execute(sql`select token_hash from refresh_tokens`);
    expect(rows).toEqual([{ token_hash: createHash('sha256').update(token).digest('hex') }]);
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('rota el token y devuelve un access token que sirve', async () => {
    const first = await register(app);
    const res = await refresh(app, cookieOf(first));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { user: first.body.data.user, accessToken: expect.any(String) },
    });
    expect(cookieOf(res)).not.toBe(cookieOf(first));
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await getMe(app, res.body.data.accessToken)).status).toBe(200);
    expect((await refresh(app, cookieOf(res))).status).toBe(200);
  });

  it('dentro de los 30 s acepta otra vez el token rotado', async () => {
    const cookie = cookieOf(await register(app));
    await refresh(app, cookie);
    advance(29_000);
    const res = await refresh(app, cookie);
    expect(res.status).toBe(200);
    expect((await refresh(app, cookieOf(res))).status).toBe(200);
  });

  it('dos pedidos simultáneos con el mismo token reciben sesión los dos', async () => {
    const cookie = cookieOf(await register(app));
    const results = await Promise.all([refresh(app, cookie), refresh(app, cookie)]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(cookieOf(results[0]!)).toBe(cookieOf(results[1]!));
    for (const res of results) expect((await refresh(app, cookieOf(res))).status).toBe(200);
  });

  it('reusar un token pasada la tolerancia cierra todas las sesiones de esa cuenta', async () => {
    const stolen = cookieOf(await register(app));
    const rotated = cookieOf(await refresh(app, stolen));
    const otherDevice = cookieOf(await login(app));
    const other = cookieOf(
      await register(app, {
        name: 'Berta Inventada',
        email: 'berta@example.test',
        password: 'clave-inventada-2',
      }),
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    advance(30_000);
    await expectRejectedRefresh(stolen);
    await expectRejectedRefresh(rotated);
    await expectRejectedRefresh(otherDevice);
    expect((await refresh(app, other)).status).toBe(200);
    expect(warn.mock.calls[0]![0]).toContain('auth.refresh.reuse_detected');
  });

  it('sin cookie, o con una que no es un token, responde 401', async () => {
    await expectRejectedRefresh();
    await expectRejectedRefresh('refresh_token=cualquier-cosa');
  });

  it('rechaza un access token usado como refresh', async () => {
    const res = await register(app);
    await expectRejectedRefresh(`refresh_token=${res.body.data.accessToken}`);
    expect((await refresh(app, cookieOf(res))).status).toBe(200);
  });

  it('rechaza una sesión vencida en la base sin cerrar las demás', async () => {
    const old = cookieOf(await register(app));
    advance(20 * DAY);
    const recent = cookieOf(await login(app));
    advance(11 * DAY);
    await expectRejectedRefresh(old);
    expect((await refresh(app, recent)).status).toBe(200);
  });

  it('al emitir una sesión borra los tokens vencidos de esa cuenta', async () => {
    await register(app);
    advance(31 * DAY);
    await login(app);
    const { rows } = await getDb().execute(sql`select count(*)::int as n from refresh_tokens`);
    expect(rows).toEqual([{ n: 1 }]);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revoca el token, borra la cookie y no toca las demás sesiones', async () => {
    const cookie = cookieOf(await register(app));
    const otherDevice = cookieOf(await login(app));
    const res = await logout(cookie);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(setCookie(res)).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
    // Ni siquiera dentro de la tolerancia.
    await expectRejectedRefresh(cookie);
    expect((await refresh(app, otherDevice)).status).toBe(200);
  });

  it('sin cookie responde 204', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});

describe('POST /api/v1/auth/logout-all', () => {
  const logoutAll = (token?: string) => {
    const req = request(app).post('/api/v1/auth/logout-all');
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const sessions = async () =>
    (await getDb().execute(sql`select token_hash from refresh_tokens order by token_hash`)).rows;

  it('cierra todas las sesiones de la cuenta, también la actual, y ninguna de otra', async () => {
    const current = await register(app);
    const otherDevice = cookieOf(await login(app));
    const rotated = cookieOf(await refresh(app, otherDevice));
    const berta = cookieOf(
      await register(app, { name: 'Berta', email: 'berta@example.test', password: 'otra-clave-1' }),
    );
    const token = current.body.data.accessToken;

    const res = await logoutAll(token).set('Cookie', cookieOf(current));
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(setCookie(res)).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
    expect(await sessions()).toHaveLength(1);
    // Ni siquiera el rotado hace un instante, dentro de la tolerancia.
    for (const cookie of [cookieOf(current), otherDevice, rotated]) {
      await expectRejectedRefresh(cookie);
    }
    expect((await refresh(app, berta)).status).toBe(200);
    // El access token ya emitido no se revoca: vence solo.
    expect((await getMe(app, token)).status).toBe(200);
  });

  it('sin access token no cierra nada, aunque venga la cookie', async () => {
    const cookie = cookieOf(await register(app));
    const before = await sessions();
    const res = await logoutAll().set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await sessions()).toEqual(before);
  });

  it('con el token de una cuenta que ya no existe responde 401, no que las cerró', async () => {
    const token = (await register(app)).body.data.accessToken;
    await getDb().execute(sql`delete from users`);
    const res = await logoutAll(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('espera el candado de la cuenta: se lleva la sesión que se abría a la par', async () => {
    const res = await register(app);
    const userId = res.body.data.user.id as string;
    let pending: Promise<{ status: number }> | undefined;
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from users where id = ${userId} for no key update`);
      await tx.execute(sql`
        insert into refresh_tokens (user_id, token_hash, expires_at)
        values (${userId}, 'a-medio-abrir', now() + interval '1 day')
      `);
      pending = logoutAll(res.body.data.accessToken).then((answer) => answer);
      await waitForBlocked();
    });
    expect((await pending!).status).toBe(204);
    expect(await sessions()).toEqual([]);
  });
});

describe('access token en requireAuth', () => {
  const secretOf = (value: string) => new TextEncoder().encode(value);
  const now = () => Math.floor(Date.now() / 1000);

  const forge = (userId: string, secret: string, exp = now() + 900, alg = 'HS256') =>
    new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg })
      .setSubject(userId)
      .setIssuedAt(exp - 900)
      .setExpirationTime(exp)
      .sign(secretOf(secret));

  async function session() {
    const res = await register(app);
    return {
      userId: res.body.data.user.id as string,
      accessToken: res.body.data.accessToken as string,
      refreshToken: cookieOf(res).split('=')[1]!,
    };
  }

  async function expectUnauthorized(header?: string) {
    const req = request(app).get('/api/v1/me');
    const res = await (header ? req.set('Authorization', header) : req);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Iniciá sesión para continuar.', details: [] },
    });
  }

  it('dura 15 minutos', async () => {
    const { accessToken } = await session();
    const { exp, iat } = decodeJwt(accessToken);
    expect(exp! - iat!).toBe(15 * 60);
  });

  it('acepta un token bien firmado (control de los rechazos)', async () => {
    const { userId } = await session();
    const token = await forge(userId, getEnv().JWT_ACCESS_SECRET);
    expect((await getMe(app, token)).status).toBe(200);
  });

  it('rechaza sin token o con otro esquema', async () => {
    const { accessToken } = await session();
    await expectUnauthorized();
    await expectUnauthorized(accessToken);
    await expectUnauthorized(`Basic ${accessToken}`);
  });

  it('rechaza vencido, adulterado, sin firma, con otro secreto u otro algoritmo', async () => {
    const { userId, accessToken } = await session();
    const secret = getEnv().JWT_ACCESS_SECRET;
    const [header, , signature] = accessToken.split('.');
    const payload = Buffer.from(
      JSON.stringify({ ...decodeJwt(accessToken), sub: crypto.randomUUID() }),
    ).toString('base64url');
    const unsigned = new UnsecuredJWT({ typ: 'access' })
      .setSubject(userId)
      .setExpirationTime(now() + 900)
      .encode();
    for (const token of [
      await forge(userId, secret, now() - 1),
      `${header}.${payload}.${signature}`,
      unsigned,
      await forge(userId, 'otro-secreto-inventado-de-mas-de-32-bytes'),
      await forge(userId, secret, now() + 900, 'HS512'),
    ]) {
      await expectUnauthorized(`Bearer ${token}`);
    }
  });

  it('rechaza un refresh token usado como access', async () => {
    const { refreshToken } = await session();
    await expectUnauthorized(`Bearer ${refreshToken}`);
  });
});
