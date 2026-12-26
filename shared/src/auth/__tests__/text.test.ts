import { describe, expect, it } from 'vitest';
import { createCourseInputSchema, listCoursesQuerySchema } from '../../courses/index';
import { createStudentInputSchema, updateStudentInputSchema } from '../../students/index';
import { registerInputSchema, updateMeInputSchema } from '../index';

const course = {
  school: 'Colegio Inventado',
  subject: 'Historia',
  gradeDivision: '3° B',
  schoolYear: 2027,
  color: '#336699',
  icon: 'book-open',
};
const student = { firstName: 'Lucía', lastName: 'Inventada' };
const account = { name: 'Ana Inventada', email: 'ana@example.test', password: 'clave-inventada' };

/** Cada texto que se guarda como nombre, con su esquema. */
const names = [
  ['name', (value: string) => registerInputSchema.safeParse({ ...account, name: value })],
  ['name', (value: string) => updateMeInputSchema.safeParse({ name: value })],
  ['school', (value: string) => createCourseInputSchema.safeParse({ ...course, school: value })],
  ['subject', (value: string) => createCourseInputSchema.safeParse({ ...course, subject: value })],
  [
    'gradeDivision',
    (value: string) => createCourseInputSchema.safeParse({ ...course, gradeDivision: value }),
  ],
  [
    'firstName',
    (value: string) => createStudentInputSchema.safeParse({ ...student, firstName: value }),
  ],
  ['lastName', (value: string) => updateStudentInputSchema.safeParse({ lastName: value })],
] as const;

describe('texto de los nombres', () => {
  it.each([
    ['nulo', '\u0000'],
    ['tabulación', '\t'],
    ['salto de línea', '\n'],
    ['escape', '\u001b'],
    ['borrar', '\u007f'],
    ['control C1', '\u0085'],
    ['espacio de ancho cero', '\u200b'],
    ['unión de ancho cero', '\u200d'],
    ['marca de izquierda a derecha', '\u200e'],
    ['inversión de dirección', '\u202e'],
    ['aislamiento de dirección', '\u2066'],
    ['marca de orden de bytes', '\ufeff'],
    ['guion opcional', '\u00ad'],
    ['separador de línea', '\u2028'],
    ['media pareja suelta', '\ud800'],
  ])('rechaza %s en el medio de cualquier nombre', (_case, hidden) => {
    for (const [field, parse] of names) {
      const result = parse(`Ana${hidden}Paz`);
      expect(result.success, field).toBe(false);
      expect(result.error?.issues[0]).toMatchObject({
        path: [field],
        message: 'El texto tiene caracteres no permitidos.',
      });
    }
  });

  it.each(['José Muñoz', "O'Brien", 'O’Brien', 'Pérez-Güiraldes', 'Zoë Ñandú', '3° «B»', '李 😀'])(
    'acepta %s',
    (value) => {
      for (const [field, parse] of names) expect(parse(value).success, field).toBe(true);
    },
  );
});

describe('filtro por colegio', () => {
  it('rechaza los mismos caracteres que al guardar', () => {
    const result = listCoursesQuerySchema.safeParse({ school: 'Cole\u202egio' });
    expect(result.error?.issues[0]).toMatchObject({
      path: ['school'],
      message: 'El texto tiene caracteres no permitidos.',
    });
  });

  it('admite hasta el largo de un colegio', () => {
    expect(listCoursesQuerySchema.safeParse({ school: 'a'.repeat(120) }).success).toBe(true);
    expect(listCoursesQuerySchema.safeParse({ school: 'a'.repeat(121) }).success).toBe(false);
  });
});
