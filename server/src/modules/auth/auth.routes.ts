import { loginInputSchema, registerInputSchema } from '@gestora/shared/auth';
import { Router } from 'express';
import { authRateLimit } from '../../core/middleware/rate-limit';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './auth.controller';

const RATE_LIMIT_MAX = 20;
/** El client llama a refresh en cada carga de página: tolera 10 veces más. */
const REFRESH_LIMIT_MAX = RATE_LIMIT_MAX * 10;

export function createAuthRouter(options: controller.AuthOptions): Router {
  const router = Router();
  router.post(
    '/register',
    authRateLimit('register', RATE_LIMIT_MAX),
    validateBody(registerInputSchema),
    controller.register(options),
  );
  router.post(
    '/login',
    authRateLimit('login', RATE_LIMIT_MAX),
    validateBody(loginInputSchema),
    controller.login(options),
  );
  router.post(
    '/refresh',
    authRateLimit('refresh', REFRESH_LIMIT_MAX),
    controller.refresh(options),
  );
  router.post('/logout', authRateLimit('logout', RATE_LIMIT_MAX), controller.logout);
  return router;
}
