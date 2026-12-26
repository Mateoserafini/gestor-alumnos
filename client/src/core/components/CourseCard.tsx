import type { Shift } from '@gestora/shared/courses';
import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { courseFaceStyle } from '../design/courseColors';
import { courseIcon } from '../design/courseIcons';
import { SHIFT_LABELS } from '../design/shiftLabels';

type CourseFolderProps = {
  school: string;
  subject?: string | null;
  gradeDivision: string;
  schoolYear: number | string;
  shift?: Shift | null;
  color: string;
  icon: string;
  studentCount?: number;
};

const studentsLabel = (count: number) =>
  count === 0 ? 'Sin alumnos' : `${count} ${count === 1 ? 'alumno' : 'alumnos'}`;

/**
 * El dibujo de la carpeta. `compact` es la vista previa del formulario. Los textos muy largos se
 * recortan a la vista (enteros se leen en la pantalla del curso).
 */
export function CourseFolder({
  school,
  subject,
  gradeDivision,
  schoolYear,
  shift,
  color,
  icon,
  studentCount,
  compact = false,
  hasAction = false,
}: CourseFolderProps & { compact?: boolean; hasAction?: boolean }) {
  const Icon = courseIcon(icon);
  return (
    <span style={courseFaceStyle(color)} className="flex min-w-0 flex-1 flex-col">
      <span aria-hidden className="course-face h-3 w-2/5 rounded-t-card" />
      <span
        className={`course-face flex flex-1 flex-col rounded-card rounded-tl-none wrap-anywhere ${
          compact ? 'px-4 py-3' : 'min-h-44 p-5 max-sm:min-h-36'
        }`}
      >
        <span className="flex items-start justify-between gap-3">
          <span
            className={`min-w-0 font-bold tabular-nums ${
              compact ? 'line-clamp-2 text-2xl' : 'line-clamp-3 text-3xl'
            }`}
          >
            {gradeDivision}
          </span>
          <Icon aria-hidden className="size-8 shrink-0" strokeWidth={1.75} />
        </span>
        {subject && (
          <span
            className={
              compact
                ? 'line-clamp-1 shrink-0 font-semibold'
                : 'mt-2 line-clamp-2 shrink-0 text-lg font-semibold'
            }
          >
            {subject}
          </span>
        )}
        <span className={`shrink-0 text-sm ${compact ? 'line-clamp-1' : 'line-clamp-2'}`}>
          {school}
        </span>
        <span
          className={`mt-auto flex items-end justify-between gap-3 text-sm tabular-nums ${
            compact ? 'pt-2' : 'pt-3'
          } ${hasAction ? 'pr-11' : ''}`}
        >
          <span className="flex min-w-0 flex-col">
            {studentCount !== undefined && <span>{studentsLabel(studentCount)}</span>}
            <span>{shift && SHIFT_LABELS[shift]}</span>
          </span>
          <span>{schoolYear}</span>
        </span>
      </span>
    </span>
  );
}

type CourseCardProps = Omit<LinkProps, 'color' | 'children'> &
  CourseFolderProps & {
    /** Control sobre la esquina de abajo, al lado del enlace y no adentro. */
    action?: ReactNode;
  };

/** La carpeta de un curso: toda la tarjeta lleva al curso. */
export function CourseCard({
  school,
  subject,
  gradeDivision,
  schoolYear,
  shift,
  color,
  icon,
  studentCount,
  action,
  className = '',
  ...link
}: CourseCardProps) {
  return (
    <div
      style={courseFaceStyle(color)}
      className={`relative flex min-w-0 transition-[translate] duration-120 ease-out hovered:-translate-y-1 ${className}`}
    >
      <Link {...link} className="flex min-w-0 flex-1 rounded-card">
        <CourseFolder
          {...{ school, subject, gradeDivision, schoolYear, shift, color, icon, studentCount }}
          hasAction={!!action}
        />
      </Link>
      {action}
    </div>
  );
}
