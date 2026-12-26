import express, { type Express, Router } from 'express';
import { pingDb } from './config/db';
import { errorHandler } from './core/middleware/error-handler';
import { notFound } from './core/middleware/not-found';
import { createHealthRouter } from './modules/health/health.routes';

/** Lo que los tests reemplazan: reloj, servicios externos, base. */
export interface AppDeps {
  pingDb?: () => Promise<boolean>;
}

export function createApp(deps: AppDeps = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  // Vercel antepone un proxy: la IP real del cliente llega en X-Forwarded-For.
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  const api = Router();
  api.use(createHealthRouter(deps.pingDb ?? pingDb));
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
