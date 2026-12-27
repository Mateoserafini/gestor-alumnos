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

describe('observaciones', () => {
  const parse = (observations: unknown) => updateStudentInputSchema.safeParse({ observations });
  const saved = (observations: string) => updateStudentInputSchema.parse({ observations }).observations;

  it('conserva saltos de línea, tabulaciones y sangrías, y unifica los saltos', () => {
    expect(saved('  Primera\n\n\tSegunda  \n')).toBe('  Primera\n\n\tSegunda  \n');
    expect(saved('una\r\ndos\rtres')).toBe('una\ndos\ntres');
    expect(saved('Acuña, 3° "B" 👍')).toBe('Acuña, 3° "B" 👍');
  });

  it.each(['', '   ', '\n\n', ' \t\r\n '])('%j es no tener observaciones', (text) => {
    expect(saved(text)).toBe('');
  });

  it('admite hasta 5000 caracteres, contando un salto como uno', () => {
    expect(saved('a'.repeat(5000))).toHaveLength(5000);
    expect(saved(`${'a'.repeat(4999)}\r\n`)).toHaveLength(5000);
    expect(messageOf(parse('a'.repeat(5001)))).toBe(
      'Las observaciones admiten hasta 5000 caracteres.',
    );
  });

  // Los escapes dejan a la vista qué carácter es cada uno.
  it.each([
    '\u0000', '\u0007', '\u000b', '\u000c', '\u001b', '\u007f', '\u0085',
    '\u00ad', '\u200b', '\u200e', '\u202e', '\u2066', '\u2028', '\u2029', '\ud800',
  ])('rechaza el carácter %j', (hidden) => {
    expect(messageOf(parse(`Trae${hidden}la carpeta`))).toBe(
      'El texto tiene caracteres no permitidos.',
    );
  });

  // Se arman con el unidor de ancho cero (U+200D) y, algunos, con el selector de variación (U+FE0F).
  it.each([
    '\u{1F469}\u200d\u{1F3EB}',
    '\u{1F469}\u{1F3FD}\u200d\u{1F3EB}',
    '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}\u200d\u{1F466}',
    '\u{1F469}\u200d\u2695\ufe0f',
    '\u{1F3F3}\ufe0f\u200d\u{1F308}',
    '\u2764\ufe0f',
  ])('admite el emoji %s', (emoji) => {
    expect(saved(`Trae la carpeta ${emoji} siempre`)).toBe(`Trae la carpeta ${emoji} siempre`);
  });

  it.each([
    'a\u200db',
    '\u200d',
    '\u{1F469}\u200d',
    '\u200d\u{1F3EB}',
    '\u{1F469}\u200d\u200d\u{1F3EB}',
    '\u{1F469}\u200da',
    '1\u200d\u{1F3EB}',
  ])('rechaza el unidor fuera de un emoji: %j', (text) => {
    expect(messageOf(parse(`Trae ${text} hoy`))).toBe('El texto tiene caracteres no permitidos.');
  });

  it('en los nombres el unidor no entra ni adentro de un emoji', () => {
    const name = 'Ana \u{1F469}\u200d\u{1F3EB}';
    expect(messageOf(updateStudentInputSchema.safeParse({ firstName: name }))).toBe(
      'El texto tiene caracteres no permitidos.',
    );
  });

  it.each([null, 7, true, ['a'], { value: 'a' }])('rechaza %o', (value) => {
    expect(messageOf(parse(value))).toBe('Datos inválidos.');
  });

  it('no se toca si no llega, y no se carga al crear el alumno', () => {
    expect(updateStudentInputSchema.parse({ firstName: 'Lucía' })).toEqual({ firstName: 'Lucía' });
    expect(createStudentInputSchema.parse({ ...valid, observations: 'x' })).toEqual(valid);
  });
});
