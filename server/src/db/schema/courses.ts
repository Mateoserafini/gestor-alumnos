import {
  DEFAULT_NUCLEUS_COUNT,
  DEFAULT_PASSING_SCORE,
  GRADE_DIVISION_MAX_LENGTH,
  ICON_MAX_LENGTH,
  MAX_NUCLEUS_COUNT,
  MIN_NUCLEUS_COUNT,
  SCHOOL_MAX_LENGTH,
  SHIFTS,
  SUBJECT_MAX_LENGTH,
  type Shift,
} from '@gestora/shared/courses';
import { MAX_SCORE, MIN_SCORE } from '@gestora/shared/grades';
import { char, index, integer, pgTable, smallint, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { hexColorCheck, id, oneOfCheck, rangeCheck, timestamps } from './columns';
import { users } from './users';

export const courses = pgTable(
  'courses',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      // `on update`: al reclamar una cuenta sin verificar cambia su id (`claimAccount`).
      .references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    school: varchar('school', { length: SCHOOL_MAX_LENGTH }).notNull(),
    subject: varchar('subject', { length: SUBJECT_MAX_LENGTH }),
    gradeDivision: varchar('grade_division', { length: GRADE_DIVISION_MAX_LENGTH }).notNull(),
    schoolYear: smallint('school_year').notNull(),
    shift: varchar('shift', { length: 16 }).$type<Shift>(),
    color: char('color', { length: 7 }).notNull(),
    icon: varchar('icon', { length: ICON_MAX_LENGTH }).notNull(),
    position: integer('position').notNull().default(0),
    nucleusCount: smallint('nucleus_count').notNull().default(DEFAULT_NUCLEUS_COUNT),
    passingScore: smallint('passing_score').notNull().default(DEFAULT_PASSING_SCORE),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    index('courses_user_id_idx').on(t.userId),
    oneOfCheck('courses_shift_check', t.shift, SHIFTS),
    hexColorCheck('courses_color_check', t.color),
    rangeCheck('courses_nucleus_count_check', t.nucleusCount, MIN_NUCLEUS_COUNT, MAX_NUCLEUS_COUNT),
    rangeCheck('courses_passing_score_check', t.passingScore, MIN_SCORE, MAX_SCORE),
  ],
);
