import type { AuthResponse } from '@gestora/shared/auth';
import type { Request, Response } from 'express';
import { AppError } from '../../core/errors/app-error';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './auth.cookies';
import {
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  type Session,
} from './auth.service';

export interface AuthOptions {
  passwordCost: number;
  now: () => Date;
}

function sendSession(res: Response, status: number, session: Session): void {
  const { refreshToken } = session;
  if (refreshToken) setRefreshCookie(res, refreshToken.token, refreshToken.expiresAt);
  const body: AuthResponse = { data: { user: session.user, accessToken: session.accessToken } };
  res.status(status).json(body);
}

export function register({ passwordCost, now }: AuthOptions) {
  return async (req: Request, res: Response): Promise<void> => {
    sendSession(res, 201, await registerUser(req.body, { passwordCost, now: now() }));
  };
}

export function login({ passwordCost, now }: AuthOptions) {
  return async (req: Request, res: Response): Promise<void> => {
    sendSession(res, 200, await loginUser(req.body, { passwordCost, now: now() }));
  };
}

export function refresh({ now }: AuthOptions) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      sendSession(res, 200, await refreshSession(readRefreshCookie(req), now()));
    } catch (err) {
      // La cookie que ya no sirve se borra; ante una falla del server se conserva.
      if (err instanceof AppError && err.status === 401) clearRefreshCookie(res);
      throw err;
    }
  };
}

export async function logout(req: Request, res: Response): Promise<void> {
  await logoutSession(readRefreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
}
