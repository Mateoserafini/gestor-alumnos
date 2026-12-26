import type { Course } from '@gestora/shared/courses';

/** "3° B Matemática", o solo "3° B" sin materia. */
export const courseName = ({ gradeDivision, subject }: Pick<Course, 'gradeDivision' | 'subject'>) =>
  subject ? `${gradeDivision} ${subject}` : gradeDivision;
