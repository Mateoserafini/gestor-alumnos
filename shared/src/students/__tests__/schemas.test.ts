import { describe, expect, it } from 'vitest';
import {
  createStudentInputSchema,
  listStudentsQuerySchema,
  updateStudentInputSchema,
} from '../index';

const valid = { firstName: 'Lucía', lastName: 'Inventada' };

const messageOf = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('createStudentInputSchema', () => {
  it('recorta nombre y apellido', () => {
    expect(createStudentInputSchema.parse({ firstName: ' Lucía ', lastName: '  Inventada ' })).toEqual(
      valid,
    );
  });

  it.each([
    ['firstName', undefined, 'Ingresá el nombre.'],
    ['firstName', '   ', 'Ingresá el nombre.'],
    ['firstName', 'a'.repeat(81), 'El nombre admite hasta 80 caracteres.'],
    ['lastName', undefined, 'Ingresá el apellido.'],
    ['lastName', '', 'Ingresá el apellido.'],
    ['lastName', 'a'.repeat(81), 'El apellido admite hasta 80 caracteres.'],
  ])('rechaza %s = %o', (field, value, message) => {
    const result = createStudentInputSchema.safeParse({ ...valid, [field]: value });
    expect(messageOf(result)).toBe(message);
  });
});

describe('updateStudentInputSchema', () => {
  it('admite cambios parciales, pero no dejar un dato en blanco', () => {
    expect(updateStudentInputSchema.parse({ lastName: ' Otra ' })).toEqual({ lastName: 'Otra' });
    expect(updateStudentInputSchema.parse({})).toEqual({});
    expect(messageOf(updateStudentInputSchema.safeParse({ firstName: ' ' }))).toBe(
      'Ingresá el nombre.',
    );
  });
});

describe('listStudentsQuerySchema', () => {
  it('lee el filtro de archivados', () => {
    expect(listStudentsQuerySchema.parse({})).toEqual({});
    expect(listStudentsQuerySchema.parse({ archived: 'true' })).toEqual({ archived: true });
    expect(listStudentsQuerySchema.safeParse({ archived: 'si' }).success).toBe(false);
  });
});
