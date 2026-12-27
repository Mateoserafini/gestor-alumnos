// "Probar sin registrarte": una cuenta propia con datos inventados, sin credenciales y con fecha de
// borrado.
import { randomUUID } from 'node:crypto';
import { DEMO_HOURS } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import { getDb, isLockTimeout } from '../../config/db';
import { AppError } from '../../core/errors/app-error';
import { logError } from '../../core/errors/log-error';
import { loadDemoData } from '../../db/seed-data';
import * as repo from './auth.repository';
import { issueSession, type Session } from './auth.service';
import { purgeExpiredDemos } from './demo.purge';

/** Demos sin vencer a la vez. El peor caso de todas queda bajo 60 MB (spec §5.6). */
const MAX_LIVE = 50;

/** Cargas a la vez en esta instancia: el resto de las 5 conexiones queda para las profesoras. */
const MAX_CREATING = 2;
let creating = 0;

const busy = () =>
  new AppError(
    503,
    'DEMO_BUSY',
    'Hay muchas personas entrando a la demo. Probá de nuevo en unos segundos.',
  );

/**
 * Lo único que va de a una, entre todas las instancias: contar y anotar la cuenta, así el tope es
 * exacto. Quien espera más de medio segundo se va sin ocupar la conexión.
 */
async function reserveDemo(now: Date) {
  try {
    return await getDb().transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '500ms'`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('gestora.demo'))`);
      if ((await repo.countLiveDemos(tx, now)) >= MAX_LIVE) {
        throw new AppError(
          503,
          'DEMO_FULL',
          'Hay muchas demos abiertas en este momento. Probá de nuevo más tarde o creá tu cuenta.',
        );
      }
      return repo.insertUser(tx, {
        name: 'Profe Demo',
        // `.invalid` está reservado: ningún mail puede llegar ahí.
        email: `demo-${randomUUID()}@demo.invalid`,
        emailVerified: true,
        demoExpiresAt: new Date(now.getTime() + DEMO_HOURS * 60 * 60 * 1000),
      });
    });
  } catch (err) {
    throw isLockTimeout(err) ? busy() : err;
  }
}

export async function createDemoAccount(now: Date): Promise<Session> {
  if (creating >= MAX_CREATING) throw busy();
  creating += 1;
  try {
    await purgeExpiredDemos(now);
    const user = await reserveDemo(now);
    try {
      return await getDb().transaction(async (tx) => {
        await loadDemoData(tx, user.id);
        return issueSession(tx, user, now);
      });
    } catch (err) {
      // A medias no sirve y ocuparía un lugar un día entero.
      await repo
        .deleteDemo(getDb(), user.id)
        .catch((cause: unknown) => logError('demo.cleanup_failed', cause));
      throw err;
    }
  } finally {
    creating -= 1;
  }
}
