import { describe, expect, it } from 'vitest';
import { authResponseSchema, publicUserSchema, userResponseSchema } from '../index';

const user = {
  id: '3f0c2a4e-9b1d-4c7a-8e25-6a1b2c3d4e5f',
  email: 'ana@example.test',
  name: 'Ana Inventada',
  emailVerified: true,
  theme: 'light',
  accentColor: null,
};

describe('esquemas de respuesta', () => {
  it('dejan pasar solo los campos que usa el client', () => {
    const leaky = { ...user, passwordHash: 'hash', googleId: 'sub' };
    expect(publicUserSchema.parse(leaky)).toEqual(user);
    expect(userResponseSchema.parse({ data: { user: leaky }, extra: 1 })).toEqual({
      data: { user },
    });
    expect(
      authResponseSchema.parse({ data: { user: leaky, accessToken: 'token', refreshToken: 'x' } }),
    ).toEqual({ data: { user, accessToken: 'token' } });
  });

  it.each([{ id: undefined }, { email: 1 }, { theme: 'blue' }, { accentColor: undefined }])(
    'rechazan un usuario con %o',
    (over) => {
      expect(publicUserSchema.safeParse({ ...user, ...over }).success).toBe(false);
    },
  );

  it('el vencimiento viaja solo en las cuentas demo', () => {
    const demo = { ...user, demoExpiresAt: '2027-03-02T17:30:00.000Z' };
    expect(publicUserSchema.parse(demo)).toEqual(demo);
    expect(publicUserSchema.safeParse({ ...user, demoExpiresAt: 'mañana' }).success).toBe(false);
  });

  it('rechazan una sesión sin access token', () => {
    expect(authResponseSchema.safeParse({ data: { user } }).success).toBe(false);
  });
});
