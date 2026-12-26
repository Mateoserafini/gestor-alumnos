import {
  listCoursesQuerySchema,
  type CourseResponse,
  type CoursesResponse,
} from '@gestora/shared/courses';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError } from '../../core/errors/app-error';
import { getUserId } from '../../core/middleware/require-auth';
import * as service from './courses.service';

/** Un id mal formado responde lo mismo que un curso que no existe. */
export function courseIdOf(req: Request): string {
  const id = z.uuid().safeParse(req.params.courseId);
  if (!id.success) throw new NotFoundError();
  return id.data;
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = listCoursesQuerySchema.parse(req.query);
  const body: CoursesResponse = {
    data: { courses: await service.listCourses(getUserId(req), query) },
  };
  res.json(body);
}

export async function create(req: Request, res: Response): Promise<void> {
  const body: CourseResponse = {
    data: { course: await service.createCourse(getUserId(req), req.body) },
  };
  res.status(201).json(body);
}

export async function show(req: Request, res: Response): Promise<void> {
  const body: CourseResponse = {
    data: { course: await service.getCourse(getUserId(req), courseIdOf(req)) },
  };
  res.json(body);
}

export async function update(req: Request, res: Response): Promise<void> {
  const body: CourseResponse = {
    data: { course: await service.updateCourse(getUserId(req), courseIdOf(req), req.body) },
  };
  res.json(body);
}

export async function archive(req: Request, res: Response): Promise<void> {
  const body: CourseResponse = {
    data: { course: await service.archiveCourse(getUserId(req), courseIdOf(req)) },
  };
  res.json(body);
}

export async function restore(req: Request, res: Response): Promise<void> {
  const body: CourseResponse = {
    data: { course: await service.restoreCourse(getUserId(req), courseIdOf(req)) },
  };
  res.json(body);
}

export async function reorder(req: Request, res: Response): Promise<void> {
  const body: CoursesResponse = {
    data: { courses: await service.reorderCourses(getUserId(req), req.body.courseIds) },
  };
  res.json(body);
}
