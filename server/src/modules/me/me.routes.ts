import { Router } from 'express';
import * as controller from './me.controller';

export function createMeRouter(): Router {
  const router = Router();
  router.get('/', controller.show);
  router.patch('/', controller.update);
  return router;
}
