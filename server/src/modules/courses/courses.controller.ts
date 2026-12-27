import {
  courseResponseSchema,
  coursesResponseSchema,
  createCourseInputSchema,
  listCoursesQuerySchema,
  orderCoursesInputSchema,
  updateCourseInputSchema,
} from '@gestora/shared/courses';
import { z } from 'zod';
import { endpoint } from '../../core/http/endpoint';
import { getUserId } from '../../core/middleware/require-auth';
import { idParam } from '../../core/middleware/validate';
import * as service from './courses.service';

const params = { courseId: idParam };

export const list = endpoint(
  { query: listCoursesQuerySchema, response: coursesResponseSchema },
  async ({ req, query }) => ({
    data: { courses: await service.listCourses(getUserId(req), query) },
  }),
);

export const create = endpoint(
  { body: createCourseInputSchema, response: courseResponseSchema, status: () => 201 },
  async ({ req, body }) => ({
    data: { course: await service.createCourse(getUserId(req), body) },
  }),
);

export const show = endpoint(
  { params, response: courseResponseSchema },
  async ({ req, params }) => ({
    data: { course: await service.getCourse(getUserId(req), params.courseId) },
  }),
);

export const update = endpoint(
  { params, body: updateCourseInputSchema, response: courseResponseSchema },
  async ({ req, params, body }) => ({
    data: { course: await service.updateCourse(getUserId(req), params.courseId, body) },
  }),
);

export const archive = endpoint(
  { params, response: courseResponseSchema },
  async ({ req, params }) => ({
    data: { course: await service.archiveCourse(getUserId(req), params.courseId) },
  }),
);

export const remove = endpoint(
  { params, response: z.void(), status: () => 204 },
  ({ req, params }) => service.deleteCourse(getUserId(req), params.courseId),
);

export const restore = endpoint(
  { params, response: courseResponseSchema },
  async ({ req, params }) => ({
    data: { course: await service.restoreCourse(getUserId(req), params.courseId) },
  }),
);

export const reorder = endpoint(
  { body: orderCoursesInputSchema, response: coursesResponseSchema },
  async ({ req, body }) => ({
    data: { courses: await service.reorderCourses(getUserId(req), body.courseIds) },
  }),
);
