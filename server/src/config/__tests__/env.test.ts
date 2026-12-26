import { describe, expect, it } from 'vitest';
import { parseEnv } from '../env';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://app:secret@db.example.test:5432/app',
  CORS_ALLOWED_ORIGINS: 'https://app.example.test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'r'.repeat(32),
};

const REQUIRED = [
  'DATABASE_URL',
  'CORS_ALLOWED_ORIGINS',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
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
