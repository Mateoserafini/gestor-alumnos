import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../../../test/database-url';

const folder = new URL('../../../db/migrations/', import.meta.url);
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });

afterAll(() => pool.end());

describe('migración 0002 sobre una base con cuentas', () => {
  it('las cuentas anteriores a la verificación siguen entrando a sus datos', async () => {
    const file = readdirSync(folder).find((name) => /^0002_.*\.sql$/.test(name));
    const statements = readFileSync(new URL(file!, folder), 'utf8').split('--> statement-breakpoint');
    const client = await pool.connect();
    try {
      // Todo en una transacción que se deshace: primero se vuelve a la forma que dejó 0001.
      await client.query('begin');
      await client.query('truncate table users cascade');
      await client.query('drop table email_verification_tokens, password_reset_tokens');
      await client.query("insert into users (email, name) values ('profe@example.test', 'Profe')");
      for (const statement of statements) await client.query(statement);
      const before = await client.query('select email_verified from users');
      expect(before.rows).toEqual([{ email_verified: true }]);
      await client.query("insert into users (email, name) values ('nueva@example.test', 'Nueva')");
      const after = await client.query(
        "select email_verified from users where email = 'nueva@example.test'",
      );
      expect(after.rows).toEqual([{ email_verified: false }]);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
