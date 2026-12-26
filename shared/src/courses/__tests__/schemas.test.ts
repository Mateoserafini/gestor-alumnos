import { describe, expect, it } from 'vitest';
import {
  createCourseInputSchema,
  listCoursesQuerySchema,
  orderCoursesInputSchema,
  updateCourseInputSchema,
} from '../index';

const valid = {
  school: 'Colegio Inventado',
  gradeDivision: '3° B',
  schoolYear: 2027,
  color: '#336699',
  icon: 'book-open',
};

const messageOf = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('createCourseInputSchema', () => {
  it('recorta los textos y completa núcleos 8 y nota de aprobación 7', () => {
    const parsed = createCourseInputSchema.parse({
      ...valid,
      school: '  Colegio Inventado  ',
      gradeDivision: ' 3° B ',
      subject: ' Historia ',
    });
    expect(parsed).toEqual({ ...valid, subject: 'Historia', nucleusCount: 8, passingScore: 7 });
  });

  it('una materia o un turno en blanco cuentan como no cargados', () => {
    expect(createCourseInputSchema.parse({ ...valid, subject: '  ', shift: '' })).toMatchObject({
      subject: null,
      shift: null,
    });
  });

  it.each(['morning', 'afternoon', 'evening', 'night'])('admite el turno %s', (shift) => {
    expect(createCourseInputSchema.parse({ ...valid, shift }).shift).toBe(shift);
  });

  it.each([
    ['school', undefined, 'Ingresá el colegio.'],
    ['school', '   ', 'Ingresá el colegio.'],
    ['school', 'a'.repeat(121), 'El colegio admite hasta 120 caracteres.'],
    ['subject', 'a'.repeat(81), 'La materia admite hasta 80 caracteres.'],
    ['gradeDivision', undefined, 'Ingresá el año y división.'],
    ['gradeDivision', ' ', 'Ingresá el año y división.'],
    ['gradeDivision', 'a'.repeat(61), 'El año y división admite hasta 60 caracteres.'],
    ['schoolYear', undefined, 'El ciclo lectivo tiene que ser un año entre 2000 y 2100.'],
    ['schoolYear', 1999, 'El ciclo lectivo tiene que ser un año entre 2000 y 2100.'],
    ['schoolYear', 2101, 'El ciclo lectivo tiene que ser un año entre 2000 y 2100.'],
    ['schoolYear', '2027', 'El ciclo lectivo tiene que ser un año entre 2000 y 2100.'],
    ['shift', 'mañana', 'Elegí un turno válido.'],
    ['color', undefined, 'Elegí un color válido.'],
    ['color', 'rojo', 'Elegí un color válido.'],
    ['icon', undefined, 'Elegí un ícono.'],
    ['icon', '', 'Elegí un ícono.'],
    ['icon', 'Book', 'Elegí un ícono.'],
    ['icon', 'book_open', 'Elegí un ícono.'],
    ['icon', '-book', 'Elegí un ícono.'],
    ['icon', 'a'.repeat(41), 'Elegí un ícono.'],
    ['nucleusCount', 0, 'Los núcleos tienen que ser un número entero entre 1 y 20.'],
    ['nucleusCount', 21, 'Los núcleos tienen que ser un número entero entre 1 y 20.'],
    ['nucleusCount', 1.5, 'Los núcleos tienen que ser un número entero entre 1 y 20.'],
    ['passingScore', 0, 'La nota de aprobación tiene que ser un número entero entre 1 y 10.'],
    ['passingScore', 11, 'La nota de aprobación tiene que ser un número entero entre 1 y 10.'],
  ])('rechaza %s = %o', (field, value, message) => {
    const result = createCourseInputSchema.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    expect(messageOf(result)).toBe(message);
  });

  it.each([
    { schoolYear: 2000 },
    { schoolYear: 2100 },
    { nucleusCount: 1 },
    { nucleusCount: 20 },
    { passingScore: 1 },
    { passingScore: 10 },
    { icon: 'a'.repeat(40) },
    { school: 'a'.repeat(120) },
  ])('admite el límite %o', (change) => {
    expect(createCourseInputSchema.parse({ ...valid, ...change })).toMatchObject(change);
  });

  it('descarta los campos que no son del pedido', () => {
    const parsed = createCourseInputSchema.parse({
      ...valid,
      id: 'x',
      userId: 'x',
      position: 9,
      archivedAt: '2027-01-01',
    });
    expect(parsed).toEqual({ ...valid, nucleusCount: 8, passingScore: 7 });
  });
});

describe('updateCourseInputSchema', () => {
  it('no agrega valores por defecto ni campos ausentes', () => {
    expect(updateCourseInputSchema.parse({})).toStrictEqual({});
    expect(updateCourseInputSchema.parse({ school: ' Otro ', userId: 'x' })).toStrictEqual({
      school: 'Otro',
    });
  });

  it('borra materia y turno con null o en blanco', () => {
    expect(updateCourseInputSchema.parse({ subject: null, shift: null })).toStrictEqual({
      subject: null,
      shift: null,
    });
    expect(updateCourseInputSchema.parse({ subject: ' ', shift: ' ' })).toStrictEqual({
      subject: null,
      shift: null,
    });
  });

  it.each([
    { school: '' },
    { school: null },
    { gradeDivision: ' ' },
    { nucleusCount: null },
    { passingScore: 11 },
  ])('rechaza %o', (body) => {
    expect(updateCourseInputSchema.safeParse(body).success).toBe(false);
  });
});

describe('listCoursesQuerySchema', () => {
  it('lee los filtros del query string e ignora los que están en blanco', () => {
    expect(
      listCoursesQuerySchema.parse({ school: ' Colegio ', schoolYear: '2027', archived: 'true' }),
    ).toEqual({ school: 'Colegio', schoolYear: 2027, archived: true });
    expect(listCoursesQuerySchema.parse({ school: '', schoolYear: '' })).toEqual({});
  });

  it.each([{ schoolYear: 'abc' }, { archived: '1' }, { school: ['a', 'b'] }])(
    'rechaza %o',
    (query) => {
      expect(listCoursesQuerySchema.safeParse(query).success).toBe(false);
    },
  );
});

describe('orderCoursesInputSchema', () => {
  it('pide una lista de ids', () => {
    expect(orderCoursesInputSchema.parse({ courseIds: ['a'] })).toEqual({ courseIds: ['a'] });
    expect(orderCoursesInputSchema.safeParse({}).success).toBe(false);
    expect(orderCoursesInputSchema.safeParse({ courseIds: 'a' }).success).toBe(false);
  });
});
