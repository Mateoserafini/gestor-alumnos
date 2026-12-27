import { Router } from 'express';
import { createCourseStudentsRouter } from '../students/students.routes';
import * as controller from './courses.controller';

export function createCoursesRouter(): Router {
  const router = Router();
  router.get('/', controller.list);
  router.post('/', controller.create);
  router.put('/order', controller.reorder);
  router.get('/:courseId', controller.show);
  router.patch('/:courseId', controller.update);
  router.delete('/:courseId', controller.remove);
  router.post('/:courseId/archive', controller.archive);
  router.post('/:courseId/restore', controller.restore);
  router.use('/:courseId/students', createCourseStudentsRouter());
  return router;
}
