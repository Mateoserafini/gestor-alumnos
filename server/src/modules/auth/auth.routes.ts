import { Router } from 'express';
import {
  accountMailRateLimit,
  accountRateLimit,
  authRateLimit,
  demoRateLimit,
  emailMailRateLimit,
  linkPasswordRateLimit,
  loginEmailRateLimit,
  logoutRateLimit,
  refreshRateLimit,
} from '../../core/middleware/rate-limit';
import { requireAuth } from '../../core/middleware/require-auth';
import * as controller from './auth.controller';

const RATE_LIMIT_MAX = 20;
/** El client llama a refresh en cada carga de página, y a config en el ingreso: 10 veces más. */
const REFRESH_LIMIT_MAX = RATE_LIMIT_MAX * 10;

export function createAuthRouter(options: controller.AuthOptions): Router {
  const router = Router();
  router.get('/config', authRateLimit('config', REFRESH_LIMIT_MAX), controller.config(options));
  router.post(
    '/register',
    authRateLimit('register', RATE_LIMIT_MAX),
    emailMailRateLimit('register'),
    controller.register(options),
  );
  router.post('/demo', demoRateLimit(), controller.demo(options));
  router.post('/google', authRateLimit('google', RATE_LIMIT_MAX), controller.google(options));
  router.post(
    '/verify-email',
    authRateLimit('verify-email', RATE_LIMIT_MAX),
    linkPasswordRateLimit(options.now),
    controller.verify(options),
  );
  router.post(
    '/resend-verification',
    requireAuth,
    authRateLimit('resend-verification', RATE_LIMIT_MAX),
    accountMailRateLimit(),
    controller.resend(options),
  );
  router.post(
    '/forgot-password',
    authRateLimit('forgot-password', RATE_LIMIT_MAX),
    emailMailRateLimit('reset'),
    controller.forgot(options),
  );
  router.post(
    '/reset-password',
    authRateLimit('reset-password', RATE_LIMIT_MAX),
    controller.reset(options),
  );
  router.post(
    '/login',
    authRateLimit('login', RATE_LIMIT_MAX),
    loginEmailRateLimit(),
    controller.login(options),
  );
  router.post('/refresh', refreshRateLimit(REFRESH_LIMIT_MAX), controller.refresh(options));
  router.post('/logout', logoutRateLimit(RATE_LIMIT_MAX), controller.logout);
  router.post('/logout-all', requireAuth, accountRateLimit(), controller.logoutAll);
  return router;
}
