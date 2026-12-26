import { createStudentInputSchema, updateStudentInputSchema } from '@gestora/shared/students';
import { Router } from 'express';
import { validateBody } from '../../core/middleware/validate';
import { createGradesRouter } from '../grades/grades.routes';
import * as controller from './students.controller';

/** Cuelga de `/courses/:courseId/students`. */
export function createCourseStudentsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.get('/', controller.list);
  router.post('/', validateBody(createStudentInputSchema), controller.create);
  return router;
}

export function createStudentsRouter(): Router {
  const router = Router();
  router.get('/:studentId', controller.show);
  router.patch('/:studentId', validateBody(updateStudentInputSchema), controller.update);
  router.post('/:studentId/archive', controller.archive);
  router.post('/:studentId/restore', controller.restore);
  router.use('/:studentId/grades', createGradesRouter());
  return router;
}
