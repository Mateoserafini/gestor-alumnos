import { randomBytes } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import { getEnv, isProduction } from '../../config/env';
import { hashToken } from './tokens';

const REFRESH_COOKIE = 'refresh_token';

const options = (): CookieOptions => ({
  httpOnly: true,
  secure: isProduction({ NODE_ENV: getEnv().NODE_ENV, VERCEL: process.env.VERCEL }),
  sameSite: 'lax',
  path: '/api/v1/auth',
});

function readCookie(req: Request, name: string): string | undefined {
  const value: unknown = req.cookies?.[name];
  return typeof value === 'string' && value ? value : undefined;
}

export const readRefreshCookie = (req: Request) => readCookie(req, REFRESH_COOKIE);

export function setRefreshCookie(res: Response, token: string, expires: Date): void {
  res.cookie(REFRESH_COOKIE, token, { ...options(), expires });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, options());
}

const NONCE_COOKIE = 'google_nonce';

/**
 * El navegador guarda un secreto en una cookie y Google firma su hash como `nonce`: un ID token
 * robado no sirve en otro navegador, ni fabricando la cookie con lo que dice el token.
 */
export function setGoogleNonce(req: Request, res: Response): string {
  // Se conserva el que ya hay: dos pestañas de ingreso comparten la cookie.
  const secret = readCookie(req, NONCE_COOKIE) ?? randomBytes(32).toString('base64url');
  res.cookie(NONCE_COOKIE, secret, options());
  return hashToken(secret);
}

/** El `nonce` que tiene que traer el token de este navegador. */
export function readGoogleNonce(req: Request): string | undefined {
  const secret = readCookie(req, NONCE_COOKIE);
  return secret && hashToken(secret);
}

export function clearGoogleNonce(res: Response): void {
  res.clearCookie(NONCE_COOKIE, options());
}
