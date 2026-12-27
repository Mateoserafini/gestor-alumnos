import { Router } from 'express';
import { createGradesRouter } from '../grades/grades.routes';
import * as controller from './students.controller';

/** Cuelga de `/courses/:courseId/students`. */
export function createCourseStudentsRouter(): Router {
  const router = Router({ mergeParams: true });
  router.get('/', controller.list);
  router.post('/', controller.create);
  return router;
}

export function createStudentsRouter(): Router {
  const router = Router();
  router.get('/:studentId', controller.show);
  router.patch('/:studentId', controller.update);
  router.delete('/:studentId', controller.remove);
  router.post('/:studentId/archive', controller.archive);
  router.post('/:studentId/restore', controller.restore);
  router.use('/:studentId/grades', createGradesRouter());
  return router;
}
