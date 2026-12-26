import { sql, type AnyColumn } from 'drizzle-orm';
import { check, timestamp, uuid } from 'drizzle-orm/pg-core';

export const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`);

export const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const timestamps = () => ({
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Los valores van como literales: una migración no admite parámetros.

/** CHECK de valores admitidos. */
export const oneOfCheck = (name: string, column: AnyColumn, values: readonly string[]) =>
  check(name, sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`);

/** CHECK de rango, con ambos extremos incluidos. Un NULL lo cumple. */
export const rangeCheck = (name: string, column: AnyColumn, min: number, max: number) =>
  check(name, sql`${column} BETWEEN ${sql.raw(String(min))} AND ${sql.raw(String(max))}`);

/** CHECK de color `#RRGGBB`. Un NULL lo cumple. */
export const hexColorCheck = (name: string, column: AnyColumn) =>
  check(name, sql`${column} ~ '^#[0-9A-Fa-f]{6}$'`);
