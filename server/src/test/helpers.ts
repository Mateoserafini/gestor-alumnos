import type { PublicUser } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import { getDb } from '../config/db';
import { registerUser } from '../modules/auth/auth.service';

/** Vacía las cuentas (y en cascada todo lo que cuelga de ellas) y los contadores de rate limit. */
export async function resetTables(): Promise<void> {
  await getDb().execute(sql`truncate table users, rate_limits cascade`);
}

/**
 * Crea una profesora inventada ya con sesión, sin pasar por HTTP (no gasta rate limit).
 * `token` es el access token para `Authorization: Bearer`.
 */
export async function createTeacher(): Promise<{ token: string; user: PublicUser }> {
  const session = await registerUser(
    {
      name: 'Profe Inventada',
      email: `profe-${crypto.randomUUID()}@example.test`,
      password: 'clave-inventada-1',
    },
    { passwordCost: 4, now: new Date() },
  );
  return { token: session.accessToken, user: session.user };
}
