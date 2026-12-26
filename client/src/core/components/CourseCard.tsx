import type { Shift } from '@gestora/shared/courses';
import { Link, type LinkProps } from 'react-router';
import { courseFaceStyle } from '../design/courseColors';
import { courseIcon } from '../design/courseIcons';
import { SHIFT_LABELS } from '../design/shiftLabels';

type CourseCardProps = Omit<LinkProps, 'color' | 'children'> & {
  school: string;
  subject?: string | null;
  gradeDivision: string;
  schoolYear: number;
  shift?: Shift | null;
  color: string;
  icon: string;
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
  className = '',
  ...link
}: CourseCardProps) {
  const Icon = courseIcon(icon);
  return (
    <Link
      {...link}
      style={courseFaceStyle(color)}
      className={`flex min-w-0 flex-col rounded-card transition-[translate] duration-120 ease-out hovered:-translate-y-1 ${className}`}
    >
      <span aria-hidden className="course-face h-3 w-2/5 rounded-t-card" />
      <span className="course-face flex min-h-44 flex-1 max-sm:min-h-36 flex-col rounded-card rounded-tl-none p-5">
        <span className="flex items-start justify-between gap-3">
          <span className="text-3xl font-bold tabular-nums">{gradeDivision}</span>
          <Icon aria-hidden className="size-8 shrink-0" strokeWidth={1.75} />
        </span>
        {subject && <span className="mt-2 text-lg font-semibold">{subject}</span>}
        <span className="text-sm">{school}</span>
        <span className="mt-auto flex justify-between gap-3 pt-3 text-sm tabular-nums">
          <span>{shift && SHIFT_LABELS[shift]}</span>
          <span>{schoolYear}</span>
        </span>
      </span>
    </Link>
  );
}
