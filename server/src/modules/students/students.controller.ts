import {
  createStudentInputSchema,
  listStudentsQuerySchema,
  studentDetailResponseSchema,
  studentResponseSchema,
  studentsResponseSchema,
  updateStudentInputSchema,
} from '@gestora/shared/students';
import { z } from 'zod';
import { endpoint } from '../../core/http/endpoint';
import { getUserId } from '../../core/middleware/require-auth';
import { idParam } from '../../core/middleware/validate';
import * as service from './students.service';

const ofCourse = { courseId: idParam };
const params = { studentId: idParam };

export const list = endpoint(
  { params: ofCourse, query: listStudentsQuerySchema, response: studentsResponseSchema },
  async ({ req, params, query }) => ({
    data: { students: await service.listStudents(getUserId(req), params.courseId, query) },
  }),
);

export const create = endpoint(
  {
    params: ofCourse,
    body: createStudentInputSchema,
    response: studentResponseSchema,
    status: () => 201,
  },
  async ({ req, params, body }) => ({
    data: { student: await service.createStudent(getUserId(req), params.courseId, body) },
  }),
);

export const show = endpoint(
  { params, response: studentDetailResponseSchema },
  async ({ req, params }) => ({
    data: { student: await service.getStudent(getUserId(req), params.studentId) },
  }),
);

export const update = endpoint(
  { params, body: updateStudentInputSchema, response: studentDetailResponseSchema },
  async ({ req, params, body }) => ({
    data: { student: await service.updateStudent(getUserId(req), params.studentId, body) },
  }),
);

export const archive = endpoint(
  { params, response: studentResponseSchema },
  async ({ req, params }) => ({
    data: { student: await service.archiveStudent(getUserId(req), params.studentId) },
  }),
);

export const remove = endpoint(
  { params, response: z.void(), status: () => 204 },
  ({ req, params }) => service.deleteStudent(getUserId(req), params.studentId),
);

export const restore = endpoint(
  { params, response: studentResponseSchema },
  async ({ req, params }) => ({
    data: { student: await service.restoreStudent(getUserId(req), params.studentId) },
  }),
);
