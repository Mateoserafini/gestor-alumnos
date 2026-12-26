import type { CookieOptions, Request, Response } from 'express';
import { getEnv } from '../../config/env';

const REFRESH_COOKIE = 'refresh_token';

const options = (): CookieOptions => ({
  httpOnly: true,
  secure: getEnv().NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api/v1/auth',
});

export function readRefreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
}

export function setRefreshCookie(res: Response, token: string, expires: Date): void {
  res.cookie(REFRESH_COOKIE, token, { ...options(), expires });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, options());
}
