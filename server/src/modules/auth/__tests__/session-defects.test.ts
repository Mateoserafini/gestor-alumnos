import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTables } from '../../../test/helpers';
import { ana, cookieOf, getMe, login, refresh, register, testApp } from './http';

/** Las carreras no fallan siempre: se repiten. */
const TRIALS = 30;

let clock: Date;
const app = testApp({ now: () => clock });
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

async function reset() {
  clock = new Date();
  await resetTables();
}

beforeEach(async () => {
  await reset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const logout = (cookie: string) => request(app).post('/api/v1/auth/logout').set('Cookie', cookie);

async function statusesOf(cookies: string[]) {
  const statuses = [];
  for (const cookie of cookies) statuses.push((await refresh(app, cookie)).status);
  return statuses;
}

/** T0 rotado a T1. */
async function rotatedSession() {
  const t0 = cookieOf(await register(app));
  const t1 = cookieOf(await refresh(app, t0));
  return { t0, t1 };
}

describe('refresh a la par de la detección de reuso', () => {
  it(`no deja ningún token vivo (${TRIALS} intentos)`, async () => {
    let survivors = 0;
    for (let trial = 0; trial < TRIALS; trial++) {
      await reset();
      const { t0, t1 } = await rotatedSession();
      const otherDevice = cookieOf(await login(app));
      advance(60_000);

      const [reused, current] = await Promise.all([refresh(app, t0), refresh(app, t1)]);
      expect(reused.status).toBe(401);
      const issued = current.status === 200 ? [cookieOf(current)] : [];
      const statuses = await statusesOf([...issued, t1, otherDevice]);
      survivors += statuses.filter((status) => status !== 401).length;
    }
    expect(survivors).toBe(0);
  }, 60_000);
});

describe('repetir un token rotado dentro de la tolerancia', () => {
  it('en serie devuelve siempre el mismo sucesor, aun 29 s después', async () => {
    const { t0, t1 } = await rotatedSession();
    for (let i = 0; i < 10; i++) {
      advance(i === 9 ? 20_000 : 1000);
      const res = await refresh(app, t0);
      expect(res.status).toBe(200);
      expect(cookieOf(res)).toBe(t1);
      expect((await getMe(app, res.body.data.accessToken)).status).toBe(200);
    }
    expect((await refresh(app, t1)).status).toBe(200);
    // Repetir no estira la tolerancia.
    advance(1000);
    expect((await refresh(app, t0)).status).toBe(401);
  });

  it(`en paralelo, desde el token sin rotar, sale un solo sucesor (${TRIALS} intentos)`, async () => {
    for (let trial = 0; trial < TRIALS; trial++) {
      await reset();
      const t0 = cookieOf(await register(app));
      const results = await Promise.all(Array.from({ length: 5 }, () => refresh(app, t0)));
      expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200, 200]);
      const successors = [...new Set(results.map(cookieOf))];
      expect(successors).toHaveLength(1);
      expect((await refresh(app, successors[0])).status).toBe(200);
    }
  }, 60_000);

  it('si el sucesor ya se rotó, da acceso sin tocar la cookie ni abrir otra rama', async () => {
    const { t0, t1 } = await rotatedSession();
    const t2 = cookieOf(await refresh(app, t1));
    for (let i = 0; i < 3; i++) {
      const res = await refresh(app, t0);
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe(ana.email);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await getMe(app, res.body.data.accessToken)).status).toBe(200);
    }
    expect(cookieOf(await refresh(app, t1))).toBe(t2);
    expect((await refresh(app, t2)).status).toBe(200);
  });
});

describe('logout cierra toda la sesión, no solo el token presentado', () => {
  it('con un token ya rotado mata a sus sucesores y deja los otros dispositivos', async () => {
    const { t0, t1 } = await rotatedSession();
    const t2 = cookieOf(await refresh(app, t1));
    const otherDevice = cookieOf(await login(app));

    expect((await logout(t0)).status).toBe(204);

    expect(await statusesOf([t0, t1, t2])).toEqual([401, 401, 401]);
    expect((await refresh(app, otherDevice)).status).toBe(200);
  });

  it(`a la par de un refresh no deja ningún token vivo (${TRIALS} intentos)`, async () => {
    let survivors = 0;
    for (let trial = 0; trial < TRIALS; trial++) {
      await reset();
      const { t1 } = await rotatedSession();
      // El logout sale un poco después, cada vez distinto, para caer en medio de la rotación.
      const later = new Promise((resolve) => setTimeout(resolve, trial % 15));
      const [out, current] = await Promise.all([later.then(() => logout(t1)), refresh(app, t1)]);
      expect(out.status).toBe(204);
      const issued = current.status === 200 ? [cookieOf(current)] : [];
      const statuses = await statusesOf([...issued, t1]);
      survivors += statuses.filter((status) => status !== 401).length;
    }
    expect(survivors).toBe(0);
  }, 60_000);
});
