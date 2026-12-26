import { updateMeInputSchema } from '@gestora/shared/auth';
import { Router } from 'express';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './me.controller';

export function createMeRouter(): Router {
  const router = Router();
  router.get('/', controller.show);
  router.patch('/', validateBody(updateMeInputSchema), controller.update);
  return router;
}
