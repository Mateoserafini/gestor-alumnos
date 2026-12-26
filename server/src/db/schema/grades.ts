import { ATTEMPTS, MAX_SCORE, MIN_SCORE, type Attempt } from '@gestora/shared/grades';
import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, smallint, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { id, oneOfCheck, rangeCheck, timestamps } from './columns';
import { students } from './students';

// Una fila por alumno, núcleo e intento. Un casillero vacío no tiene fila.
export const grades = pgTable(
  'grades',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    nucleus: smallint('nucleus').notNull(),
    attempt: varchar('attempt', { length: 16 }).$type<Attempt>().notNull(),
    score: smallint('score'),
    absent: boolean('absent').notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    unique('grades_student_nucleus_attempt_unique').on(t.studentId, t.nucleus, t.attempt),
    // El tope de núcleos es del curso: lo valida el server.
    check('grades_nucleus_check', sql`${t.nucleus} >= 1`),
    oneOfCheck('grades_attempt_check', t.attempt, ATTEMPTS),
    rangeCheck('grades_score_check', t.score, MIN_SCORE, MAX_SCORE),
    check('grades_score_or_absent_check', sql`${t.absent} = (${t.score} IS NULL)`),
  ],
);
