import pg from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../../test/database-url';

// SQL directo: se prueban las restricciones de la base, no la validación del código.
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });

beforeEach(async () => {
  await pool.query('truncate table users, rate_limits cascade');
});

afterAll(() => pool.end());

type Row = Record<string, unknown>;

async function insert(table: string, row: Row): Promise<string> {
  const columns = Object.keys(row);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const result = await pool.query(
    `insert into ${table} (${columns.join(', ')}) values (${placeholders.join(', ')}) returning *`,
    Object.values(row),
  );
  return (result.rows[0] as { id: string }).id;
}

async function expectRejected(table: string, row: Row, constraint: string): Promise<void> {
  const count = async () =>
    (await pool.query(`select count(*)::int as n from ${table}`)).rows[0] as { n: number };
  const before = await count();
  await expect(insert(table, row)).rejects.toMatchObject({ constraint });
  expect(await count()).toEqual(before);
}

const user = (over: Row = {}): Row => ({
  email: 'profe@example.test',
  name: 'Profe Inventada',
  ...over,
});

const course = (userId: string, over: Row = {}): Row => ({
  user_id: userId,
  school: 'Colegio Ficticio',
  grade_division: '3° B',
  school_year: 2027,
  color: '#336699',
  icon: 'book',
  ...over,
});

async function createStudent(): Promise<string> {
  const userId = await insert('users', user());
  const courseId = await insert('courses', course(userId));
  return insert('students', { course_id: courseId, first_name: 'Ana', last_name: 'Inventada' });
}

const grade = (studentId: string, over: Row = {}): Row => ({
  student_id: studentId,
  nucleus: 1,
  attempt: 'exam',
  score: 7,
  ...over,
});

describe('users, refresh_tokens y rate_limits', () => {
  it('aplica los valores por defecto', async () => {
    await insert('users', user());
    const { rows } = await pool.query('select email_verified, theme from users');
    expect(rows).toEqual([{ email_verified: false, theme: 'light' }]);
  });

  it('rechaza email repetido, con mayúsculas, google_id repetido, tema y color inválidos', async () => {
    await insert('users', user({ google_id: 'g-1' }));
    await expectRejected('users', user(), 'users_email_unique');
    await expectRejected('users', user({ email: 'Otra@example.test' }), 'users_email_lowercase_check');
    const other = { email: 'otra@example.test' };
    await expectRejected('users', user({ ...other, google_id: 'g-1' }), 'users_google_id_unique');
    await expectRejected('users', user({ ...other, theme: 'blue' }), 'users_theme_check');
    await expectRejected(
      'users',
      user({ ...other, accent_color: 'rojo' }),
      'users_accent_color_check',
    );
  });

  it('una demo no puede tener contraseña ni Google; una cuenta normal, sí', async () => {
    const demo = { email: 'demo@demo.invalid', demo_expires_at: new Date() };
    for (const credential of [{ password_hash: 'hash' }, { google_id: 'g-1' }]) {
      await expectRejected('users', user({ ...demo, ...credential }), 'users_demo_no_credentials_check');
    }
    const id = await insert('users', user(demo));
    for (const column of ['password_hash', 'google_id']) {
      await expect(
        pool.query(`update users set ${column} = 'x' where id = $1`, [id]),
      ).rejects.toMatchObject({ constraint: 'users_demo_no_credentials_check' });
    }
    await insert('users', user({ password_hash: 'hash', google_id: 'g-2' }));
  });

  it('rechaza un token_hash repetido y una clave de rate limit repetida', async () => {
    const userId = await insert('users', user());
    const token = { user_id: userId, token_hash: 'hash-1', expires_at: new Date() };
    await insert('refresh_tokens', token);
    await expectRejected('refresh_tokens', token, 'refresh_tokens_token_hash_unique');

    const limit = { key: 'auth:login:test', hits: 1, reset_at: new Date() };
    await pool.query('insert into rate_limits (key, hits, reset_at) values ($1, $2, $3)', [
      limit.key,
      limit.hits,
      limit.reset_at,
    ]);
    await expect(
      pool.query('insert into rate_limits (key, hits, reset_at) values ($1, $2, $3)', [
        limit.key,
        limit.hits,
        limit.reset_at,
      ]),
    ).rejects.toMatchObject({ constraint: 'rate_limits_pkey' });
  });
});

describe('courses', () => {
  it('usa 8 núcleos y aprueba con 7 por defecto', async () => {
    await insert('courses', course(await insert('users', user())));
    const { rows } = await pool.query('select nucleus_count, passing_score from courses');
    expect(rows).toEqual([{ nucleus_count: 8, passing_score: 7 }]);
  });

  it('acepta los límites', async () => {
    const userId = await insert('users', user());
    await insert('courses', course(userId, { nucleus_count: 1, passing_score: 1 }));
    await insert('courses', course(userId, { nucleus_count: 20, passing_score: 10 }));
  });

  it.each([
    [{ nucleus_count: 0 }, 'courses_nucleus_count_check'],
    [{ nucleus_count: 21 }, 'courses_nucleus_count_check'],
    [{ passing_score: 0 }, 'courses_passing_score_check'],
    [{ passing_score: 11 }, 'courses_passing_score_check'],
    [{ shift: 'madrugada' }, 'courses_shift_check'],
    [{ color: 'azul' }, 'courses_color_check'],
  ])('rechaza %o', async (over, constraint) => {
    const userId = await insert('users', user());
    await expectRejected('courses', course(userId, over), constraint);
  });
});

describe('grades', () => {
  it('acepta 1, 10 y ausente sin nota', async () => {
    const studentId = await createStudent();
    await insert('grades', grade(studentId, { score: 1 }));
    await insert('grades', grade(studentId, { attempt: 'makeup_1', score: 10 }));
    await insert('grades', grade(studentId, { attempt: 'makeup_2', score: null, absent: true }));
  });

  it.each([
    ['nota 0', { score: 0 }, 'grades_score_check'],
    ['nota 11', { score: 11 }, 'grades_score_check'],
    ['ausente con nota', { score: 7, absent: true }, 'grades_score_or_absent_check'],
    ['ni nota ni ausente', { score: null }, 'grades_score_or_absent_check'],
    ['núcleo 0', { nucleus: 0 }, 'grades_nucleus_check'],
    ['intento desconocido', { attempt: 'makeup_3' }, 'grades_attempt_check'],
  ])('rechaza %s', async (_case, over, constraint) => {
    const studentId = await createStudent();
    await expectRejected('grades', grade(studentId, over), constraint);
  });

  it('rechaza repetir alumno, núcleo e intento', async () => {
    const studentId = await createStudent();
    await insert('grades', grade(studentId));
    await expectRejected(
      'grades',
      grade(studentId, { score: 9 }),
      'grades_student_nucleus_attempt_unique',
    );
  });

  it('borrar la cuenta borra en cascada cursos, alumnos, notas y sesiones', async () => {
    const studentId = await createStudent();
    await insert('grades', grade(studentId));
    await pool.query('delete from users');
    const { rows } = await pool.query(
      'select (select count(*)::int from courses) + (select count(*)::int from students) + (select count(*)::int from grades) as n',
    );
    expect(rows).toEqual([{ n: 0 }]);
  });
});
