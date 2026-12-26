import { describe, expect, it } from 'vitest';
import { isProduction, parseEnv } from '../env';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://app:secret@db.example.test:5432/app',
  CORS_ALLOWED_ORIGINS: 'https://app.example.test',
  APP_URL: 'https://app.example.test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'r'.repeat(32),
};

const REQUIRED = [
  'DATABASE_URL',
  'CORS_ALLOWED_ORIGINS',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'APP_URL',
] as const;

describe('parseEnv fuera de producción', () => {
  it('sin ninguna variable usa los valores locales', () => {
    expect(parseEnv({})).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      DATABASE_URL: 'postgres://gestora:gestora@localhost:5434/gestor_dev',
      CORS_ALLOWED_ORIGINS: ['http://localhost:5174'],
    });
    expect(parseEnv({}).JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(parseEnv({}).JWT_REFRESH_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it('una variable definida gana sobre el valor local', () => {
    expect(parseEnv({ PORT: '4000' }).PORT).toBe(4000);
  });
});

describe('parseEnv en producción', () => {
  it('con todo definido arranca', () => {
    expect(parseEnv(production)).toMatchObject({
      DATABASE_URL: production.DATABASE_URL,
      CORS_ALLOWED_ORIGINS: ['https://app.example.test'],
    });
  });

  it.each(REQUIRED)('sin %s falla y la nombra', (name) => {
    expect(() => parseEnv({ ...production, [name]: undefined })).toThrow(name);
    expect(() => parseEnv({ ...production, [name]: '' })).toThrow(name);
  });

  it.each(REQUIRED)('en Vercel sin NODE_ENV tampoco usa el valor local de %s', (name) => {
    const source = { ...production, NODE_ENV: undefined, VERCEL: '1', [name]: undefined };
    expect(() => parseEnv(source)).toThrow(name);
  });

  it('el error no repite los valores', () => {
    expect(() => parseEnv({ ...production, JWT_ACCESS_SECRET: 'corto-y-privado' })).toThrow(
      /^Invalid environment variables: JWT_ACCESS_SECRET$/,
    );
  });
});

describe('producción', () => {
  it.each([
    [{ NODE_ENV: 'production' }, true],
    [{ VERCEL: '1' }, true],
    [{ NODE_ENV: 'development', VERCEL: '1' }, true],
    [{ NODE_ENV: 'development' }, false],
    [{}, false],
  ])('%o → %s', (source, expected) => {
    expect(isProduction(source)).toBe(expected);
  });
});

describe('mails, Google y APP_URL', () => {
  it('en local los links apuntan al client y los servicios externos son opcionales', () => {
    const env = parseEnv({});
    expect(env.APP_URL).toBe('http://localhost:5174');
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.MAIL_FROM).toBeUndefined();
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('en producción arranca sin ellos, y los toma si están', () => {
    expect(parseEnv(production).RESEND_API_KEY).toBeUndefined();
    const full = {
      RESEND_API_KEY: 're_clave',
      MAIL_FROM: 'Gestora de Alumnos <no-reply@example.test>',
      GOOGLE_CLIENT_ID: 'algo.apps.googleusercontent.com',
    };
    expect(parseEnv({ ...production, ...full })).toMatchObject(full);
  });

  it('APP_URL queda como origen, sin barra final', () => {
    expect(parseEnv({ ...production, APP_URL: 'https://app.example.test/' }).APP_URL).toBe(
      'https://app.example.test',
    );
  });

  it.each([
    'app.example.test',
    'javascript:alert(1)',
    '//evil.example.test',
    'https://app.example.test/otra',
    'https://app.example.test?next=https://evil.example.test',
    'https://app.example.test#x',
    'https://usuario:clave@app.example.test',
    'https://app.example.test@evil.example.test',
  ])('APP_URL %s no se admite', (APP_URL) => {
    expect(() => parseEnv({ ...production, APP_URL })).toThrow(/APP_URL/);
  });

  it('en producción APP_URL tiene que ser https', () => {
    expect(() => parseEnv({ ...production, APP_URL: 'http://app.example.test' })).toThrow(
      /APP_URL/,
    );
    expect(parseEnv({ APP_URL: 'http://localhost:5274' }).APP_URL).toBe('http://localhost:5274');
  });
});
