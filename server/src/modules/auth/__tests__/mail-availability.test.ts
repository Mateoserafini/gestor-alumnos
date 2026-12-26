import { sql } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../../config/db';
import { createTeacher, resetTables } from '../../../test/helpers';
import { ana, login, post, register, testApp } from './http';

const app = testApp({ mailer: null });

beforeEach(resetTables);

const unavailable = (message: string) => ({
  error: { code: 'SERVICE_UNAVAILABLE', message, details: [] },
});
const RESET = unavailable('La recuperación de contraseña todavía no está disponible.');

describe('sin servicio de mails', () => {
  it('la configuración lo dice', async () => {
    const res = await request(app).get('/api/v1/auth/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { register: false, passwordReset: false, google: null } });
  });

  it('con mails, ofrece registro y recuperación', async () => {
    const res = await request(testApp()).get('/api/v1/auth/config');
    expect(res.body).toEqual({ data: { register: true, passwordReset: true, google: null } });
  });

  it('no crea cuentas que no se podrían verificar', async () => {
    const res = await register(app);
    expect(res.status).toBe(503);
    expect(res.body).toEqual(
      unavailable('Crear una cuenta con email todavía no está disponible.'),
    );
    expect(res.headers['set-cookie']).toBeUndefined();
    const { rows } = await getDb().execute(sql`select 1 from users`);
    expect(rows).toEqual([]);
  });

  it('la recuperación responde 503, exista o no la cuenta', async () => {
    await createTeacher();
    for (const [path, body] of [
      ['forgot-password', { email: ana.email }],
      ['reset-password', { token: 'algo', password: 'clave-inventada-9' }],
    ] as const) {
      const res = await post(app, path, body);
      expect(res.status).toBe(503);
      expect(res.body).toEqual(RESET);
    }
  });

  it('el reenvío responde 503', async () => {
    const { token } = await createTeacher({ verified: false });
    const res = await post(app, 'resend-verification').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(503);
    expect(res.body).toEqual(unavailable('El envío de mails todavía no está disponible.'));
  });

  it('las cuentas que ya existen siguen entrando', async () => {
    const { user } = await createTeacher();
    const res = await login(app, { email: user.email, password: 'clave-inventada-1' });
    expect(res.status).toBe(200);
  });

  it.each(['config', 'register'])('%s también tiene tope por IP', async (route) => {
    const send = () =>
      route === 'config' ? request(app).get('/api/v1/auth/config') : post(app, route);
    const max = route === 'config' ? 200 : 20;
    for (let i = 0; i < max; i++) expect((await send()).status).not.toBe(429);
    expect((await send()).status).toBe(429);
  }, 30_000);
});
