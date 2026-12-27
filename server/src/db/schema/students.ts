import {
  STUDENT_NAME_MAX_LENGTH,
  STUDENT_OBSERVATIONS_MAX_LENGTH,
} from '@gestora/shared/students';
import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { courses } from './courses';

// El dueño se deduce del curso: no se repite user_id.
export const students = pgTable(
  'students',
  {
    id: id(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    firstName: varchar('first_name', { length: STUDENT_NAME_MAX_LENGTH }).notNull(),
    lastName: varchar('last_name', { length: STUDENT_NAME_MAX_LENGTH }).notNull(),
    // Vacío: sin observaciones. Con valor por defecto, la app anterior sigue cargando alumnos.
    observations: varchar('observations', { length: STUDENT_OBSERVATIONS_MAX_LENGTH })
      .notNull()
      .default(''),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [index('students_course_id_idx').on(t.courseId)],
);
