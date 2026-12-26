import type { Express } from 'express';
import request, { type Response } from 'supertest';
import { createApp, type AppDeps } from '../../../app';
import type { Mailer, MailMessage } from '../mailer';

export const ORIGIN = 'http://localhost:5174';
export const PASSWORD = 'clave-inventada-1';

export const ana = { name: 'Ana Inventada', email: 'ana@example.test', password: PASSWORD };

/** Costo bajo de bcrypt: solo para que los tests sean rápidos. Los mails no salen a ningún lado. */
export const testApp = (deps: AppDeps = {}) =>
  createApp({
    passwordCost: 4,
    mailer: async () => {},
    google: null,
    // Sin la espera fija de "olvidé mi contraseña": su prueba la pone.
    forgotResponseMs: 0,
    ...deps,
  });

/** Mailer de prueba: guarda lo que se mandaría. */
export function mailbox() {
  const sent: MailMessage[] = [];
  const mailer: Mailer = async (message) => void sent.push(message);
  /** El token del último link mandado a esa dirección. */
  const tokenFor = (to = ana.email) => {
    const message = sent.findLast((each) => each.to === to);
    if (!message) throw new Error(`No se mandó ningún mail a ${to}`);
    return new URL(message.link).hash.replace('#token=', '');
  };
  return { sent, mailer, tokenFor };
}

export const post = (app: Express, path: string, body: object = {}) =>
  request(app).post(`/api/v1/auth/${path}`).send(body);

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
