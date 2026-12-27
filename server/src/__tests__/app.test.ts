import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';

describe('GET /api/v1/health', () => {
  it('responde 200 contra la base real', async () => {
    const res = await request(createApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok', db: 'up' } });
  });

  it('responde 503 si la base no contesta', async () => {
    const res = await request(createApp({ pingDb: async () => false })).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ data: { status: 'degraded', db: 'down' } });
  });
});

describe('errores en JSON', () => {
  const app = createApp();

  it('una ruta inexistente responde 404', async () => {
    const res = await request(app).get('/api/v1/nada');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso no encontrado.', details: [] },
    });
  });

  it('un cuerpo que no es JSON responde 400', async () => {
    const res = await request(app)
      .post('/api/v1/nada')
      .set('Content-Type', 'application/json')
      .send('{mal');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('un cuerpo de más de 100 kB responde 413', async () => {
    const res = await request(app)
      .post('/api/v1/nada')
      .send({ text: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('un error inesperado responde 500 sin filtrar el mensaje', async () => {
    const boom = createApp({
      pingDb: async () => {
        throw new Error('detalle-privado');
      },
    });
    const res = await request(boom).get('/api/v1/health');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.',
        details: [],
      },
    });
  });
});
