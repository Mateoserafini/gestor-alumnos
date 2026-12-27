import { getDb } from '../../config/db';
import { logError } from '../../core/errors/log-error';
import * as repo from './auth.repository';

/** Cada demo arrastra unas 1700 filas: un lote chico no demora al pedido que lo hace. */
const BATCH = 5;

/** Sin cron: borra un lote de demos vencidas. Si falla, el pedido sigue: las borra el próximo. */
export async function purgeExpiredDemos(now: Date): Promise<void> {
  try {
    await repo.deleteExpiredDemos(getDb(), now, BATCH);
  } catch (err) {
    logError('demo.purge_failed', err);
  }
}
