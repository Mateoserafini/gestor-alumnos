// La cuenta demo de producción (la corre `scripts/seed-demo-prod.mjs`). Rehace solo esa cuenta.
import { isDeepStrictEqual } from 'node:util';
import { registerInputSchema } from '@gestora/shared/auth';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Executor } from '../config/db';
import { insertUser, updateUser } from '../modules/auth/auth.repository';
import { hashPassword, PASSWORD_COST } from '../modules/auth/password';
import * as schema from './schema/index';
import { loadDemoData } from './seed-data';
import { DEMO_PASSWORD } from './seed-dev';

export const DEMO_PROD_EMAIL = 'demo@gestora-alumnos.matuserafini.com';

/** La que se va a usar en producción: la misma regla que al registrarse, y nunca la local. */
export function assertDemoPassword(password: string | undefined): string {
  const refuse = (reason: string) => {
    throw new Error(`No se crea la cuenta demo: ${reason}`);
  };
  if (!password) return refuse('falta DEMO_PASSWORD.');
  if (password === DEMO_PASSWORD) {
    return refuse('es la contraseña de la cuenta demo local, que está en el repositorio.');
  }
  const result = registerInputSchema.shape.password.safeParse(password);
  if (!result.success) return refuse(result.error.issues[0]!.message);
  return password;
}

/** Cuántas filas tiene todo lo que no es de la cuenta demo. */
async function countOtherRows(db: Executor): Promise<Record<string, number>> {
  const { rows } = await db.execute(sql`
    with otras as (select id from users where email <> ${DEMO_PROD_EMAIL}),
      cursos as (select id from courses where user_id in (select id from otras)),
      alumnos as (select id from students where course_id in (select id from cursos))
    select
      (select count(*) from otras)::int as users,
      (select count(*) from refresh_tokens where user_id in (select id from otras))::int as sessions,
      (select count(*) from email_verification_tokens where user_id in (select id from otras))::int
        as verification_links,
      (select count(*) from password_reset_tokens where user_id in (select id from otras))::int
        as reset_links,
      (select count(*) from cursos)::int as courses,
      (select count(*) from alumnos)::int as students,
      (select count(*) from grades where student_id in (select id from alumnos))::int as grades`);
  return rows[0] as Record<string, number>;
}

/** Crea o rehace la cuenta demo, verificada, en una sola transacción. */
export async function seedProductionDemo({
  url,
  password,
  passwordCost = PASSWORD_COST,
}: {
  url: string;
  password: string;
  passwordCost?: number;
}) {
  const passwordHash = await hashPassword(assertDemoPassword(password), passwordCost);
  const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 30_000 });
  try {
    return await drizzle(pool, { schema }).transaction(
      async (tx) => {
        const before = await countOtherRows(tx);
        await tx.delete(schema.users).where(eq(schema.users.email, DEMO_PROD_EMAIL));
        const user = await insertUser(tx, {
          name: 'Profe Demo',
          email: DEMO_PROD_EMAIL,
          passwordHash,
        });
        // Sin verificar no entra a sus cursos, y no se le manda ningún mail.
        await updateUser(tx, user.id, { emailVerified: true });
        const totals = await loadDemoData(tx, user.id);
        const after = await countOtherRows(tx);
        if (!isDeepStrictEqual(before, after)) {
          throw new Error('Cambiaron las filas de otras cuentas: no se guardó nada.');
        }
        return { ...totals, otherRows: { before, after } };
      },
      // Las dos cuentas miran la misma foto: lo que escriban otras personas mientras tanto no
      // aparece, así que una diferencia solo puede venir de esta transacción.
      { isolationLevel: 'repeatable read' },
    );
  } finally {
    await pool.end();
  }
}
