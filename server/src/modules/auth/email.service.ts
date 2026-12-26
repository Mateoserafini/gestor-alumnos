import { randomBytes } from 'node:crypto';
import type { PublicUser } from '@gestora/shared/auth';
import { type Executor, getDb } from '../../config/db';
import { AppError, UnauthorizedError } from '../../core/errors/app-error';
import { logError } from '../../core/errors/log-error';
import { clearLoginFailures } from '../../core/middleware/rate-limit';
import { emailVerificationTokens, passwordResetTokens } from '../../db/schema/index';
import * as repo from './auth.repository';
import { claimAccount } from './auth.service';
import { MailerError, passwordResetEmail, verificationEmail, type Mailer } from './mailer';
import { hashPassword } from './password';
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

type Recipient = Pick<PublicUser, 'id' | 'email' | 'name'>;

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

/** Responde igual exista o no la cuenta, haya salido el mail o no. */
export async function sendPasswordReset(email: string, options: MailOptions): Promise<void> {
  const user = await repo.findUserByEmail(getDb(), email);
  if (user) await sendLink(RESET, user, options).catch(logSendFailure);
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

export async function verifyEmail(token: string, now: Date): Promise<void> {
  const done = await getDb().transaction(async (tx) => {
    const user = await consumeLink(tx, emailVerificationTokens, token, now);
    if (user) await repo.updateUser(tx, user.id, { emailVerified: true });
    return Boolean(user);
  });
  if (!done) throw invalidLink('de verificación');
}

export async function resetPassword(
  token: string,
  password: string,
  { passwordCost, now }: { passwordCost: number; now: Date },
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
  await clearLoginFailures(account.email);
}
