import { describe, expect, it } from 'vitest';
import {
  authConfigResponseSchema,
  forgotPasswordInputSchema,
  googleSignInInputSchema,
  publicUserSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
} from '../index';

const messageOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('entradas de mails y Google', () => {
  it('el email de recuperación se normaliza igual que en el ingreso', () => {
    expect(forgotPasswordInputSchema.parse({ email: '  ANA@Example.TEST ' })).toEqual({
      email: 'ana@example.test',
    });
    for (const email of ['no-es', 'ana@example.test\nBcc: otra@example.test', undefined]) {
      expect(messageOf(forgotPasswordInputSchema.safeParse({ email }))).toBe(
        'Ingresá un email válido.',
      );
    }
  });

  it('la contraseña nueva sigue las reglas del registro', () => {
    const check = (password: string) =>
      resetPasswordInputSchema.safeParse({ token: 'algo', password });
    expect(check('a'.repeat(8)).success).toBe(true);
    expect(messageOf(check('a'.repeat(7)))).toBe(
      'La contraseña necesita al menos 8 caracteres.',
    );
    expect(messageOf(check('ñ'.repeat(37)))).toBe(
      'La contraseña es demasiado larga (máximo 72 bytes).',
    );
  });

  it.each([{}, { token: '' }, { token: 'a'.repeat(201) }])('rechaza el token de %o', (input) => {
    expect(messageOf(verifyEmailInputSchema.safeParse(input))).toBe(
      'El link no es válido o venció. Pedí uno nuevo.',
    );
  });

  it('verificar pide el link y la contraseña de la cuenta', () => {
    const input = { token: 'algo', password: 'corta' };
    // La contraseña se compara, no se elige: no lleva el mínimo del registro.
    expect(verifyEmailInputSchema.parse(input)).toEqual(input);
    expect(messageOf(verifyEmailInputSchema.safeParse({ token: 'algo' }))).toBe(
      'Ingresá tu contraseña.',
    );
    expect(verifyEmailInputSchema.safeParse({ ...input, password: 'ñ'.repeat(37) }).success).toBe(
      false,
    );
  });

  it('la credencial de Google tiene tope', () => {
    expect(googleSignInInputSchema.safeParse({ credential: 'a.b.c' }).success).toBe(true);
    expect(googleSignInInputSchema.safeParse({ credential: 'a'.repeat(4097) }).success).toBe(false);
    expect(googleSignInInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('respuestas', () => {
  it('el usuario dice si tiene el email verificado', () => {
    const user = {
      id: '3f0c2a4e-9b1d-4c7a-8e25-6a1b2c3d4e5f',
      email: 'ana@example.test',
      name: 'Ana Inventada',
      emailVerified: false,
      theme: 'light',
      accentColor: null,
    };
    expect(publicUserSchema.parse(user)).toEqual(user);
    expect(publicUserSchema.safeParse({ ...user, emailVerified: undefined }).success).toBe(false);
  });

  it('la configuración no deja salir nada de más', () => {
    const data = { register: true, passwordReset: false, google: { clientId: 'id', nonce: 'n' } };
    expect(
      authConfigResponseSchema.parse({ data: { ...data, resendKey: 'secreta' } }),
    ).toEqual({ data });
    expect(authConfigResponseSchema.safeParse({ data: { ...data, google: null } }).success).toBe(
      true,
    );
  });
});
