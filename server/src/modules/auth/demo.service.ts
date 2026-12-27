// "Probar sin registrarte": una cuenta propia con datos inventados, sin credenciales y con fecha de
// borrado.
import { randomUUID } from 'node:crypto';
import { DEMO_HOURS } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import { getDb } from '../../config/db';
import { AppError } from '../../core/errors/app-error';
import { loadDemoData } from '../../db/seed-data';
import * as repo from './auth.repository';
import { issueSession, type Session } from './auth.service';
import { purgeExpiredDemos } from './demo.purge';

/** Demos sin vencer a la vez. Recién creada, cada una ocupa unos 330 kB: 100 son unos 33 MB. */
const MAX_LIVE = 100;

export async function createDemoAccount(now: Date): Promise<Session> {
  await purgeExpiredDemos(now);
  return getDb().transaction(async (tx) => {
    // De a una: así dos pedidos a la vez no pasan el tope.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('gestora.demo'))`);
    if ((await repo.countLiveDemos(tx, now)) >= MAX_LIVE) {
      throw new AppError(
        503,
        'DEMO_FULL',
        'Hay muchas demos abiertas en este momento. Probá de nuevo más tarde o creá tu cuenta.',
      );
    }
    const user = await repo.insertUser(tx, {
      name: 'Profe Demo',
      // `.invalid` está reservado: ningún mail puede llegar ahí.
      email: `demo-${randomUUID()}@demo.invalid`,
      emailVerified: true,
      demoExpiresAt: new Date(now.getTime() + DEMO_HOURS * 60 * 60 * 1000),
    });
    await loadDemoData(tx, user.id);
    return issueSession(tx, user, now);
  });
}
