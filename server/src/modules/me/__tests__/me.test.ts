import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTeacher, resetTables } from '../../../test/helpers';
import { ana, getMe, register, testApp } from '../../auth/__tests__/http';

const app = testApp();

beforeEach(resetTables);

async function signIn(body: object = ana) {
  const res = await register(app, body);
  return { token: res.body.data.accessToken as string, user: res.body.data.user };
}

const patchMe = (token: string, body: object) =>
  request(app).patch('/api/v1/me').set('Authorization', `Bearer ${token}`).send(body);

describe('GET /api/v1/me', () => {
  it('devuelve el perfil sin caché', async () => {
    const { token, user } = await signIn();
    const res = await getMe(app, token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { user } });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('createTeacher (helper para los demás módulos)', () => {
  it('cada llamada devuelve otra profesora con un token que sirve', async () => {
    const first = await createTeacher();
    const second = await createTeacher();
    expect(second.user.id).not.toBe(first.user.id);
    expect((await getMe(app, first.token)).body).toEqual({ data: { user: first.user } });
  });
});

describe('PATCH /api/v1/me', () => {
  it('cambia nombre, tema y color principal, y vuelve al color de la app con null', async () => {
    const { token, user } = await signIn();
    const res = await patchMe(token, {
      name: ' Ana Ficticia ',
      theme: 'dark',
      accentColor: '#336699',
    });
    const changed = { ...user, name: 'Ana Ficticia', theme: 'dark', accentColor: '#336699' };
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { user: changed } });
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await getMe(app, token)).body.data.user).toEqual(changed);

    const reset = await patchMe(token, { accentColor: null });
    expect(reset.body.data.user).toEqual({ ...changed, accentColor: null });
  });

  it.each([
    [{ name: '  ' }, 'Ingresá tu nombre.'],
    [{ theme: 'blue' }, 'Elegí un tema válido.'],
    [{ accentColor: 'rojo' }, 'El color tiene que ser del tipo #RRGGBB.'],
  ])('rechaza %o sin cambiar nada', async (body, message) => {
    const { token, user } = await signIn();
    const res = await patchMe(token, { theme: 'dark', ...body });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message });
    expect((await getMe(app, token)).body.data.user).toEqual(user);
  });

  it('solo cambia la cuenta del token e ignora id y email del pedido', async () => {
    const first = await signIn();
    const second = await signIn({
      name: 'Berta Inventada',
      email: 'berta@example.test',
      password: 'clave-inventada-2',
    });
    const res = await patchMe(first.token, {
      id: second.user.id,
      userId: second.user.id,
      email: 'otra@example.test',
      name: 'Ana Ficticia',
    });
    expect(res.body.data.user).toEqual({ ...first.user, name: 'Ana Ficticia' });
    expect((await getMe(app, second.token)).body.data.user).toEqual(second.user);
  });

  it('sin token responde 401', async () => {
    const res = await request(app).patch('/api/v1/me').send({ name: 'Nadie' });
    expect(res.status).toBe(401);
  });
});
