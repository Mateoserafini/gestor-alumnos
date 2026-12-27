import { and, eq, getTableColumns, gt, isNotNull, lte, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import {
  emailVerificationTokens,
  passwordResetTokens,
  refreshTokens,
  users,
} from '../../db/schema/index';

/** Todo menos el hash de la contraseña: solo lo necesitan el login y la verificación. */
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

export async function findUserByGoogleId(
  db: Executor,
  googleId: string,
): Promise<UserRow | undefined> {
  const [row] = await db
    .select(accountColumns)
    .from(users)
    .where(eq(users.googleId, googleId))
    .limit(1);
  return row;
}

/** Como `lockUser`, con el hash: el login lo vuelve a mirar antes de abrir la sesión. */
export async function lockUserWithPassword(db: Executor, id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).for('no key update');
  return row;
}

export async function insertUser(
  db: Executor,
  values: Pick<typeof users.$inferInsert, 'name' | 'email'> &
    Partial<
      Pick<
        typeof users.$inferInsert,
        'passwordHash' | 'googleId' | 'emailVerified' | 'demoExpiresAt'
      >
    >,
): Promise<UserRow> {
  const [row] = await db.insert(users).values(values).returning(accountColumns);
  return row!;
}

export async function updateUser(
  db: Executor,
  id: string,
  values: Partial<
    Pick<
      typeof users.$inferInsert,
      'id' | 'name' | 'theme' | 'accentColor' | 'passwordHash' | 'googleId' | 'emailVerified'
    >
  >,
): Promise<UserRow | undefined> {
  const [row] = await db
    .update(users)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(accountColumns);
  return row;
}

/** Demos que todavía no vencieron. */
export const countLiveDemos = (db: Executor, now: Date): Promise<number> =>
  db.$count(users, gt(users.demoExpiresAt, now));

/**
 * Borra un lote de demos vencidas; sus datos se van en cascada. La condición exige que sea una demo
 * y que haya vencido: una cuenta real no la cumple nunca. `skip locked`: no espera a nadie.
 */
export async function deleteExpiredDemos(db: Executor, now: Date, limit: number): Promise<void> {
  const expired = and(isNotNull(users.demoExpiresAt), lte(users.demoExpiresAt, now));
  await db.execute(sql`
    delete from ${users} where ${users.id} = any(array(
      select ${users.id} from ${users} where ${expired}
      order by ${users.demoExpiresAt} limit ${limit} for update skip locked
    )) and ${expired}
  `);
}

/**
 * Borra esa cuenta solo si es una demo: una real no cumple la condición, venga de donde venga el id.
 * Sus datos y sesiones se van en cascada.
 */
export async function deleteDemo(db: Executor, userId: string): Promise<void> {
  await db.delete(users).where(and(eq(users.id, userId), isNotNull(users.demoExpiresAt)));
}

export async function deleteRevokedRefreshTokens(
  db: Executor,
  userId: string,
  before: Date,
): Promise<void> {
  await db
    .delete(refreshTokens)
    .where(and(eq(refreshTokens.userId, userId), lte(refreshTokens.revokedAt, before)));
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

/** Las dos tablas de links por mail tienen la misma forma. */
export type MailTokenTable = typeof emailVerificationTokens | typeof passwordResetTokens;

export async function saveMailToken(
  db: Executor,
  table: MailTokenTable,
  { userId, tokenHash, expiresAt }: { userId: string; tokenHash: string; expiresAt: Date },
): Promise<void> {
  await db
    .insert(table)
    .values({ userId, tokenHash, expiresAt })
    .onConflictDoUpdate({ target: table.userId, set: { tokenHash, expiresAt } });
}

const alive = (table: MailTokenTable, tokenHash: string, now: Date) =>
  and(eq(table.tokenHash, tokenHash), gt(table.expiresAt, now));

export async function findMailTokenOwner(
  db: Executor,
  table: MailTokenTable,
  tokenHash: string,
  now: Date,
): Promise<string | undefined> {
  const [row] = await db
    .select({ userId: table.userId })
    .from(table)
    .where(alive(table, tokenHash, now));
  return row?.userId;
}

/** La cuenta de un link vigente, con lo que hace falta para pedirle la contraseña. */
export async function findMailTokenAccount(
  db: Executor,
  table: MailTokenTable,
  tokenHash: string,
  now: Date,
) {
  const [row] = await db
    .select({ email: users.email, passwordHash: users.passwordHash })
    .from(table)
    .innerJoin(users, eq(users.id, table.userId))
    .where(alive(table, tokenHash, now));
  return row;
}

/** Borra y dice si estaba: de dos pedidos a la vez, lo consume uno solo. */
export async function consumeMailToken(
  db: Executor,
  table: MailTokenTable,
  tokenHash: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .delete(table)
    .where(alive(table, tokenHash, now))
    .returning({ userId: table.userId });
  return rows.length > 0;
}

export async function deleteSessionsAndMailTokens(db: Executor, userId: string): Promise<void> {
  await deleteAllRefreshTokens(db, userId);
  for (const table of [emailVerificationTokens, passwordResetTokens]) {
    await db.delete(table).where(eq(table.userId, userId));
  }
}
