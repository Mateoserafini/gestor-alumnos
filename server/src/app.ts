import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler, Router } from 'express';
import helmet from 'helmet';
import { pingDb } from './config/db';
import { getEnv } from './config/env';
import { errorHandler } from './core/middleware/error-handler';
import { noStore, requireJson } from './core/middleware/http-guards';
import { notFound } from './core/middleware/not-found';
import { rejectForeignOrigins } from './core/middleware/origin-guard';
import { accountRateLimit } from './core/middleware/rate-limit';
import { requireAuth } from './core/middleware/require-auth';
import { createAuthRouter } from './modules/auth/auth.routes';
import { PASSWORD_COST } from './modules/auth/password';
import { createCoursesRouter } from './modules/courses/courses.routes';
import { createHealthRouter } from './modules/health/health.routes';
import { createMeRouter } from './modules/me/me.routes';
import { createStudentsRouter } from './modules/students/students.routes';

/** Lo que los tests reemplazan: reloj, servicios externos, base. */
export interface AppDeps {
  pingDb?: () => Promise<boolean>;
  now?: () => Date;
  /** Costo de bcrypt; solo los tests lo bajan. */
  passwordCost?: number;
}

export function createApp(deps: AppDeps = {}): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  // Vercel antepone un proxy: la IP real llega en X-Forwarded-For. Sin proxy, esa cabecera la
  // escribe el cliente y no se le cree.
  app.set('trust proxy', process.env.VERCEL ? 1 : false);
  // Una API JSON no carga nada ni se muestra en un marco.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] },
      },
      xFrameOptions: { action: 'deny' },
    }),
  );
  app.use(noStore);
  app.use(rejectForeignOrigins(env.CORS_ALLOWED_ORIGINS));
  app.use(cors({ origin: env.CORS_ALLOWED_ORIGINS, credentials: true }));
  app.use(requireJson);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Lo que exigen los módulos de datos. La fase 5 suma `requireVerified` acá (spec §4).
  const teacherGuards: RequestHandler[] = [requireAuth, accountRateLimit()];

  const api = Router();
  api.use(createHealthRouter(deps.pingDb ?? pingDb));
  api.use(
    '/auth',
    createAuthRouter({
      passwordCost: deps.passwordCost ?? PASSWORD_COST,
      now: deps.now ?? (() => new Date()),
    }),
  );
  api.use('/me', ...teacherGuards, createMeRouter());
  api.use('/courses', ...teacherGuards, createCoursesRouter());
  api.use('/students', ...teacherGuards, createStudentsRouter());
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
