import { vi } from 'vitest';

export const TEACHER = {
  id: '3f8a1c52-0d4e-4b7a-9a31-6f2f5f0c9b11',
  email: 'ana@example.com',
  name: 'Ana Inventada',
  emailVerified: true,
  theme: 'light' as const,
  accentColor: null as string | null,
};

export function json(status: number, body?: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
}

export const session = (user: Partial<typeof TEACHER> = {}, accessToken = 'access-1') =>
  json(200, { data: { user: { ...TEACHER, ...user }, accessToken } });

export const failure = (
  status: number,
  code: string,
  message = 'Falló.',
  details: unknown[] = [],
  headers: Record<string, string> = {},
) => json(status, { error: { code, message, details } }, headers);

export const noSession = () => failure(401, 'INVALID_SESSION', 'La sesión expiró.');

export const authConfig = (over: object = {}) =>
  json(200, { data: { register: true, passwordReset: true, google: null, ...over } });

type Handler = (init: RequestInit) => Response | Promise<Response>;

/** `fetch` falso: una respuesta por ruta (relativa a /api/v1), que cada prueba puede pisar. */
export function fakeApi(routes: Record<string, Handler> = {}) {
  const handlers: Record<string, Handler> = {
    '/auth/refresh': noSession,
    '/auth/logout': () => json(204),
    // El ingreso y el registro preguntan qué hay disponible: por defecto, mails y sin Google.
    '/auth/config': () => authConfig(),
    // El panel pide los cursos apenas hay sesión: por defecto, ninguno.
    '/courses': () => json(200, { data: { courses: [] } }),
    // Se relee al volver a la ventana.
    '/me': () => json(200, { data: { user: TEACHER } }),
    ...routes,
  };
  const fetch = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace(/^\/api\/v1/, '');
    const handler = handlers[path];
    if (!handler) throw new Error(`Sin respuesta falsa para ${path}`);
    return handler(init);
  });
  const calls = (path: string) =>
    fetch.mock.calls.filter(([url]) => String(url) === `/api/v1${path}`);
  return { fetch, handlers, calls };
}

/** Promesa que la prueba resuelve cuando quiere. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
