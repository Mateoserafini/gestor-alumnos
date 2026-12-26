import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app';
import { getDb } from '../../../config/db';
import { resetTables } from '../../../test/helpers';
import { PASSWORD, ana, cookieOf, getMe, login, register, testApp } from './http';

const app = testApp();

beforeEach(resetTables);
afterEach(() => vi.restoreAllMocks());

const publicAna = {
  id: expect.any(String),
  email: ana.email,
  name: ana.name,
  emailVerified: false,
  theme: 'light',
  accentColor: null,
};

const INVALID_CREDENTIALS = {
  error: { code: 'INVALID_CREDENTIALS', message: 'Email o contraseña incorrectos.', details: [] },
};

describe('POST /api/v1/auth/register', () => {
  it('crea la cuenta, devuelve usuario y access token, y deja el refresh solo en la cookie', async () => {
    const res = await register(app);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { user: publicAna, accessToken: expect.any(String) } });
    expect(cookieOf(res)).toMatch(/^refresh_token=.+/);
    expect(res.headers['cache-control']).toBe('no-store');
    const me = await getMe(app, res.body.data.accessToken);
    expect(me.body).toEqual({ data: { user: publicAna } });
  });

  it('normaliza el email y recorta el nombre', async () => {
    const res = await register(app, {
      ...ana,
      name: '  Ana Inventada  ',
      email: '  ANA@Example.TEST ',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toEqual(publicAna);
  });

  it('un email ya usado, con otras mayúsculas, responde 409 sin sesión ni cambios', async () => {
    await register(app);
    const res = await register(app, {
      name: 'Otra Persona',
      email: 'Ana@EXAMPLE.test',
      password: 'otra-clave-inventada',
    });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'Ya existe una cuenta con ese email.', details: [] },
    });
    expect(res.headers['set-cookie']).toBeUndefined();
    const original = await login(app);
    expect(original.body.data.user.name).toBe(ana.name);
  });

  it('dos registros simultáneos del mismo email: uno 201 y el otro 409', async () => {
    const results = await Promise.all([register(app), register(app)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['7 caracteres', 'a'.repeat(7)],
    ['73 bytes', 'a'.repeat(73)],
    ['37 caracteres de 2 bytes (74 bytes)', 'ñ'.repeat(37)],
  ])('rechaza una contraseña de %s sin crear la cuenta', async (_case, password) => {
    const res = await register(app, { ...ana, password });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/contraseña/i);
    expect(res.body.error.details[0].path).toEqual(['password']);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(password);
    expect((await register(app)).status).toBe(201);
  });

  it.each([
    ['8 caracteres', 'a'.repeat(8)],
    ['72 bytes', 'a'.repeat(72)],
    ['36 caracteres de 2 bytes (72 bytes)', 'ñ'.repeat(36)],
  ])('acepta una contraseña de %s', async (_case, password) => {
    expect((await register(app, { ...ana, password })).status).toBe(201);
    expect((await login(app, { email: ana.email, password })).status).toBe(200);
  });

  it.each([
    [{ name: '   ' }, 'Ingresá tu nombre.'],
    [{ name: 'a'.repeat(121) }, 'El nombre admite hasta 120 caracteres.'],
    [{ name: undefined }, 'Ingresá tu nombre.'],
    [{ email: 'no-es-un-email' }, 'Ingresá un email válido.'],
    [{ email: undefined }, 'Ingresá un email válido.'],
    [{ password: undefined }, 'Ingresá tu contraseña.'],
  ])('rechaza %o con un mensaje en español', async (over, message) => {
    const res = await register(app, { ...ana, ...over });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message });
  });

  it('sin costo inyectado, el hash usa costo 12', async () => {
    await register(createApp());
    const { rows } = await getDb().execute(sql`select password_hash from users`);
    expect(rows[0]!.password_hash).toMatch(/^\$2b\$12\$/);
  });
});

describe('POST /api/v1/auth/login', () => {
  it('entra con el email en cualquier forma', async () => {
    await register(app);
    const res = await login(app, { email: ' ANA@example.test ', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { user: publicAna, accessToken: expect.any(String) } });
    expect(cookieOf(res)).toMatch(/^refresh_token=.+/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('contraseña mala y email inexistente responden exactamente lo mismo', async () => {
    await register(app);
    const wrong = await login(app, { email: ana.email, password: 'no-es-la-clave' });
    const unknown = await login(app, { email: 'nadie@example.test', password: 'no-es-la-clave' });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID_CREDENTIALS);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(wrong.text).toBe(unknown.text);
  });

  it('con un email inexistente igual compara contra un hash del mismo costo', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    await login(app, { email: 'nadie@example.test', password: PASSWORD });
    expect(compare).toHaveBeenCalledTimes(1);
    const hash = compare.mock.calls[0]![1];
    expect(hash).toMatch(/^\$2b\$04\$/);
    // Con otra longitud bcrypt devuelve false sin trabajar.
    expect(hash).toHaveLength(60);
  });

  it('rechaza más de 72 bytes aunque los primeros 72 coincidan', async () => {
    await register(app, { ...ana, password: 'a'.repeat(72) });
    const res = await login(app, { email: ana.email, password: 'a'.repeat(73) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('sin cuerpo responde 400 en español', async () => {
    const res = await login(app, {});
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Ingresá un email válido.');
  });
});
