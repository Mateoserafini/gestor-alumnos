import { authResponseSchema } from '@gestora/shared/auth';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { deferred, failure, fakeApi, json, noSession, session } from '../../../test/fakeApi';
import { ApiRequestError, createApiClient, type SessionEvent } from '../client';

const thingSchema = z.object({ data: z.object({ name: z.string() }) });
const thing = () => json(200, { data: { name: 'Carpeta', secret: 'no' } });
const unauthorized = () => failure(401, 'UNAUTHORIZED', 'Iniciá sesión.');

/** Exige el token vigente, como la API. */
const guarded = (token: string) => (init: RequestInit) =>
  new Headers(init.headers).get('Authorization') === `Bearer ${token}` ? thing() : unauthorized();

function setup(routes: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi(routes);
  const api = createApiClient(fake.fetch);
  const events: SessionEvent[] = [];
  api.subscribe((event) => events.push(event));
  return { ...fake, api, events };
}

const signIn = (api: ReturnType<typeof createApiClient>) =>
  api.signIn('/auth/login', { email: 'ana@example.com', password: 'secreta-123' });

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => Promise.reject(new Error('se esperaba un error')),
    (error: ApiRequestError) => error,
  );

describe('cliente HTTP', () => {
  it('devuelve solo lo que el esquema declara', async () => {
    const { api } = setup({ '/thing': thing });
    await expect(api.request('/thing', thingSchema)).resolves.toEqual({
      data: { name: 'Carpeta' },
    });
  });

  it('manda el cuerpo como JSON', async () => {
    const { api, calls } = setup({ '/thing': thing });
    await api.request('/thing', thingSchema, { method: 'POST', body: { name: 'x' } });
    const [, init] = calls('/thing')[0]!;
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"x"}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('una respuesta que no cumple el esquema es un error genérico, sin datos crudos', async () => {
    const { api } = setup({ '/thing': () => json(200, { data: { name: 7, note: 'privado' } }) });
    const error = await rejection(api.request('/thing', thingSchema));
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error.code).toBe('BAD_RESPONSE');
    expect(error.message).toBe('Algo salió mal. Probá de nuevo.');
    expect(JSON.stringify({ ...error })).not.toContain('privado');
  });

  it('lee el sobre de error de la API, con su detalle', async () => {
    const details = [{ path: ['email'], message: 'Ingresá un email válido.' }];
    const { api } = setup({
      '/thing': () => failure(400, 'VALIDATION_ERROR', 'Ingresá un email válido.', details),
    });
    const error = await rejection(api.request('/thing', thingSchema));
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Ingresá un email válido.',
      details,
    });
  });

  it('un error sin ese sobre muestra un mensaje genérico', async () => {
    const { api } = setup({ '/thing': () => new Response('<html>502</html>', { status: 502 }) });
    const error = await rejection(api.request('/thing', thingSchema));
    expect(error).toMatchObject({ status: 502, message: 'Algo salió mal. Probá de nuevo.' });
  });

  it('en un 429 conserva la espera de Retry-After', async () => {
    const { api } = setup({
      '/thing': () =>
        failure(429, 'RATE_LIMITED', 'Demasiados intentos.', [], { 'Retry-After': '90' }),
    });
    await expect(rejection(api.request('/thing', thingSchema))).resolves.toMatchObject({
      status: 429,
      retryAfter: 90,
    });
  });

  it('una falla de red es un error con mensaje en español', async () => {
    const { api } = setup({ '/thing': () => Promise.reject(new TypeError('Failed to fetch')) });
    await expect(rejection(api.request('/thing', thingSchema))).resolves.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'No se pudo conectar. Revisá tu conexión y probá de nuevo.',
    });
  });

  it('guarda el access token solo en memoria y lo manda como Bearer', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { api, calls, events } = setup({
      '/auth/login': () => session(),
      '/thing': guarded('access-1'),
    });
    await signIn(api);
    await api.request('/thing', thingSchema);
    expect(calls('/thing')).toHaveLength(1);
    expect(events).toMatchObject([{ type: 'session', user: { email: 'ana@example.com' } }]);
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('ante UNAUTHORIZED renueva una sola vez para todos y reintenta cada pedido', async () => {
    const { api, calls } = setup({
      '/auth/login': () => session({}, 'vencido'),
      '/auth/refresh': () => session({}, 'access-2'),
      '/thing': guarded('access-2'),
    });
    await signIn(api);
    await Promise.all([api.request('/thing', thingSchema), api.request('/thing', thingSchema)]);
    expect(calls('/auth/refresh')).toHaveLength(1);
    expect(calls('/thing')).toHaveLength(4);
  });

  it('un 401 que llega tarde reintenta con el token nuevo, sin renovar otra vez', async () => {
    const late = deferred<Response>();
    let first = true;
    const { api, calls } = setup({
      '/auth/login': () => session({}, 'vencido'),
      '/auth/refresh': () => session({}, 'access-2'),
      '/thing': guarded('access-2'),
      '/slow': (init) => {
        if (first) {
          first = false;
          return late.promise;
        }
        return guarded('access-2')(init);
      },
    });
    await signIn(api);
    const slow = api.request('/slow', thingSchema);
    await api.request('/thing', thingSchema);
    late.resolve(unauthorized());
    await slow;
    expect(calls('/auth/refresh')).toHaveLength(1);
  });

  it('reintenta una sola vez', async () => {
    const { api, calls } = setup({
      '/auth/login': () => session(),
      '/auth/refresh': () => session({}, 'access-2'),
      '/thing': unauthorized,
    });
    await signIn(api);
    await expect(rejection(api.request('/thing', thingSchema))).resolves.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(calls('/thing')).toHaveLength(2);
    expect(calls('/auth/refresh')).toHaveLength(1);
  });

  it('un 401 del ingreso no intenta renovar', async () => {
    const { api, calls } = setup({
      '/auth/login': () => failure(401, 'INVALID_CREDENTIALS', 'Email o contraseña incorrectos.'),
    });
    await expect(rejection(signIn(api))).resolves.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls('/auth/refresh')).toHaveLength(0);
  });

  it('INVALID_SESSION al renovar termina la sesión', async () => {
    const { api, events } = setup({
      '/auth/login': () => session(),
      '/auth/refresh': noSession,
      '/thing': unauthorized,
    });
    await signIn(api);
    await expect(rejection(api.request('/thing', thingSchema))).resolves.toMatchObject({
      code: 'INVALID_SESSION',
    });
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'expired' });
  });

  it.each([
    ['429', () => failure(429, 'RATE_LIMITED')],
    ['503', () => failure(503, 'INTERNAL_ERROR')],
    ['sin red', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s al renovar no cierra la sesión y permite reintentar', async (_name, refresh) => {
    const { api, handlers, events } = setup({
      '/auth/login': () => session({}, 'vencido'),
      '/auth/refresh': refresh,
      '/thing': guarded('access-2'),
    });
    await signIn(api);
    await rejection(api.request('/thing', thingSchema));
    expect(events.map((event) => event.type)).toEqual(['session']);

    handlers['/auth/refresh'] = () => session({}, 'access-2');
    await expect(api.request('/thing', thingSchema)).resolves.toBeDefined();
  });

  it('cerrar sesión avisa y descarta el token', async () => {
    const { api, calls, events } = setup({ '/auth/login': () => session(), '/thing': thing });
    await signIn(api);
    await api.signOut();
    expect(calls('/auth/logout')[0]![1]?.method).toBe('POST');
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'logout' });
    await api.request('/thing', thingSchema);
    expect(new Headers(calls('/thing')[0]![1]?.headers).has('Authorization')).toBe(false);
  });

  it('si el server no cierra la sesión, sigue abierta', async () => {
    const { api, events } = setup({
      '/auth/login': () => session(),
      '/auth/logout': () => failure(500, 'INTERNAL_ERROR'),
      '/thing': guarded('access-1'),
    });
    await signIn(api);
    await expect(rejection(api.signOut())).resolves.toMatchObject({ status: 500 });
    expect(events.map((event) => event.type)).toEqual(['session']);
    await expect(api.request('/thing', thingSchema)).resolves.toBeDefined();
  });

  it('cerrar en todos los dispositivos manda el token sin cuerpo y termina la sesión', async () => {
    const { api, calls, events } = setup({
      '/auth/login': () => session(),
      '/auth/logout-all': () => json(204),
    });
    await signIn(api);
    await api.signOutEverywhere();
    const [, init] = calls('/auth/logout-all')[0]!;
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access-1');
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'logout' });
  });

  it('cerrar en todos los dispositivos renueva un token vencido y reintenta', async () => {
    const { api, calls, events } = setup({
      '/auth/login': () => session({}, 'vencido'),
      '/auth/refresh': () => session({}, 'access-2'),
      '/auth/logout-all': (init) =>
        new Headers(init.headers).get('Authorization') === 'Bearer access-2'
          ? json(204)
          : unauthorized(),
    });
    await signIn(api);
    await api.signOutEverywhere();
    expect(calls('/auth/logout-all')).toHaveLength(2);
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'logout' });
  });

  it.each([
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
  ])('si cerrar en todos responde %i, la sesión sigue abierta', async (status, code) => {
    const { api, events } = setup({
      '/auth/login': () => session(),
      '/auth/logout-all': () => failure(status, code),
      '/thing': guarded('access-1'),
    });
    await signIn(api);
    await expect(rejection(api.signOutEverywhere())).resolves.toMatchObject({ status });
    expect(events.map((event) => event.type)).toEqual(['session']);
    await expect(api.request('/thing', thingSchema)).resolves.toBeDefined();
  });

  const BEA = { id: '9b2d6c10-1f55-4c8e-8a2e-0d7c4b5a6e22', name: 'Bea Inventada' };

  it('si al renovar aparece otra cuenta, el pedido de la anterior no se reintenta', async () => {
    const { api, calls } = setup({
      '/auth/login': () => session(),
      '/auth/refresh': () => session(BEA, 'access-bea'),
      '/thing': guarded('access-bea'),
    });
    await signIn(api);
    await expect(rejection(api.request('/thing', thingSchema))).resolves.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(calls('/thing')).toHaveLength(1);
  });

  it('un pedido que contesta 401 después del cambio de cuenta no se reintenta', async () => {
    const slow = deferred<Response>();
    const { api, calls } = setup({
      '/auth/login': () => session(),
      '/auth/refresh': () => session(BEA, 'access-bea'),
      '/thing': () => slow.promise,
    });
    await signIn(api);
    const pending = rejection(api.request('/thing', thingSchema, { method: 'PATCH', body: {} }));
    await api.refresh();
    slow.resolve(unauthorized());
    await expect(pending).resolves.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(calls('/thing')).toHaveLength(1);
  });

  it('cerrar sesión espera la renovación en curso', async () => {
    const pending = deferred<Response>();
    const { api, calls } = setup({ '/auth/refresh': () => pending.promise });
    const refreshing = api.refresh();
    const signingOut = api.signOut();
    await Promise.resolve();
    expect(calls('/auth/logout')).toHaveLength(0);
    pending.resolve(session());
    await Promise.all([refreshing, signingOut]);
    expect(calls('/auth/logout')).toHaveLength(1);
  });

  it('cerrar en todos los dispositivos espera la renovación en curso', async () => {
    const pending = deferred<Response>();
    const { api, calls } = setup({
      '/auth/refresh': () => pending.promise,
      '/auth/logout-all': () => json(204),
    });
    const refreshing = api.refresh();
    const signingOut = api.signOutEverywhere();
    await Promise.resolve();
    expect(calls('/auth/logout-all')).toHaveLength(0);
    pending.resolve(session());
    await Promise.all([refreshing, signingOut]);
    expect(calls('/auth/logout-all')).toHaveLength(1);
  });

  it('una renovación que llega después de terminada la sesión no la revive', async () => {
    const pending = deferred<Response>();
    const { api, events } = setup({ '/auth/refresh': () => pending.promise });
    const refreshing = api.refresh();
    api.endSession('logout');
    pending.resolve(session());
    await rejection(refreshing);
    expect(events.map((event) => event.type)).toEqual(['ended']);
  });

  it('refresh valida la respuesta con el esquema compartido', async () => {
    const { api } = setup({ '/auth/refresh': () => session() });
    const data = await api.refresh();
    expect(authResponseSchema.safeParse(data).success).toBe(true);
  });
});
