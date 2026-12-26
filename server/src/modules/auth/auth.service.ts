import type { LoginInput, PublicUser, RegisterInput, Theme } from '@gestora/shared/auth';
import { type Executor, getDb, isUniqueViolation } from '../../config/db';
import { AppError } from '../../core/errors/app-error';
import * as repo from './auth.repository';
import { hashPassword, unmatchableHash, verifyPassword } from './password';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from './tokens';

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: { token: string; expiresAt: Date };
}

export interface CredentialsOptions {
  passwordCost: number;
  now: Date;
}

/** Lo único del usuario que sale de la API. */
export function toPublicUser(user: repo.UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    theme: user.theme as Theme,
    accentColor: user.accentColor,
  };
}

async function issueSession(db: Executor, user: repo.UserRow, now: Date): Promise<Session> {
  // Sin cron: al emitir una sesión se borran los tokens vencidos de este usuario.
  await repo.deleteExpiredRefreshTokens(db, user.id, now);
  const accessToken = await signAccessToken(user.id);
  const refreshToken = await signRefreshToken(user.id, now);
  await repo.insertRefreshToken(db, {
    userId: user.id,
    tokenHash: hashToken(refreshToken.token),
    expiresAt: refreshToken.expiresAt,
  });
  return { user: toPublicUser(user), accessToken, refreshToken };
}

const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'Ya existe una cuenta con ese email.');

export async function registerUser(
  input: RegisterInput,
  { passwordCost, now }: CredentialsOptions,
): Promise<Session> {
  const passwordHash = await hashPassword(input.password, passwordCost);
  try {
    return await getDb().transaction(async (tx) => {
      const user = await repo.insertUser(tx, {
        name: input.name,
        email: input.email,
        passwordHash,
      });
      return issueSession(tx, user, now);
    });
  } catch (err) {
    if (isUniqueViolation(err, 'users_email_unique')) throw emailTaken();
    throw err;
  }
}

export async function loginUser(
  input: LoginInput,
  { passwordCost, now }: CredentialsOptions,
): Promise<Session> {
  const db = getDb();
  const user = await repo.findUserByEmail(db, input.email);
  const matches = await verifyPassword(
    input.password,
    user?.passwordHash ?? unmatchableHash(passwordCost),
  );
  if (!user || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email o contraseña incorrectos.');
  }
  return issueSession(db, user, now);
}

/** Un token rotado hace menos de esto se acepta otra vez (respuesta abortada, dos pestañas). */
const REUSE_GRACE_MS = 30_000;

const invalidSession = () =>
  new AppError(401, 'INVALID_SESSION', 'La sesión expiró. Volvé a iniciar sesión.');

type RefreshOutcome = { kind: 'session'; session: Session } | { kind: 'gone' } | { kind: 'reuse' };

export async function refreshSession(token: string | undefined, now: Date): Promise<Session> {
  if (!token) throw invalidSession();
  try {
    await verifyRefreshToken(token);
  } catch {
    throw invalidSession();
  }

  const db = getDb();
  const tokenHash = hashToken(token);
  const stored = await repo.findRefreshToken(db, tokenHash);
  // Vencido: 401 sin tratarlo como robo.
  if (!stored || stored.expiresAt <= now) throw invalidSession();

  const outcome = await db.transaction(async (tx): Promise<RefreshOutcome> => {
    // El update bloquea la fila: de dos pedidos a la vez, solo uno la rota.
    if (!(await repo.revokeRefreshToken(tx, tokenHash, now))) {
      const current = await repo.findRefreshToken(tx, tokenHash);
      // Un logout simultáneo la borró: no es reuso.
      if (!current) return { kind: 'gone' };
      if (!current.revokedAt || now.getTime() - current.revokedAt.getTime() >= REUSE_GRACE_MS) {
        return { kind: 'reuse' };
      }
    }
    const user = await repo.findUserById(tx, stored.userId);
    if (!user) return { kind: 'gone' };
    return { kind: 'session', session: await issueSession(tx, user, now) };
  });

  if (outcome.kind === 'session') return outcome.session;
  if (outcome.kind === 'reuse') {
    // Posible robo: se cierran todas las sesiones. El log lleva solo el id interno.
    console.warn(
      JSON.stringify({ event: 'auth.refresh.reuse_detected', userId: stored.userId }),
    );
    await repo.deleteAllRefreshTokens(db, stored.userId);
  }
  throw invalidSession();
}

export async function logoutSession(token: string | undefined): Promise<void> {
  if (token) await repo.deleteRefreshToken(getDb(), hashToken(token));
}
