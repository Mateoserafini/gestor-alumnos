import type { UserResponse } from '@gestora/shared/auth';
import type { Request, Response } from 'express';
import { getUserId } from '../../core/middleware/require-auth';
import { getProfile, updateProfile } from './me.service';

export async function show(req: Request, res: Response): Promise<void> {
  const body: UserResponse = { data: { user: await getProfile(getUserId(req)) } };
  res.json(body);
}

export async function update(req: Request, res: Response): Promise<void> {
  const body: UserResponse = { data: { user: await updateProfile(getUserId(req), req.body) } };
  res.json(body);
}
