import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { logError } from '../core/errors/log-error';
import * as schema from '../db/schema/index';
import { getEnv } from './env';

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };

/** La base o una transacción abierta sobre ella. */
export type Executor = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

const TIMEOUT_MS = 5000;

export function poolConfig(connectionString: string): pg.PoolConfig {
  // El pooler de Neon (PgBouncer) rechaza `statement_timeout` como parámetro de arranque y la
  // conexión falla: ahí queda solo el tope del lado del cliente.
  const pooled = new URL(connectionString).hostname.includes('-pooler.');
  return {
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    query_timeout: TIMEOUT_MS,
    ...(!pooled && { statement_timeout: TIMEOUT_MS }),
  };
}

function createDb(connectionString: string): Db {
  const pool = new pg.Pool(poolConfig(connectionString));
  // Un cliente inactivo cortado por el servidor emite 'error'; sin listener tira el proceso.
  pool.on('error', (err) => logError('db.pool_error', err));
  return drizzle(pool, { schema });
}

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(getEnv().DATABASE_URL);
  return db;
}

type PgError = { code?: unknown; constraint?: unknown; cause?: unknown };

/** Si el error, o alguna de sus causas, cumple `matches`: Drizzle envuelve el de Postgres en `cause`. */
function hasPgError(err: unknown, matches: (error: PgError) => boolean): boolean {
  let current = err;
  while (typeof current === 'object' && current !== null) {
    const error = current as PgError;
    if (matches(error)) return true;
    current = error.cause;
  }
  return false;
}

export const isUniqueViolation = (err: unknown, constraint: string) =>
  hasPgError(err, (error) => error.code === '23505' && error.constraint === constraint);

/** Se agotó `lock_timeout` esperando un candado. */
export const isLockTimeout = (err: unknown) => hasPgError(err, (error) => error.code === '55P03');

export async function pingDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}
