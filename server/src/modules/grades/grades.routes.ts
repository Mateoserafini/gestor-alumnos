import { Router } from 'express';
import * as controller from './grades.controller';

/** Cuelga de `/students/:studentId/grades`. */
export function createGradesRouter(): Router {
  const router = Router({ mergeParams: true });
  router.put('/:nucleus/:attempt', controller.save);
  router.delete('/:nucleus/:attempt', controller.clear);
  return router;
}
