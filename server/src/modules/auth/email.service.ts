import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { PublicUser, VerifyEmailInput } from '@gestora/shared/auth';
import { type Executor, getDb } from '../../config/db';
import { AppError, UnauthorizedError } from '../../core/errors/app-error';
import { logError } from '../../core/errors/log-error';
import { clearLoginFailures } from '../../core/middleware/rate-limit';
import { emailVerificationTokens, passwordResetTokens } from '../../db/schema/index';
import * as repo from './auth.repository';
import { claimAccount, issueSession, type CredentialsOptions, type Session } from './auth.service';
import {
  MailerError,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
  type Mailer,
} from './mailer';
import { hashPassword, unmatchableHash, verifyPassword } from './password';
import { hashToken } from './tokens';

export interface MailOptions {
  mailer: Mailer;
  /** Origen del client, sin barra final. */
  appUrl: string;
  now: Date;
}

const VERIFICATION = {
  table: emailVerificationTokens,
  path: 'verify-email',
  ttlMs: 60 * 60 * 1000,
  build: verificationEmail,
};

const RESET = {
  table: passwordResetTokens,
  path: 'reset-password',
  ttlMs: 30 * 60 * 1000,
  build: passwordResetEmail,
};

/**
 * Lo que tarda como mínimo "olvidé mi contraseña", exista o no la cuenta. Es más de lo que se le da
 * al envío (`MAIL_TIMEOUT_MS`), así el tiempo no dice si se mandó un mail.
 */
export const FORGOT_RESPONSE_MS = 4000;

type Recipient = Pick<PublicUser, 'id' | 'email'>;

/**
 * Guarda el hash de un token nuevo y manda el link. El token va en el fragmento de la dirección:
 * el navegador no se lo manda a ningún server, así no queda en los logs.
 */
async function sendLink(
  kind: typeof VERIFICATION | typeof RESET,
  user: Recipient,
  { mailer, appUrl, now }: MailOptions,
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await repo.saveMailToken(getDb(), kind.table, {
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + kind.ttlMs),
  });
  await mailer(kind.build(user, `${appUrl}/${kind.path}#token=${token}`));
}

/** Sin email ni link en el log. */
function logSendFailure(err: unknown): void {
  const event = 'auth.mail.send_failed';
  if (err instanceof MailerError) console.error(JSON.stringify({ event, reason: err.message }));
  else logError(event, err);
}

/** Al registrarse. Si no sale, la cuenta queda y se puede pedir de nuevo. */
export async function sendVerification(user: Recipient, options: MailOptions): Promise<void> {
  await sendLink(VERIFICATION, user, options).catch(logSendFailure);
}

export async function resendVerification(userId: string, options: MailOptions): Promise<void> {
  const user = await repo.findUserById(getDb(), userId);
  if (!user) throw new UnauthorizedError();
  if (user.emailVerified) return;
  try {
    await sendLink(VERIFICATION, user, options);
  } catch (err) {
    logSendFailure(err);
    throw new AppError(
      502,
      'MAIL_FAILED',
      'No se pudo enviar el mail. Probá de nuevo en unos minutos.',
    );
  }
}

/**
 * Responde igual, y tardando lo mismo, exista o no la cuenta y haya salido el mail o no. El envío se
 * espera antes de responder: en serverless lo que quede para después puede no correr nunca.
 */
export async function sendPasswordReset(
  email: string,
  options: MailOptions,
  durationMs: number,
): Promise<void> {
  const send = async () => {
    const user = await repo.findUserByEmail(getDb(), email);
    // A una demo nunca se le manda nada: su dirección no existe.
    if (user && !user.demoExpiresAt) await sendLink(RESET, user, options).catch(logSendFailure);
  };
  await Promise.all([send(), sleep(durationMs)]);
}

/**
 * Gasta el link y devuelve su cuenta, ya bloqueada: primero la cuenta y después el token, el mismo
 * orden que en todo lo demás.
 */
async function consumeLink(
  db: Executor,
  table: repo.MailTokenTable,
  token: string,
  now: Date,
): Promise<repo.UserRow | undefined> {
  const tokenHash = hashToken(token);
  const userId = await repo.findMailTokenOwner(db, table, tokenHash, now);
  if (!userId) return undefined;
  const user = await repo.lockUser(db, userId);
  return user && (await repo.consumeMailToken(db, table, tokenHash, now)) ? user : undefined;
}

const invalidLink = (purpose: string) =>
  new AppError(400, 'INVALID_TOKEN', `El link ${purpose} no es válido o venció. Pedí uno nuevo.`);

/**
 * El link solo no verifica: pide además la contraseña, así quien registra un email ajeno no consigue
 * que su dueña le verifique la cuenta. Es un reclamo más (`claimAccount`): lo abierto antes se cierra
 * y quien verificó recibe una sesión nueva.
 */
export async function verifyEmail(
  { token, password }: VerifyEmailInput,
  { passwordCost, now }: CredentialsOptions,
): Promise<Session> {
  const invalid = () => invalidLink('de verificación');
  const tokenHash = hashToken(token);
  const found = await repo.findMailTokenAccount(getDb(), emailVerificationTokens, tokenHash, now);
  if (!found) throw invalid();
  // Mientras el link siga vivo la contraseña no cambia: quien la cambia (`claimAccount`) lo borra.
  const hash = found.passwordHash ?? unmatchableHash(passwordCost);
  if (!(await verifyPassword(password, hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Esa no es la contraseña de esta cuenta.');
  }
  const session = await getDb().transaction(async (tx) => {
    const user = await consumeLink(tx, emailVerificationTokens, token, now);
    return user && issueSession(tx, await claimAccount(tx, user), now);
  });
  if (!session) throw invalid();
  return session;
}

export async function resetPassword(
  token: string,
  password: string,
  { passwordCost, mailer, appUrl, now }: MailOptions & { passwordCost: number },
): Promise<void> {
  const invalid = () => invalidLink('para cambiar la contraseña');
  // Antes de gastar bcrypt en un link que no existe o venció.
  const tokenHash = hashToken(token);
  if (!(await repo.findMailTokenOwner(getDb(), passwordResetTokens, tokenHash, now))) {
    throw invalid();
  }
  const passwordHash = await hashPassword(password, passwordCost);
  const account = await getDb().transaction(async (tx) => {
    const user = await consumeLink(tx, passwordResetTokens, token, now);
    return user && claimAccount(tx, user, { passwordHash });
  });
  if (!account) throw invalid();
  // La contraseña ya cambió: si esto falla, el pedido no puede decir que no.
  await clearLoginFailures(account.email).catch((err: unknown) =>
    logError('auth.reset.clear_login_failures_failed', err),
  );
  // El aviso, por si no fue ella. Tampoco puede hacer fallar el cambio.
  await mailer(passwordChangedEmail(account, `${appUrl}/forgot-password`)).catch(logSendFailure);
}
