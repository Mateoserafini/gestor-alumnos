import type { Course } from '@gestora/shared/courses';

/** Lo que dibuja la carpeta, y nada más: el resto del curso no llega al enlace. */
export const folderProps = ({
  school,
  subject,
  gradeDivision,
  schoolYear,
  shift,
  color,
  icon,
  studentCount,
}: Course) => ({
  school,
  subject,
  gradeDivision,
  schoolYear,
  shift,
  color,
  icon,
  studentCount,
});
