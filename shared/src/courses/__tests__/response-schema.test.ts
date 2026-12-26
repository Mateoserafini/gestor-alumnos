import { describe, expect, it } from 'vitest';
import { courseSchema } from '../index';

const course = {
  id: '3f0c2a4e-9b1d-4c7a-8e25-6a1b2c3d4e5f',
  school: 'Colegio Inventado',
  subject: null,
  gradeDivision: '3° B',
  schoolYear: 2027,
  shift: null,
  color: '#336699',
  icon: 'book-open',
  nucleusCount: 8,
  passingScore: 7,
  archivedAt: null,
  studentCount: 0,
};

describe('respuesta de un curso', () => {
  it('no deja salir lo que no está en la lista', () => {
    expect(courseSchema.parse({ ...course, userId: 'x' })).toEqual(course);
  });
});
