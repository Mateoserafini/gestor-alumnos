import {
  authConfigResponseSchema,
  authResponseSchema,
  forgotPasswordInputSchema,
  googleSignInInputSchema,
  loginInputSchema,
  registerInputSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
  type AuthResponse,
} from '@gestora/shared/auth';
import type { Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors/app-error';
import { endpoint } from '../../core/http/endpoint';
import { refundDemoAttempt } from '../../core/middleware/rate-limit';
import { getUserId } from '../../core/middleware/require-auth';
import {
  clearGoogleNonce,
  clearRefreshCookie,
  readGoogleNonce,
  readRefreshCookie,
  setGoogleNonce,
  setRefreshCookie,
} from './auth.cookies';
import {
  googleRejected,
  googleSignIn,
  loginUser,
  logoutAllSessions,
  logoutSession,
  refreshSession,
  registerUser,
  type Session,
} from './auth.service';
import { createDemoAccount } from './demo.service';
import {
  resendVerification,
  resetPassword,
  sendPasswordReset,
  sendVerification,
  verifyEmail,
  type MailOptions,
} from './email.service';
import type { GoogleIdentity, GoogleVerifier } from './google-verifier';
import type { Mailer } from './mailer';

export interface AuthOptions {
  passwordCost: number;
  now: () => Date;
  /** Nulo: no se pueden mandar mails. */
  mailer: Mailer | null;
  /** Origen del client, sin barra final. */
  appUrl: string;
  /** Lo que tarda como mínimo "olvidé mi contraseña". */
  forgotResponseMs: number;
  google: { clientId: string; verify: GoogleVerifier } | null;
}

const unavailable = (message: string) => new AppError(503, 'SERVICE_UNAVAILABLE', message);

const NO_RESET = 'La recuperación de contraseña todavía no está disponible.';

/** Con qué se manda un link; sin mailer, el pedido responde 503 con `message`. */
function mailOf({ mailer, appUrl, now }: AuthOptions, message: string): MailOptions {
  if (!mailer) throw unavailable(message);
  return { mailer, appUrl, now: now() };
}

/** El refresh token va a la cookie; lo demás, al cuerpo. */
function startSession(res: Response, session: Session): AuthResponse {
  const { refreshToken } = session;
  if (refreshToken) setRefreshCookie(res, refreshToken.token, refreshToken.expiresAt);
  return { data: { user: session.user, accessToken: session.accessToken } };
}

export const config = ({ mailer, google }: AuthOptions) =>
  endpoint({ response: authConfigResponseSchema }, ({ req, res }) => ({
    data: {
      register: mailer !== null,
      passwordReset: mailer !== null,
      google: google && { clientId: google.clientId, nonce: setGoogleNonce(req, res) },
    },
  }));

export const register = (options: AuthOptions) =>
  endpoint(
    { body: registerInputSchema, response: authResponseSchema, status: () => 201 },
    async ({ body, res }) => {
      // Antes de crearla: sin mail, la cuenta no se podría verificar nunca.
      const mail = mailOf(options, 'Crear una cuenta con email todavía no está disponible.');
      const { passwordCost } = options;
      const session = await registerUser(body, { passwordCost, now: mail.now });
      await sendVerification(session.user, mail);
      return startSession(res, session);
    },
  );

export const demo = ({ now }: AuthOptions) =>
  endpoint({ response: authResponseSchema, status: () => 201 }, async ({ req, res }) => {
    try {
      return startSession(res, await createDemoAccount(now()));
    } catch (err) {
      // Ocupado o lleno: no se creó nada.
      if (err instanceof AppError && err.status === 503) await refundDemoAttempt(req);
      throw err;
    }
  });

/** Firma, emisor, audiencia y vencimiento por Google; el `nonce`, por la cookie. */
async function identify(
  verify: GoogleVerifier,
  credential: string,
  nonce: string | undefined,
): Promise<GoogleIdentity> {
  let reason = 'nonce';
  try {
    const identity = await verify(credential);
    if (nonce && identity.nonce === nonce) return identity;
  } catch (err) {
    reason = (err as { code?: string }).code ?? (err as Error).name;
  }
  // Solo el motivo: nunca el token ni lo que trae.
  console.warn(JSON.stringify({ event: 'auth.google.rejected', reason }));
  throw googleRejected();
}

export const google = ({ google: options, now }: AuthOptions) =>
  endpoint(
    { body: googleSignInInputSchema, response: authResponseSchema },
    async ({ body, req, res }) => {
      if (!options) throw unavailable('El ingreso con Google todavía no está disponible.');
      const identity = await identify(options.verify, body.credential, readGoogleNonce(req));
      const session = await googleSignIn(identity, now());
      clearGoogleNonce(res);
      return startSession(res, session);
    },
  );

export const verify = ({ passwordCost, now }: AuthOptions) =>
  endpoint({ body: verifyEmailInputSchema, response: authResponseSchema }, async ({ body, res }) =>
    startSession(res, await verifyEmail(body, { passwordCost, now: now() })),
  );

export const resend = (options: AuthOptions) =>
  endpoint({ response: z.void(), status: () => 204 }, async ({ req }) => {
    const mail = mailOf(options, 'El envío de mails todavía no está disponible.');
    await resendVerification(getUserId(req), mail);
  });

export const forgot = (options: AuthOptions) =>
  endpoint(
    { body: forgotPasswordInputSchema, response: z.void(), status: () => 204 },
    ({ body }) =>
      sendPasswordReset(body.email, mailOf(options, NO_RESET), options.forgotResponseMs),
  );

export const reset = (options: AuthOptions) =>
  endpoint(
    { body: resetPasswordInputSchema, response: z.void(), status: () => 204 },
    async ({ body }) => {
      const mail = mailOf(options, NO_RESET);
      const { passwordCost } = options;
      await resetPassword(body.token, body.password, { passwordCost, ...mail });
    },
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

/** Va después de `requireAuth`. */
export const logoutAll = endpoint(
  { response: z.void(), status: () => 204 },
  async ({ req, res }) => {
    await logoutAllSessions(getUserId(req));
    clearRefreshCookie(res);
  },
);
