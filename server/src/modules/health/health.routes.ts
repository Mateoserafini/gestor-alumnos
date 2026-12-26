import type { HealthResponse } from '@gestora/shared/api';
import { Router } from 'express';
import { z, type ZodType } from 'zod';
import { endpoint } from '../../core/http/endpoint';

const healthResponseSchema = z.object({
  data: z.object({ status: z.enum(['ok', 'degraded']), db: z.enum(['up', 'down']) }),
}) satisfies ZodType<HealthResponse>;

export function createHealthRouter(pingDb: () => Promise<boolean>): Router {
  const router = Router();
  router.get(
    '/health',
    endpoint(
      { response: healthResponseSchema, status: ({ data }) => (data.db === 'up' ? 200 : 503) },
      async () =>
        (await pingDb())
          ? { data: { status: 'ok' as const, db: 'up' as const } }
          : { data: { status: 'degraded' as const, db: 'down' as const } },
    ),
  );
  return router;
}
