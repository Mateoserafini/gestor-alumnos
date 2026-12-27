import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../../middleware/error-handler';
import { endpoint } from '../endpoint';

afterEach(() => vi.restoreAllMocks());

const response = z.object({
  data: z.object({ items: z.array(z.object({ name: z.string() })) }),
});

/** Una app mínima cuyo único endpoint devuelve lo que se le pase. */
function appReturning(value: () => unknown) {
  const app = express();
  app.get(
    '/things/:thingId',
    endpoint(
      { params: { thingId: { schema: z.string(), error: () => new Error('nunca') } }, response },
      () => value() as z.input<typeof response>,
    ),
  );
  app.use(errorHandler);
  return app;
}

const INTERNAL = {
  error: { code: 'INTERNAL_ERROR', message: 'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.', details: [] },
};

describe('endpoint', () => {
  it('saca los campos que el esquema no nombra', async () => {
    const app = appReturning(() => ({
      data: { items: [{ name: 'uno', passwordHash: 'secreto' }], userId: 'x' },
      debug: true,
    }));
    const res = await request(app).get('/things/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { items: [{ name: 'uno' }] } });
  });

  it('si no cumple el esquema responde 500 y registra ruta y campos, nunca valores', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = appReturning(() => ({
      data: { items: [{ name: 'uno' }, { name: { apellido: 'Nombrefalso' } }] },
    }));
    const res = await request(app).get('/things/valor-privado');
    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    expect(JSON.parse(line)).toEqual({
      event: 'http.invalid_response',
      route: 'GET /things/:thingId',
      fields: ['data.items.1.name'],
    });
    expect(line).not.toMatch(/Nombrefalso|valor-privado/);
  });

  it('un ZodError que no es de lo que entró es una falla del server, sin detalles', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = appReturning(() => z.object({ columnaInterna: z.string() }).parse({}));
    const res = await request(app).get('/things/1');
    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL);
  });
});
