import { sql } from 'drizzle-orm';
import {
  rateLimit,
  type Options,
  type RateLimitRequestHandler,
  type Store,
} from 'express-rate-limit';
import { getDb } from '../../config/db';
import { AppError } from '../errors/app-error';
import { getUserId } from './require-auth';

const WINDOW_MS = 15 * 60 * 1000;

/** Store de express-rate-limit sobre Postgres: el contador sobrevive entre instancias serverless. */
class PostgresStore implements Store {
  private windowMs = WINDOW_MS;
  readonly localKeys = false;

  constructor(readonly prefix: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  /** Un solo `insert … on conflict`: cuenta bien aunque lleguen pedidos a la vez. */
  async increment(key: string) {
    const resetAt = new Date(Date.now() + this.windowMs);
    const result = await getDb().execute<{ hits: number; reset_at: Date | string }>(sql`
      insert into rate_limits (key, hits, reset_at)
      values (${this.key(key)}, 1, ${resetAt.toISOString()})
      on conflict (key) do update set
        hits = case when rate_limits.reset_at <= now() then 1 else rate_limits.hits + 1 end,
        reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
      returning hits, reset_at
    `);
    const row = result.rows[0]!;
    return { totalHits: Number(row.hits), resetTime: new Date(row.reset_at) };
  }

  async decrement(key: string): Promise<void> {
    await getDb().execute(
      sql`update rate_limits set hits = greatest(hits - 1, 0) where key = ${this.key(key)}`,
    );
  }

  async resetKey(key: string): Promise<void> {
    await getDb().execute(sql`delete from rate_limits where key = ${this.key(key)}`);
  }
}

/**
 * Pedidos privados por cuenta cada 15 minutos, entre lecturas y escrituras: cargar un curso de 30
 * alumnos y 8 núcleos son 240 notas.
 */
const ACCOUNT_LIMIT_MAX = 1500;

function limiter(
  prefix: string,
  max: number,
  keyGenerator?: Options['keyGenerator'],
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(prefix),
    ...(keyGenerator && { keyGenerator }),
    // Sin proxy la cabecera se ignora a propósito (`trust proxy`): el aviso de la librería sobra.
    validate: { xForwardedForHeader: false },
    handler: (_req, _res, next) => {
      next(
        new AppError(429, 'RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.'),
      );
    },
  });
}

/** Tope por IP en ventanas de 15 minutos; cada `name` lleva su propio contador. */
export const authRateLimit = (name: string, max: number) => limiter(`auth:${name}`, max);

/** Va después de `requireAuth`: cuenta por profesora, desde la IP que sea. */
export const accountRateLimit = () => limiter('account', ACCOUNT_LIMIT_MAX, (req) => getUserId(req));
