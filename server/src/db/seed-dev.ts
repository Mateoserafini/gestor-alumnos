// Datos inventados para probar en local (`pnpm db:seed`). Rehace la cuenta demo y no toca ninguna otra.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { getDb } from '../config/db';
import { parseEnv } from '../config/env';
import { insertUser, updateUser } from '../modules/auth/auth.repository';
import { hashPassword, PASSWORD_COST } from '../modules/auth/password';
import { users } from './schema/index';
import { loadDemoData } from './seed-data';

export const DEMO_EMAIL = 'demo@gestora.test';
export const DEMO_PASSWORD = 'demo-gestora-2026';

/** Solo contra la base `gestor_dev` de esta máquina y nunca en producción. */
export function assertSeedAllowed(source: Record<string, string | undefined>): void {
  const refuse = (reason: string) => {
    throw new Error(`No se cargan los datos de prueba: ${reason}.`);
  };
  if (source.NODE_ENV === 'production' || source.VERCEL || source.VERCEL_ENV) {
    refuse('es un entorno de producción');
  }
  const address = parseEnv(source).DATABASE_URL;
  const url = new URL(address);
  // Los parámetros de la URL pueden reemplazar el host: no se admite ni un `?` suelto.
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.hostname !== 'localhost' ||
    url.pathname !== '/gestor_dev' ||
    address.includes('?')
  ) {
    refuse('la base tiene que ser gestor_dev en localhost');
  }
}

/** Borra la cuenta demo (con todo lo suyo) y la vuelve a armar, siempre igual. */
export async function seedDemo({ passwordCost = PASSWORD_COST } = {}): Promise<{
  courses: number;
  students: number;
  grades: number;
}> {
  const passwordHash = await hashPassword(DEMO_PASSWORD, passwordCost);

  return getDb().transaction(async (tx) => {
    await tx.delete(users).where(eq(users.email, DEMO_EMAIL));
    const user = await insertUser(tx, { name: 'Profe Demo', email: DEMO_EMAIL, passwordHash });
    // Sin verificar no podría entrar a sus cursos, y a ese email no llega ningún mail.
    await updateUser(tx, user.id, { emailVerified: true });
    return loadDemoData(tx, user.id);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assertSeedAllowed(process.env);
  try {
    const { courses, students, grades } = await seedDemo();
    console.log(
      `Datos de prueba listos: ${courses} cursos, ${students} alumnos y ${grades} casilleros cargados.\n` +
        `Entrá con ${DEMO_EMAIL} / ${DEMO_PASSWORD}`,
    );
  } finally {
    await getDb().$client.end();
  }
}
