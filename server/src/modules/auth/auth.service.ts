import { randomUUID } from 'node:crypto';
import type { LoginInput, PublicUser, RegisterInput, Theme } from '@gestora/shared/auth';
import { type Executor, getDb, isUniqueViolation } from '../../config/db';
import { AppError, UnauthorizedError } from '../../core/errors/app-error';
import * as repo from './auth.repository';
import type { GoogleIdentity } from './google-verifier';
import { hashPassword, unmatchableHash, verifyPassword } from './password';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  successorIdOf,
  verifyRefreshToken,
} from './tokens';

export interface Session {
  user: PublicUser;
  accessToken: string;
  /** Sin él, la cookie que ya tiene el navegador se deja como está. */
  refreshToken?: { token: string; expiresAt: Date };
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
    emailVerified: user.emailVerified,
    theme: user.theme as Theme,
    accentColor: user.accentColor,
    ...(user.demoExpiresAt && { demoExpiresAt: user.demoExpiresAt.toISOString() }),
  };
}

/** `rotation` solo al rotar: el sucesor es fijo y sigue en la familia. */
export async function issueSession(
  db: Executor,
  user: repo.UserRow,
  now: Date,
  rotation?: { jti: string; familyId: string },
): Promise<Session> {
  // Sin cron: al emitir una sesión se borran los tokens vencidos de este usuario.
  await repo.deleteExpiredRefreshTokens(db, user.id, now);
  const accessToken = await signAccessToken(user.id, user.demoExpiresAt);
  const refreshToken = await signRefreshToken(user.id, now, rotation?.jti, user.demoExpiresAt);
  await repo.insertRefreshToken(db, {
    userId: user.id,
    tokenHash: hashToken(refreshToken.token),
    expiresAt: refreshToken.expiresAt,
    familyId: rotation?.familyId,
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
  const user = await repo.findUserByEmail(getDb(), input.email);
  const matches = await verifyPassword(
    input.password,
    user?.passwordHash ?? unmatchableHash(passwordCost),
  );
  if (!user || !matches) throw invalidCredentials();
  return getDb().transaction(async (tx) => {
    // Si la contraseña cambió mientras se comprobaba (recuperación o Google), no hay sesión.
    const current = await repo.lockUserWithPassword(tx, user.id);
    if (current?.passwordHash !== user.passwordHash) throw invalidCredentials();
    return issueSession(tx, current, now);
  });
}

const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'Email o contraseña incorrectos.');

/**
 * Quien prueba que el email es suyo (link de recuperación, Google, o link de verificación más la
 * contraseña) se queda con la cuenta: se cierran las sesiones y los links anteriores. Si nunca se
 * había verificado, pudo crearla otra persona: además cambia de id, así tampoco sirve un access
 * token ya emitido (los cursos la siguen).
 */
export async function claimAccount(
  db: Executor,
  user: repo.UserRow,
  values: { passwordHash?: string | null; googleId?: string; name?: string } = {},
): Promise<repo.UserRow> {
  await repo.deleteSessionsAndMailTokens(db, user.id);
  const claimed = await repo.updateUser(db, user.id, {
    ...values,
    ...(!user.emailVerified && { id: randomUUID(), emailVerified: true }),
  });
  return claimed!;
}

export const googleRejected = () =>
  new AppError(
    401,
    'GOOGLE_REJECTED',
    'No se pudo iniciar sesión con Google. Recargá la página y probá de nuevo.',
  );

/** Primero por el id de Google y después por el email, que Google ya verificó. */
async function googleAccount(db: Executor, identity: GoogleIdentity): Promise<repo.UserRow> {
  const { googleId, email, name } = identity;
  const linked = await repo.findUserByGoogleId(db, googleId);
  if (linked) return linked;
  const found = await repo.findUserByEmail(db, email);
  if (!found) return repo.insertUser(db, { email, name, googleId, emailVerified: true });
  const user = await repo.lockUser(db, found.id);
  // Otro ingreso a la vez la reclamó y cambió de id: se busca de nuevo.
  if (!user) return googleAccount(db, identity);
  // Ya enlazada a otra cuenta de Google: no se vuelve a enlazar en silencio.
  if (user.googleId && user.googleId !== googleId) throw googleRejected();
  if (user.googleId) return user;
  if (user.emailVerified) return (await repo.updateUser(db, user.id, { googleId }))!;
  return claimAccount(db, user, { googleId, name, passwordHash: null });
}

export async function googleSignIn(
  identity: GoogleIdentity,
  now: Date,
  retry = true,
): Promise<Session> {
  try {
    return await getDb().transaction(async (tx) =>
      issueSession(tx, await googleAccount(tx, identity), now),
    );
  } catch (err) {
    // Otro primer ingreso a la vez creó la cuenta: ahora se la encuentra.
    const raced =
      isUniqueViolation(err, 'users_email_unique') ||
      isUniqueViolation(err, 'users_google_id_unique');
    if (raced && retry) return googleSignIn(identity, now, false);
    throw err;
  }
}

/** Un token rotado hace menos de esto se acepta otra vez (respuesta abortada, dos pestañas). */
const REUSE_GRACE_MS = 30_000;

const invalidSession = () =>
  new AppError(401, 'INVALID_SESSION', 'La sesión expiró. Volvé a iniciar sesión.');

/**
 * Repetición de un token rotado hace poco: devuelve su sucesor, sin crear nada. Si el sucesor ya se
 * rotó, el navegador tiene una cookie más nueva: solo se le da acceso. Sin sucesor no hay sesión.
 */
async function replaySession(
  db: Executor,
  user: repo.UserRow,
  rotatedAt: Date,
  jti: string,
): Promise<Session | null> {
  const successor = await signRefreshToken(user.id, rotatedAt, jti, user.demoExpiresAt);
  const row = await repo.findRefreshToken(db, hashToken(successor.token));
  if (!row) return null;
  return {
    user: toPublicUser(user),
    accessToken: await signAccessToken(user.id, user.demoExpiresAt),
    refreshToken: row.revokedAt ? undefined : successor,
  };
}

export async function refreshSession(token: string | undefined, now: Date): Promise<Session> {
  if (!token) throw invalidSession();
  let userId: string;
  try {
    userId = await verifyRefreshToken(token);
  } catch {
    throw invalidSession();
  }
  const tokenHash = hashToken(token);

  // El 401 se lanza después: adentro desharía el cierre de sesiones por reuso.
  const session = await getDb().transaction(async (tx): Promise<Session | null> => {
    const user = await repo.lockUser(tx, userId);
    const stored = await repo.findRefreshToken(tx, tokenHash);
    // Vencido: 401 sin tratarlo como robo.
    if (!user || !stored || stored.expiresAt <= now) return null;

    const jti = successorIdOf(tokenHash);
    if (!stored.revokedAt) {
      await repo.revokeRefreshToken(tx, stored.id, now);
      // En una demo las ya rotadas no se juntan: sus datos son inventados y cada fila ocupa lugar.
      if (user.demoExpiresAt) {
        const before = new Date(now.getTime() - REUSE_GRACE_MS);
        await repo.deleteRevokedRefreshTokens(tx, userId, before);
      }
      return issueSession(tx, user, now, { jti, familyId: stored.familyId });
    }
    if (now.getTime() - stored.revokedAt.getTime() < REUSE_GRACE_MS) {
      return replaySession(tx, user, stored.revokedAt, jti);
    }
    // Posible robo: se cierran todas las sesiones. El log lleva solo el id interno.
    console.warn(JSON.stringify({ event: 'auth.refresh.reuse_detected', userId }));
    await repo.deleteAllRefreshTokens(tx, userId);
    return null;
  });

  if (!session) throw invalidSession();
  return session;
}

/**
 * Cierra las sesiones de todos los dispositivos. Los access tokens ya emitidos no se revocan: sirven
 * hasta que vencen. Salir de una demo, por acá o por `logoutSession`, la borra y libera su lugar.
 */
export async function logoutAllSessions(userId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    if (!(await repo.lockUser(tx, userId))) throw new UnauthorizedError();
    await repo.deleteAllRefreshTokens(tx, userId);
    await repo.deleteDemo(tx, userId);
  });
}

/** Cierra la sesión entera: el token presentado, sus antecesores y sus sucesores. */
export async function logoutSession(token: string | undefined): Promise<void> {
  if (!token) return;
  const db = getDb();
  const stored = await repo.findRefreshToken(db, hashToken(token));
  if (!stored) return;
  await db.transaction(async (tx) => {
    await repo.lockUser(tx, stored.userId);
    await repo.deleteRefreshTokenFamily(tx, stored.userId, stored.familyId);
    await repo.deleteDemo(tx, stored.userId);
  });
}
