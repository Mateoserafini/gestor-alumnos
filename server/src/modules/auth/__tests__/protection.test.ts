import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { resetTables } from '../../../test/helpers';
import {
  ORIGIN,
  PASSWORD,
  ana,
  cookieOf,
  getMe,
  login,
  refresh,
  register,
  testApp,
} from './http';

const app = testApp();

beforeEach(resetTables);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const RATE_LIMITED = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Demasiados intentos. Probá de nuevo en unos minutos.',
    details: [],
  },
};

const badLogin = (target = app, forwardedFor?: string) => {
  const req = login(target, { email: ana.email, password: 'no-es-la-clave' });
  return forwardedFor ? req.set('X-Forwarded-For', forwardedFor) : req;
};

async function exhaust(send: () => PromiseLike<{ status: number }>, max = 20) {
  for (let i = 0; i < max; i++) expect((await send()).status).not.toBe(429);
}

describe('rate limiting en /auth/*', () => {
  it('corta al pedido 21 con 429 y Retry-After, por ruta, y se libera al vencer la ventana', async () => {
    await register(app);
    await exhaust(() => badLogin());
    const res = await login(app);
    expect(res.status).toBe(429);
    expect(res.body).toEqual(RATE_LIMITED);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(14 * 60);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(15 * 60);
    // Otra ruta tiene su propio contador.
    expect((await register(app, { ...ana, email: 'berta@example.test' })).status).toBe(201);

    await getDb().execute(sql`update rate_limits set reset_at = now() - interval '1 second'`);
    expect((await login(app)).status).toBe(200);
  });

  it('cuenta de forma atómica los pedidos simultáneos', async () => {
    const results = await Promise.all(Array.from({ length: 25 }, () => badLogin()));
    expect(results.filter((res) => res.status === 401)).toHaveLength(20);
    expect(results.filter((res) => res.status === 429)).toHaveLength(5);
  });

  it.each(['register', 'logout'])('también limita %s', async (route) => {
    const send = () => request(app).post(`/api/v1/auth/${route}`).send({});
    await exhaust(send);
    expect((await send()).status).toBe(429);
  });

  it('refresh tolera 200', async () => {
    let cookie = cookieOf(await register(app));
    await exhaust(async () => {
      const res = await refresh(app, cookie);
      cookie = cookieOf(res);
      return res;
    }, 200);
    const res = await refresh(app, cookie);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
    // La sesión sigue en pie: no se borra la cookie.
    expect(res.headers['set-cookie']).toBeUndefined();
  }, 30_000);

  // M2: la IP del colegio la comparten muchos; uno solo no puede dejar a otra sin salir ni renovar.
  const logout = (cookie?: string) => {
    const req = request(app).post('/api/v1/auth/logout');
    return cookie ? req.set('Cookie', cookie) : req;
  };

  it.each([
    ['sin cookie', undefined],
    ['con una cookie inventada', 'refresh_token=inventada'],
  ])('agotar el tope de logout %s no impide salir a quien trae su sesión', async (_name, junk) => {
    const hers = cookieOf(await register(app));
    await exhaust(() => logout(junk));
    expect((await logout(junk)).status).toBe(429);

    const res = await logout(hers);
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']![0]).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
    expect((await refresh(app, hers)).status).toBe(401);
  });

  it('con una cookie firmada, aunque ya revocada, logout corta en el pedido 201 de la cuenta', async () => {
    const stolen = cookieOf(await register(app));
    const hers = cookieOf(await login(app));
    await exhaust(() => logout(stolen), 200);

    const limited = await logout(stolen);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual(RATE_LIMITED);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.headers['set-cookie']).toBeUndefined();
    // El tope es de la cuenta, con cualquiera de sus cookies, y al cortar no cierra nada.
    expect((await logout(hers)).status).toBe(429);
    expect((await refresh(app, hers)).status).toBe(200);

    await getDb().execute(sql`update rate_limits set reset_at = now() - interval '1 second'`);
    expect((await logout(hers)).status).toBe(204);
  }, 60_000);

  it('otra cuenta que agota su tope de logout no gasta el de ella, en la misma IP', async () => {
    const hers = cookieOf(await register(app));
    const his = cookieOf(await register(app, { ...ana, email: 'berta@example.test' }));
    await exhaust(() => logout(his), 200);
    expect((await logout(his)).status).toBe(429);
    expect((await logout(hers)).status).toBe(204);
  }, 60_000);

  it('agotar el tope de refresh sin sesión no impide renovar a quien trae la suya', async () => {
    const hers = cookieOf(await register(app));
    await exhaust(() => refresh(app), 200);
    expect((await refresh(app)).status).toBe(429);
    expect((await refresh(app, hers)).status).toBe(200);
  }, 30_000);

  it('otra cuenta que agota su tope de refresh no gasta el de ella, en la misma IP', async () => {
    const hers = cookieOf(await register(app));
    const his = cookieOf(await register(app, { ...ana, email: 'berta@example.test' }));
    // Dentro de la tolerancia, repetir el mismo token no abre otra sesión.
    await exhaust(() => refresh(app, his), 200);
    expect((await refresh(app, his)).status).toBe(429);
    expect((await refresh(app, hers)).status).toBe(200);
  }, 30_000);

  it('en local no se puede esquivar cambiando X-Forwarded-For', async () => {
    // App nueva: la librería solo valida las cabeceras en el primer pedido de cada limitador.
    const local = testApp();
    let n = 0;
    const send = () => badLogin(local, `203.0.113.${++n}`);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await exhaust(send);
    expect((await send()).status).toBe(429);
    // La librería no tiene que escribir su aviso de X-Forwarded-For.
    expect(error).not.toHaveBeenCalled();
  });

  it('en Vercel cuenta por la IP que agrega el proxy', async () => {
    vi.stubEnv('VERCEL', '1');
    const vercel = testApp();
    // El cliente puede inventar entradas a la izquierda; la última la pone Vercel.
    let n = 0;
    await exhaust(() => badLogin(vercel, `198.51.100.${++n}, 203.0.113.1`));
    expect((await badLogin(vercel, '198.51.100.99, 203.0.113.1')).status).toBe(429);
    expect((await badLogin(vercel, '203.0.113.2')).status).toBe(401);
  });

  it('no limita GET /me', async () => {
    const token = (await register(app)).body.data.accessToken;
    await exhaust(() => getMe(app, token), 25);
  });
});

