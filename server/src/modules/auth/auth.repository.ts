import { and, eq, getTableColumns, lte } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { refreshTokens, users } from '../../db/schema/index';

/** Todo menos el hash de la contraseña: solo `findUserByEmail`, para el login, lo lee. */
const { passwordHash: _passwordHash, ...accountColumns } = getTableColumns(users);

export type UserRow = Omit<typeof users.$inferSelect, 'passwordHash'>;

export async function findUserByEmail(db: Executor, email: string) {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

export async function findUserById(db: Executor, id: string): Promise<UserRow | undefined> {
  const [row] = await db.select(accountColumns).from(users).where(eq(users.id, id)).limit(1);
  return row;
}

/**
 * Bloquea a la usuaria hasta el fin de la transacción. Refresh, logout y reuso la bloquean antes de
 * tocar sus tokens, así van de a uno. `no key update` no frena las altas que la referencian.
 */
export async function lockUser(db: Executor, id: string): Promise<UserRow | undefined> {
  const [row] = await db
    .select(accountColumns)
    .from(users)
    .where(eq(users.id, id))
    .for('no key update');
  return row;
}

export async function insertUser(
  db: Executor,
  values: { name: string; email: string; passwordHash: string },
): Promise<UserRow> {
  const [row] = await db.insert(users).values(values).returning(accountColumns);
  return row!;
}

export async function updateUser(
  db: Executor,
  id: string,
  values: Partial<Pick<UserRow, 'name' | 'theme' | 'accentColor'>>,
): Promise<UserRow | undefined> {
  const [row] = await db
    .update(users)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(accountColumns);
  return row;
}

export async function insertRefreshToken(
  db: Executor,
  values: { userId: string; tokenHash: string; expiresAt: Date; familyId?: string },
): Promise<void> {
  await db.insert(refreshTokens).values(values);
}

export async function findRefreshToken(db: Executor, tokenHash: string) {
  const [row] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return row;
}

export async function revokeRefreshToken(db: Executor, id: string, now: Date): Promise<void> {
  await db.update(refreshTokens).set({ revokedAt: now }).where(eq(refreshTokens.id, id));
}

/** Logout: se borra en vez de revocarse, así nunca entra en la tolerancia de la rotación. */
export async function deleteRefreshTokenFamily(
  db: Executor,
  userId: string,
  familyId: string,
): Promise<void> {
  await db
    .delete(refreshTokens)
    .where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.familyId, familyId)));
}

/** Reuso detectado: se borran todos, por la misma razón. */
export async function deleteAllRefreshTokens(db: Executor, userId: string): Promise<void> {
  await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
}

export async function deleteExpiredRefreshTokens(
  db: Executor,
  userId: string,
  now: Date,
): Promise<void> {
  await db
    .delete(refreshTokens)
    .where(and(eq(refreshTokens.userId, userId), lte(refreshTokens.expiresAt, now)));
}
