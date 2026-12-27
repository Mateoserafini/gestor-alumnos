import type { Course } from '@gestora/shared/courses';
import type { Student, StudentDetail } from '@gestora/shared/students';
import request from 'supertest';
import { expect } from 'vitest';
import { testApp } from '../modules/auth/__tests__/http';

export const app = testApp();

export const NOT_FOUND = {
  error: { code: 'NOT_FOUND', message: 'Recurso no encontrado.', details: [] },
};
export const COURSE_ARCHIVED = {
  error: {
    code: 'COURSE_ARCHIVED',
    message: 'El curso está archivado. Restauralo para poder modificarlo.',
    details: [],
  },
};
export const STUDENT_ARCHIVED = {
  error: {
    code: 'STUDENT_ARCHIVED',
    message: 'El alumno está archivado. Restauralo para poder modificarlo.',
    details: [],
  },
};
export const MISSING_ID = '3f0c2a4e-9b1d-4c7a-8e25-6a1b2c3d4e5f';

export type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** Pedido con sesión; `path` cuelga de `/api/v1`. */
export const call = (method: Method, path: string, token: string) =>
  request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);

export async function createCourseAs(token: string, body: object = {}): Promise<Course> {
  const res = await call('post', '/courses', token).send({
    school: 'Colegio Inventado',
    gradeDivision: '3° B',
    schoolYear: 2027,
    color: '#336699',
    icon: 'book-open',
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.data.course;
}

export async function createStudentAs(
  token: string,
  courseId: string,
  body: object = {},
): Promise<Student> {
  const res = await call('post', `/courses/${courseId}/students`, token).send({
    firstName: 'Lucía',
    lastName: 'Inventada',
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.data.student;
}

export async function getStudentAs(token: string, studentId: string): Promise<StudentDetail> {
  const res = await call('get', `/students/${studentId}`, token);
  expect(res.status).toBe(200);
  return res.body.data.student;
}

export async function listStudentsAs(
  token: string,
  courseId: string,
  query = '',
): Promise<Student[]> {
  const res = await call('get', `/courses/${courseId}/students${query}`, token);
  expect(res.status).toBe(200);
  return res.body.data.students;
}
