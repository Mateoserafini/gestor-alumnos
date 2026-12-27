import { EMAIL_MAX_LENGTH, THEMES, USER_NAME_MAX_LENGTH } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, hexColorCheck, id, oneOfCheck, timestamps } from './columns';

export const users = pgTable(
  'users',
  {
    id: id(),
    email: varchar('email', { length: EMAIL_MAX_LENGTH }).notNull().unique(),
    /** Nulo si solo entra con Google. */
    passwordHash: text('password_hash'),
    googleId: varchar('google_id', { length: 255 }).unique(),
    name: varchar('name', { length: USER_NAME_MAX_LENGTH }).notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    theme: varchar('theme', { length: 16 }).notNull().default('light'),
    /** Nulo: el color principal de la app. */
    accentColor: char('accent_color', { length: 7 }),
    /** Con valor, es una cuenta demo y se borra pasado ese momento. */
    demoExpiresAt: timestamp('demo_expires_at', { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    check('users_email_lowercase_check', sql`${t.email} = lower(${t.email})`),
    oneOfCheck('users_theme_check', t.theme, THEMES),
    hexColorCheck('users_accent_color_check', t.accentColor),
    // Una demo no tiene credenciales: nada la convierte en una cuenta real.
    check(
      'users_demo_no_credentials_check',
      sql`${t.demoExpiresAt} IS NULL OR (${t.passwordHash} IS NULL AND ${t.googleId} IS NULL)`,
    ),
    index('users_demo_expires_at_idx')
      .on(t.demoExpiresAt)
      .where(sql`${t.demoExpiresAt} IS NOT NULL`),
  ],
);

/** Un link vigente por cuenta: pedir otro reemplaza al anterior. Solo se guarda el hash. */
const mailToken = () => ({
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const emailVerificationTokens = pgTable('email_verification_tokens', mailToken());
export const passwordResetTokens = pgTable('password_reset_tokens', mailToken());

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    /** Un inicio de sesión y todas sus rotaciones; el logout la cierra entera. */
    familyId: uuid('family_id')
      .notNull()
      .default(sql`gen_random_uuid()`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('refresh_tokens_user_id_idx').on(t.userId)],
);
