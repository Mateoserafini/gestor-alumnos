import { ATTEMPTS, type GradeResponse, type NucleusGrades } from '@gestora/shared/grades';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors/app-error';
import { getUserId } from '../../core/middleware/require-auth';
import { studentIdOf } from '../students/students.controller';
import * as service from './grades.service';

/** Sin ceros a la izquierda ni signos; el tope lo pone el curso. */
const nucleusSchema = z.string().regex(/^[1-9]\d*$/);

function cellOf(req: Request) {
  const studentId = studentIdOf(req);
  const nucleus = nucleusSchema.safeParse(req.params.nucleus);
  if (!nucleus.success) throw service.invalidNucleus();
  const attempt = z.enum(ATTEMPTS).safeParse(req.params.attempt);
  if (!attempt.success) throw new AppError(400, 'INVALID_ATTEMPT', 'Ese intento no existe.');
  return { studentId, nucleus: Number(nucleus.data), attempt: attempt.data };
}

const respond = (res: Response, nucleus: NucleusGrades) => {
  const body: GradeResponse = { data: { nucleus } };
  res.json(body);
};

export async function save(req: Request, res: Response): Promise<void> {
  respond(res, await service.saveGrade(getUserId(req), cellOf(req), req.body));
}

export async function clear(req: Request, res: Response): Promise<void> {
  respond(res, await service.clearGrade(getUserId(req), cellOf(req)));
}
