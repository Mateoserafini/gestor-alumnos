import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../../../test/database-url';

const folder = new URL('../../../db/migrations/', import.meta.url);
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });

afterAll(() => pool.end());

describe('migración 0004 sobre una base con cuentas', () => {
  it('ninguna queda como demo, y la app anterior puede seguir creando y editando', async () => {
    const file = readdirSync(folder).find((name) => /^0004_.*\.sql$/.test(name));
    expect(file, 'falta la migración 0004').toBeDefined();
    const statements = readFileSync(new URL(file!, folder), 'utf8').split('--> statement-breakpoint');
    const client = await pool.connect();
    try {
      // Todo en una transacción que se deshace: primero se vuelve a la forma que dejó 0003.
      await client.query('begin');
      await client.query('truncate table users cascade');
      await client.query('alter table users drop column demo_expires_at cascade');
      // La app anterior no nombra la columna.
      const insert = (email: string) =>
        client.query(
          "insert into users (email, name, password_hash) values ($1, 'Profe', 'hash')",
          [email],
        );
      await insert('anterior@example.test');

      for (const statement of statements) await client.query(statement);
      await insert('posterior@example.test');
      await client.query("update users set google_id = 'g-1' where email = 'anterior@example.test'");

      const { rows } = await client.query(
        'select email, demo_expires_at from users order by email',
      );
      expect(rows).toEqual([
        { email: 'anterior@example.test', demo_expires_at: null },
        { email: 'posterior@example.test', demo_expires_at: null },
      ]);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
