import { ATTEMPTS, gradeInputSchema, gradeResponseSchema } from '@gestora/shared/grades';
import { z } from 'zod';
import { AppError } from '../../core/errors/app-error';
import { endpoint } from '../../core/http/endpoint';
import { getUserId } from '../../core/middleware/require-auth';
import { idParam } from '../../core/middleware/validate';
import * as service from './grades.service';

const params = {
  studentId: idParam,
  /** Sin ceros a la izquierda ni signos; el tope lo pone el curso. */
  nucleus: {
    schema: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number),
    error: service.invalidNucleus,
  },
  attempt: {
    schema: z.enum(ATTEMPTS),
    error: () => new AppError(400, 'INVALID_ATTEMPT', 'Ese intento no existe.'),
  },
};

export const save = endpoint(
  { params, body: gradeInputSchema, response: gradeResponseSchema },
  async ({ req, params, body }) => ({
    data: { nucleus: await service.saveGrade(getUserId(req), params, body) },
  }),
);

export const clear = endpoint(
  { params, response: gradeResponseSchema },
  async ({ req, params }) => ({
    data: { nucleus: await service.clearGrade(getUserId(req), params) },
  }),
);
