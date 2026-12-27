import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../../../test/database-url';

const folder = new URL('../../../db/migrations/', import.meta.url);
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });

afterAll(() => pool.end());

describe('migración 0003 sobre una base con alumnos', () => {
  it('los deja sin observaciones, y la app anterior puede seguir cargando y editando', async () => {
    const file = readdirSync(folder).find((name) => /^0003_.*\.sql$/.test(name));
    expect(file, 'falta la migración 0003').toBeDefined();
    const statements = readFileSync(new URL(file!, folder), 'utf8').split('--> statement-breakpoint');
    const client = await pool.connect();
    try {
      // Todo en una transacción que se deshace: primero se vuelve a la forma que dejó 0002.
      await client.query('begin');
      await client.query('truncate table users cascade');
      await client.query('alter table students drop column observations');
      const course = await client.query(`
        with teacher as (
          insert into users (email, name) values ('profe@example.test', 'Profe') returning id
        )
        insert into courses (user_id, school, grade_division, school_year, color, icon, position)
        select id, 'Colegio', '3° B', 2027, '#336699', 'leaf', 0 from teacher returning id`);
      const insert = (lastName: string) =>
        client.query(
          "insert into students (course_id, first_name, last_name) values ($1, 'Ana', $2)",
          [course.rows[0].id, lastName],
        );
      await insert('Anterior');

      for (const statement of statements) await client.query(statement);
      // La app anterior no nombra la columna.
      await insert('Posterior');
      await client.query("update students set first_name = 'Bruno' where last_name = 'Anterior'");

      const { rows } = await client.query(
        'select first_name, last_name, observations from students order by last_name',
      );
      expect(rows).toEqual([
        { first_name: 'Bruno', last_name: 'Anterior', observations: '' },
        { first_name: 'Ana', last_name: 'Posterior', observations: '' },
      ]);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
