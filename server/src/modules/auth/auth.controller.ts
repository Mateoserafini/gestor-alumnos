import {
  authResponseSchema,
  loginInputSchema,
  registerInputSchema,
  type AuthResponse,
} from '@gestora/shared/auth';
import type { Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors/app-error';
import { endpoint } from '../../core/http/endpoint';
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

/** El refresh token va a la cookie; lo demás, al cuerpo. */
function startSession(res: Response, session: Session): AuthResponse {
  const { refreshToken } = session;
  if (refreshToken) setRefreshCookie(res, refreshToken.token, refreshToken.expiresAt);
  return { data: { user: session.user, accessToken: session.accessToken } };
}

export const register = ({ passwordCost, now }: AuthOptions) =>
  endpoint(
    { body: registerInputSchema, response: authResponseSchema, status: () => 201 },
    async ({ body, res }) =>
      startSession(res, await registerUser(body, { passwordCost, now: now() })),
  );

export const login = ({ passwordCost, now }: AuthOptions) =>
  endpoint(
    { body: loginInputSchema, response: authResponseSchema },
    async ({ body, res }) => startSession(res, await loginUser(body, { passwordCost, now: now() })),
  );

export const refresh = ({ now }: AuthOptions) =>
  endpoint({ response: authResponseSchema }, async ({ req, res }) => {
    try {
      return startSession(res, await refreshSession(readRefreshCookie(req), now()));
    } catch (err) {
      // La cookie que ya no sirve se borra; ante una falla del server se conserva.
      if (err instanceof AppError && err.status === 401) clearRefreshCookie(res);
      throw err;
    }
  });

export const logout = endpoint(
  { response: z.void(), status: () => 204 },
  async ({ req, res }) => {
    await logoutSession(readRefreshCookie(req));
    clearRefreshCookie(res);
  },
);
