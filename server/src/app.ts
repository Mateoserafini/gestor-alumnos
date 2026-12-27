import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler, Router } from 'express';
import helmet from 'helmet';
import type { JWTVerifyGetKey } from 'jose';
import { pingDb } from './config/db';
import { getEnv, isProduction } from './config/env';
import { errorHandler } from './core/middleware/error-handler';
import { noStore, requireJson } from './core/middleware/http-guards';
import { notFound } from './core/middleware/not-found';
import { rejectForeignOrigins } from './core/middleware/origin-guard';
import { accountRateLimit, demoTextLimit, demoWriteLimit } from './core/middleware/rate-limit';
import { requireAuth } from './core/middleware/require-auth';
import { requireVerified } from './core/middleware/require-verified';
import { createAuthRouter } from './modules/auth/auth.routes';
import { FORGOT_RESPONSE_MS } from './modules/auth/email.service';
import { createGoogleVerifier } from './modules/auth/google-verifier';
import { mailerFor, type Mailer } from './modules/auth/mailer';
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
  /** `null`: sin envío de mails. Sin él, según las variables de entorno. */
  mailer?: Mailer | null;
  /** `null`: sin ingreso con Google. Sin él, según GOOGLE_CLIENT_ID. */
  google?: { clientId: string; jwks?: JWTVerifyGetKey } | null;
  /** Espera mínima de "olvidé mi contraseña"; solo los tests la cambian. */
  forgotResponseMs?: number;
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

  // Con sesión: el perfil. Los módulos de datos exigen además el email verificado (spec §4).
  const sessionGuards: RequestHandler[] = [requireAuth, accountRateLimit()];
  const teacherGuards: RequestHandler[] = [
    ...sessionGuards,
    requireVerified,
    demoWriteLimit(),
    demoTextLimit,
  ];

  const mailer = deps.mailer === undefined ? mailerFor(env, isProduction()) : deps.mailer;
  const clientId = env.GOOGLE_CLIENT_ID;
  const google = deps.google === undefined ? (clientId ? { clientId } : null) : deps.google;

  const api = Router();
  api.use(createHealthRouter(deps.pingDb ?? pingDb));
  api.use(
    '/auth',
    createAuthRouter({
      passwordCost: deps.passwordCost ?? PASSWORD_COST,
      now: deps.now ?? (() => new Date()),
      mailer,
      appUrl: env.APP_URL,
      forgotResponseMs: deps.forgotResponseMs ?? FORGOT_RESPONSE_MS,
      google: google && { clientId: google.clientId, verify: createGoogleVerifier(google) },
    }),
  );
  api.use('/me', ...sessionGuards, createMeRouter());
  api.use('/courses', ...teacherGuards, createCoursesRouter());
  api.use('/students', ...teacherGuards, createStudentsRouter());
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
