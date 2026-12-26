import {
  listStudentsQuerySchema,
  type Student,
  type StudentResponse,
  type StudentsResponse,
} from '@gestora/shared/students';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError } from '../../core/errors/app-error';
import { getUserId } from '../../core/middleware/require-auth';
import { courseIdOf } from '../courses/courses.controller';
import * as service from './students.service';

/** Un id mal formado responde lo mismo que un alumno que no existe. */
export function studentIdOf(req: Request): string {
  const id = z.uuid().safeParse(req.params.studentId);
  if (!id.success) throw new NotFoundError();
  return id.data;
}

const respond = (res: Response, student: Student, status = 200) => {
  const body: StudentResponse = { data: { student } };
  res.status(status).json(body);
};

export async function list(req: Request, res: Response): Promise<void> {
  const courseId = courseIdOf(req);
  const query = listStudentsQuerySchema.parse(req.query);
  const body: StudentsResponse = {
    data: { students: await service.listStudents(getUserId(req), courseId, query) },
  };
  res.json(body);
}

export async function create(req: Request, res: Response): Promise<void> {
  respond(res, await service.createStudent(getUserId(req), courseIdOf(req), req.body), 201);
}

export async function show(req: Request, res: Response): Promise<void> {
  respond(res, await service.getStudent(getUserId(req), studentIdOf(req)));
}

export async function update(req: Request, res: Response): Promise<void> {
  respond(res, await service.updateStudent(getUserId(req), studentIdOf(req), req.body));
}

export async function archive(req: Request, res: Response): Promise<void> {
  respond(res, await service.archiveStudent(getUserId(req), studentIdOf(req)));
}

export async function restore(req: Request, res: Response): Promise<void> {
  respond(res, await service.restoreStudent(getUserId(req), studentIdOf(req)));
}
