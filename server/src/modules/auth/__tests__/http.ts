import type { Express } from 'express';
import request, { type Response } from 'supertest';
import { createApp, type AppDeps } from '../../../app';

export const ORIGIN = 'http://localhost:5174';
export const PASSWORD = 'clave-inventada-1';

export const ana = { name: 'Ana Inventada', email: 'ana@example.test', password: PASSWORD };

/** Costo bajo de bcrypt: solo para que los tests sean rápidos. */
export const testApp = (deps: AppDeps = {}) => createApp({ passwordCost: 4, ...deps });

export const register = (app: Express, body: object = ana) =>
  request(app).post('/api/v1/auth/register').send(body);

export const login = (app: Express, body: object = { email: ana.email, password: PASSWORD }) =>
  request(app).post('/api/v1/auth/login').send(body);

export function setCookie(res: Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.find((value) => value.startsWith('refresh_token=')) ?? '';
}

/** El par `refresh_token=…` listo para mandar en `Cookie`. */
export const cookieOf = (res: Response): string => setCookie(res).split(';')[0]!;

export const refresh = (app: Express, cookie?: string) => {
  const req = request(app).post('/api/v1/auth/refresh');
  return cookie ? req.set('Cookie', cookie) : req;
};

export const getMe = (app: Express, token: string) =>
  request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