describe('contadores vencidos (guardan IPs)', () => {
  const expired = (n: number) =>
    getDb().execute(sql`
      insert into rate_limits (key, hits, reset_at)
      select 'auth:login:192.0.2.' || i, 1, now() - interval '1 second' from generate_series(1, ${n}) i
    `);
  const keys = async () =>
    (await getDb().execute<{ key: string }>(sql`select key from rate_limits order by key`)).rows.map(
      (row) => row.key,
    );
  const dead = async () => (await keys()).filter((key) => key.includes('192.0.2.')).length;
  /** Un pedido que abre una ventana nueva. */
  const newWindow = (path = 'logout') => request(app).post(`/api/v1/auth/${path}`).send({});

  it('se borran de a 100 cuando se abre una ventana, sin tocar los vigentes', async () => {
    await expired(150);
    await getDb().execute(sql`
      insert into rate_limits (key, hits, reset_at)
      values ('auth:vigente', 7, now() + interval '1 minute')
    `);

    expect((await newWindow()).status).toBe(204);
    expect(await dead()).toBe(50);
    expect((await newWindow('refresh')).status).toBe(401);
    expect(await dead()).toBe(0);
    expect(await keys()).toEqual([
      expect.stringMatching(/^auth:logout:/),
      expect.stringMatching(/^auth:refresh:/),
      'auth:vigente',
    ]);
  });

  it('no espera a un contador que otro pedido tiene tomado', async () => {
    await expired(3);
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select 1 from rate_limits where key = 'auth:login:192.0.2.1' for update`);
      expect((await newWindow()).status).toBe(204);
      expect(await dead()).toBe(1);
    });
  });

  it('si la limpieza falla, el pedido sigue, cuenta igual y el log lleva solo el evento', async () => {
    await expired(3);
    const pool = getDb().$client;
    const query = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    vi.spyOn(pool, 'query').mockImplementation(((...args: unknown[]) => {
      const [first] = args;
      const text = typeof first === 'string' ? first : (first as { text: string }).text;
      return text.includes('delete from rate_limits')
        ? Promise.reject(new Error('dato-privado 192.0.2.1'))
        : query(...args);
    }) as never);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect((await newWindow()).status).toBe(204);
    expect(error.mock.calls).toEqual([['{"event":"rate_limit.purge_failed"}']]);
    vi.restoreAllMocks();
    expect(await dead()).toBe(3);
    const { rows } = await getDb().execute(
      sql`select hits from rate_limits where key like 'auth:logout:%'`,
    );
    expect(rows).toEqual([{ hits: 1 }]);
  });

  it('con pedidos a la vez no falla ninguno y cuenta igual', async () => {
    await expired(500);
    const paths = ['logout', 'refresh', 'login', 'register', 'google', 'verify-email'];
    const results = await Promise.all([...paths, ...paths, ...paths].map((path) => newWindow(path)));
    for (const res of results) expect(res.status).toBeLessThan(500);
    const { rows } = await getDb().execute(
      sql`select hits from rate_limits where key like 'auth:logout:%'`,
    );
    expect(rows).toEqual([{ hits: 3 }]);
  });
});

describe('Origin, CORS y cabeceras', () => {
  const foreign = 'https://otro.example.test';

  it('rechaza un Origin desconocido sin cambiar nada', async () => {
    const res = await register(app).set('Origin', foreign);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: { code: 'FORBIDDEN_ORIGIN', message: 'Origen no permitido.', details: [] },
    });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBeUndefined();

    const session = await register(app);
    expect(session.status).toBe(201);
    const token = session.body.data.accessToken;
    const patch = await request(app)
      .patch('/api/v1/me')
      .set('Origin', foreign)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Intrusa' });
    expect(patch.status).toBe(403);
    expect((await getMe(app, token)).body.data.user.name).toBe(ana.name);

    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'null')
      .set('Cookie', cookieOf(session));
    expect(logout.status).toBe(403);
    expect((await refresh(app, cookieOf(session))).status).toBe(200);
  });

  it('no toma por propio el origen que el cliente arma con la cabecera Host', async () => {
    const res = await register(app).set('Host', 'evil.example').set('Origin', 'http://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await register(app)).status).toBe(201);
  });

  it('acepta el Origin de la lista, con credenciales', async () => {
    const res = await register(app).set('Origin', ORIGIN);
    expect(res.status).toBe(201);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('responde el preflight del origen de la lista', async () => {
    const res = await request(app)
      .options('/api/v1/me')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('manda las cabeceras de helmet y no-store también en los errores', async () => {
    for (const res of [await login(app), await request(app).get('/api/v1/me')]) {
      expect(res.status).toBe(401);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBeDefined();
    }
  });

  it('un cuerpo demasiado grande responde 413 sin crear la cuenta', async () => {
    const res = await register(app, { ...ana, extra: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect((await register(app)).status).toBe(201);
  });
});

describe('un byte nulo en un texto', () => {
  const INVALID_TEXT = {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'El texto tiene caracteres no permitidos.',
      details: [],
    },
  };

  it('responde 400 sin guardar ni registrar el valor', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await register(app, { ...ana, name: 'Ana\u0000Inventada' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID_TEXT);
    expect(res.headers['set-cookie']).toBeUndefined();

    const session = await register(app);
    expect(session.status).toBe(201);
    const token = session.body.data.accessToken;
    const patch = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Ana\u0000' });
    expect(patch.status).toBe(400);
    expect(patch.body).toEqual(INVALID_TEXT);
    expect((await getMe(app, token)).body.data.user.name).toBe(ana.name);
    expect(error).not.toHaveBeenCalled();
  });
});

describe('secretos en respuestas y logs', () => {
  it('ni las respuestas ni los logs llevan contraseñas, hashes ni tokens', async () => {
    const logs: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void logs.push(args.join(' ')));
    }
    let clock = new Date();
    const timed = testApp({ now: () => clock });
    const registered = await register(timed);
    const logged = await login(timed);
    const rotated = await refresh(timed, cookieOf(registered));
    clock = new Date(clock.getTime() + 60_000);
    const reused = await refresh(timed, cookieOf(registered));
    const duplicate = await register(timed);
    const wrong = await badLogin(timed);
    // Un fallo de la base: el error de Drizzle cita los parámetros.
    const broken = vi.spyOn(getDb().$client, 'query').mockImplementation(() => {
      throw new Error(`falló con ${PASSWORD} ${ana.email}`);
    });
    const failed = await login(timed);
    broken.mockRestore();
    expect(failed.status).toBe(500);

    const responses = [registered, logged, rotated, reused, duplicate, wrong, failed];
    const bodies = responses.map((res) => res.text).join('\n');
    const refreshTokens = [registered, logged, rotated].map((res) => cookieOf(res).split('=')[1]!);
    const accessTokens = [registered, logged, rotated].map((res) => res.body.data.accessToken);
    for (const secret of [PASSWORD, '$2b$', ...refreshTokens]) expect(bodies).not.toContain(secret);
    expect(logs.length).toBeGreaterThan(0);
    for (const secret of [PASSWORD, '$2b$', ana.email, ...refreshTokens, ...accessTokens]) {
      expect(logs.join('\n')).not.toContain(secret);
    }
  });
});
