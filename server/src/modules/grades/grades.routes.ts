import { gradeInputSchema } from '@gestora/shared/grades';
import { Router } from 'express';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './grades.controller';

/** Cuelga de `/students/:studentId/grades`. */
export function createGradesRouter(): Router {
  const router = Router({ mergeParams: true });
  router.put('/:nucleus/:attempt', validateBody(gradeInputSchema), controller.save);
  router.delete('/:nucleus/:attempt', controller.clear);
  return router;
}
