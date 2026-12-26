import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../../../test/database-url';

const folder = new URL('../../../db/migrations/', import.meta.url);
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });

afterAll(() => pool.end());

describe('migración 0001 sobre una base con sesiones', () => {
  it('se aplica y le da a cada token existente su propia familia', async () => {
    const file = readdirSync(folder).find((name) => /^0001_.*\.sql$/.test(name));
    expect(file).toBeDefined();
    const statements = readFileSync(new URL(file!, folder), 'utf8').split('--> statement-breakpoint');
    const client = await pool.connect();
    try {
      // Todo en una transacción que se deshace: primero se vuelve a la forma que dejó 0000.
      await client.query('begin');
      await client.query('truncate table users cascade');
      await client.query('alter table refresh_tokens drop column family_id');
      await client.query(`
        with u as (
          insert into users (email, name) values ('profe@example.test', 'Profe Inventada')
          returning id
        )
        insert into refresh_tokens (user_id, token_hash, expires_at)
        select id, hash, now() from u, (values ('hash-1'), ('hash-2')) as t (hash)
      `);
      for (const statement of statements) await client.query(statement);
      const { rows } = await client.query(
        'select count(family_id)::int as total, count(distinct family_id)::int as families from refresh_tokens',
      );
      expect(rows).toEqual([{ total: 2, families: 2 }]);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
