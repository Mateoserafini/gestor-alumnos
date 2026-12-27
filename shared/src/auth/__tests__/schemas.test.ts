import { describe, expect, it } from 'vitest';
import { loginInputSchema, registerInputSchema, updateMeInputSchema } from '../index';

const valid = { name: 'Ana Inventada', email: 'ana@example.test', password: 'clave-inventada' };

describe('registerInputSchema', () => {
  it('normaliza el email y recorta el nombre, sin tocar la contraseña', () => {
    const parsed = registerInputSchema.parse({
      name: '  Ana  ',
      email: ' ANA@Example.TEST ',
      password: '  con espacios  ',
    });
    expect(parsed).toEqual({
      name: 'Ana',
      email: 'ana@example.test',
      password: '  con espacios  ',
    });
  });

  it.each([
    ['a'.repeat(8), true],
    ['a'.repeat(7), false],
    ['a'.repeat(72), true],
    ['a'.repeat(73), false],
    ['ñ'.repeat(36), true],
    ['ñ'.repeat(37), false],
    ['🙂'.repeat(18), true],
    ['🙂'.repeat(19), false],
  ])('contraseña %s: %s', (password, ok) => {
    expect(registerInputSchema.safeParse({ ...valid, password }).success).toBe(ok);
  });
});

describe('loginInputSchema', () => {
  it('no exige el mínimo pero sí el máximo en bytes', () => {
    const login = (password: string) =>
      loginInputSchema.safeParse({ email: valid.email, password }).success;
    expect(login('corta')).toBe(true);
    expect(login('')).toBe(false);
    expect(login('ñ'.repeat(37))).toBe(false);
  });
});

describe('updateMeInputSchema', () => {
  it('admite cambios parciales y color nulo, y descarta lo demás', () => {
    expect(updateMeInputSchema.parse({ accentColor: null, email: 'x@example.test' })).toEqual({
      accentColor: null,
    });
    expect(updateMeInputSchema.safeParse({ accentColor: '#12345' }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ theme: 'blue' }).success).toBe(false);
  });

  // El color entero y nada más: se pega en el estilo de la página.
  it.each(['x#123456', '#123456x', '#1234567', 'red;#123456', 'url(#123456)'])(
    'rechaza el color %s',
    (accentColor) => {
      expect(updateMeInputSchema.safeParse({ accentColor }).success).toBe(false);
    },
  );
});
