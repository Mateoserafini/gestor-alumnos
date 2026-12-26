import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { logError } from '../core/errors/log-error';
import * as schema from '../db/schema/index';
import { getEnv } from './env';

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };

const TIMEOUT_MS = 5000;

function createDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    query_timeout: TIMEOUT_MS,
    statement_timeout: TIMEOUT_MS,
  });
  // Un cliente inactivo cortado por el servidor emite 'error'; sin listener tira el proceso.
  pool.on('error', (err) => logError('db.pool_error', err));
  return drizzle(pool, { schema });
}

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(getEnv().DATABASE_URL);
  return db;
}

export async function pingDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}
