import type { PublicUser } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import { expect, vi } from 'vitest';
import { getDb } from '../config/db';
import { grades, students } from '../db/schema/index';
import { updateUser } from '../modules/auth/auth.repository';
import { registerUser } from '../modules/auth/auth.service';

/** Vacía las cuentas (y en cascada todo lo que cuelga de ellas) y los contadores de rate limit. */
export async function resetTables(): Promise<void> {
  await getDb().execute(sql`truncate table users, rate_limits cascade`);
}

/** Espera a que algún pedido quede frenado por un candado de la base. */
export async function waitForBlocked(): Promise<void> {
  await vi.waitFor(async () => {
    const { rows } = await getDb().execute(
      sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    expect(rows.length).toBeGreaterThan(0);
  });
}

/** Alumno inventado, directo en la base. */
export async function createStudent(
  courseId: string,
  { archived = false }: { archived?: boolean } = {},
): Promise<string> {
  const [row] = await getDb()
    .insert(students)
    .values({
      courseId,
      firstName: 'Alumno',
      lastName: 'Inventado',
      archivedAt: archived ? new Date() : null,
    })
    .returning({ id: students.id });
  return row!.id;
}

/** Carga un casillero de evaluación directo en la base; `'absent'` es "Ausente". */
export async function createGrade(
  studentId: string,
  nucleus: number,
  value: number | 'absent' = 8,
): Promise<void> {
  await getDb()
    .insert(grades)
    .values({
      studentId,
      nucleus,
      attempt: 'exam',
      score: value === 'absent' ? null : value,
      absent: value === 'absent',
    });
}

export async function verifyEmailOf(userId: string): Promise<void> {
  await updateUser(getDb(), userId, { emailVerified: true });
}

/**
 * Crea una profesora inventada, con el email verificado y ya con sesión, sin pasar por HTTP (no gasta rate limit).
 * `token` es el access token para `Authorization: Bearer`.
 */
export async function createTeacher({ verified = true } = {}): Promise<{
  token: string;
  user: PublicUser;
}> {
  const session = await registerUser(
    {
      name: 'Profe Inventada',
      email: `profe-${crypto.randomUUID()}@example.test`,
      password: 'clave-inventada-1',
    },
    { passwordCost: 4, now: new Date() },
  );
  if (verified) await verifyEmailOf(session.user.id);
  return { token: session.accessToken, user: { ...session.user, emailVerified: verified } };
}
