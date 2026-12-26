import {
  createCourseInputSchema,
  orderCoursesInputSchema,
  updateCourseInputSchema,
} from '@gestora/shared/courses';
import { Router } from 'express';
import { validateBody } from '../../core/middleware/validate';
import { createCourseStudentsRouter } from '../students/students.routes';
import * as controller from './courses.controller';

export function createCoursesRouter(): Router {
  const router = Router();
  router.get('/', controller.list);
  router.post('/', validateBody(createCourseInputSchema), controller.create);
  router.put('/order', validateBody(orderCoursesInputSchema), controller.reorder);
  router.get('/:courseId', controller.show);
  router.patch('/:courseId', validateBody(updateCourseInputSchema), controller.update);
  router.post('/:courseId/archive', controller.archive);
  router.post('/:courseId/restore', controller.restore);
  router.use('/:courseId/students', createCourseStudentsRouter());
  return router;
}
