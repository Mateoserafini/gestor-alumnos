import type { FinalGrade } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import { CircleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { GradeBadge } from '../../core/components/GradeBadge';
import { useSaves } from './gradeSaves';
import { studentName } from './queries';

/** La lista del curso: la final de cada núcleo. En el teléfono, una ficha por alumno. */
export function StudentTable({
  students,
  selectedId,
  onSelect,
}: {
  students: Student[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const nuclei = students[0]!.nuclei.map((item) => item.nucleus);
  const unsaved = new Set(
    useSaves()
      .filter((save) => save.status === 'failed')
      .map((save) => save.studentId),
  );
  const body = useRef<HTMLTableSectionElement>(null);

  // Al pasar de alumno desde el panel, su fila queda a la vista.
  useEffect(() => {
    body.current?.querySelector('[aria-current]')?.closest('tr')?.scrollIntoView?.({
      block: 'nearest',
    });
  }, [selectedId]);

  return (
    <div className="relative md:max-h-[max(28rem,calc(100dvh-10rem))] md:overflow-auto md:rounded-card md:bg-sheet md:shadow-sheet">
      <table className="w-full border-separate border-spacing-0 max-md:block">
        <caption className="sr-only">Nota final de cada núcleo por alumno</caption>
        <thead className="max-md:sr-only md:sticky md:top-0 md:z-20">
          <tr>
            <th
              scope="col"
              rowSpan={2}
              className="sticky left-0 z-10 border-b border-rule bg-sheet px-4 pt-3 pb-2 text-left align-bottom text-sm font-semibold text-muted"
            >
              Alumno
            </th>
            <th
              scope="colgroup"
              colSpan={nuclei.length}
              className="bg-sheet px-1 pt-3 text-sm font-semibold text-muted"
            >
              Nota final por núcleo
            </th>
          </tr>
          <tr>
            {nuclei.map((nucleus) => (
              <th
                key={nucleus}
                scope="col"
                className="border-b border-rule bg-sheet px-1 pb-2 text-sm font-bold tabular-nums"
              >
                <span className="sr-only">Núcleo </span>
                {nucleus}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body} className="max-md:flex max-md:flex-col max-md:gap-3">
          {students.map((student) => {
            const selected = student.id === selectedId;
            const surface = selected ? 'bg-accent-soft' : 'bg-sheet';
            const cell = `md:border-b md:border-rule ${surface}`;
            return (
              <tr
                key={student.id}
                className={`max-md:grid max-md:grid-cols-4 max-md:gap-x-2 max-md:gap-y-3 max-md:rounded-card max-md:p-3 max-md:shadow-sheet md:scroll-mt-20 ${surface}`}
              >
                <th
                  scope="row"
                  className={`sticky left-0 z-10 py-1 pr-2 pl-2 text-left font-normal max-md:static max-md:col-span-4 max-md:p-0 ${cell}`}
                >
                  <button
                    type="button"
                    data-student={student.id}
                    aria-current={selected || undefined}
                    aria-label={studentName(student)}
                    onClick={() => onSelect(student.id)}
                    className="min-h-11 w-full min-w-40 rounded-field px-2 text-left wrap-anywhere underline-offset-4 hovered:underline max-md:font-bold md:max-w-64 aria-[current]:font-bold"
                  >
                    {studentName(student)}
                  </button>
                  {unsaved.has(student.id) && (
                    <span className="flex items-center gap-1 px-2 pb-1 text-xs font-semibold text-fail">
                      <CircleAlert aria-hidden className="size-3.5 shrink-0" />
                      Sin guardar
                    </span>
                  )}
                </th>
                {student.nuclei.map(({ nucleus, final }) => (
                  <td
                    key={nucleus}
                    className={`px-1 py-1 text-center max-md:flex max-md:flex-col max-md:items-center max-md:gap-1 max-md:p-0 ${cell}`}
                  >
                    <span aria-hidden className="text-xs text-muted md:hidden">
                      Núcleo {nucleus}
                    </span>
                    <GradeBadge grade={final} />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const REFERENCES: [FinalGrade, string][] = [
  [{ status: 'passed', score: 8 }, 'Aprobado'],
  [{ status: 'failed', score: 4 }, 'No aprobado'],
  [{ status: 'absent' }, 'Ausente'],
  [{ status: 'none' }, 'Sin nota'],
];

export function GradeLegend() {
  return (
    <ul aria-label="Referencias" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {REFERENCES.map(([grade, label]) => (
        <li key={label} className="flex items-center gap-2">
          <span aria-hidden className="flex">
            <GradeBadge grade={grade} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
