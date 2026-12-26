import { integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

// Contadores de rate limiting en la base: el backend no guarda nada en memoria.
export const rateLimits = pgTable('rate_limits', {
  key: varchar('key', { length: 255 }).primaryKey(),
  hits: integer('hits').notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
});
