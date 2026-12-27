import type { Student } from '@gestora/shared/students';
import { Archive, ArchiveRestore, ChevronDown, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '../../core/components/Button';
import { studentName } from './queries';

/** Los archivados del curso, plegados debajo de la lista. */
export function ArchivedStudents({
  students,
  busy,
  onSelect,
  onRestore,
  onDelete,
}: {
  students: Student[];
  busy: boolean;
  onSelect: (id: string) => void;
  /** Sin esto (curso archivado) no se pueden restaurar. */
  onRestore?: (student: Student) => void;
  onDelete: (student: Student) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (students.length === 0) return null;

  return (
    <div className="mt-6">
      <Button
        variant="quiet"
        icon={Archive}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
      >
        Alumnos archivados ({students.length})
        <ChevronDown aria-hidden className={`size-4 ${open ? 'rotate-180' : ''}`} />
      </Button>
      {open && (
        <ul id={listId} className="mt-2 max-w-xl rounded-card bg-sheet shadow-sheet">
          {students.map((student) => (
            <li
              key={student.id}
              className="flex flex-wrap items-center justify-end gap-2 border-t border-rule px-2 py-1 first:border-t-0"
            >
              <button
                type="button"
                data-student={student.id}
                onClick={() => onSelect(student.id)}
                className="min-h-11 min-w-40 flex-1 rounded-field px-2 text-left wrap-anywhere underline-offset-4 hovered:underline"
              >
                {studentName(student)}
              </button>
              {onRestore && (
                <Button
                  variant="secondary"
                  icon={ArchiveRestore}
                  aria-label={`Restaurar a ${studentName(student)}`}
                  disabled={busy}
                  onClick={() => onRestore(student)}
                >
                  Restaurar
                </Button>
              )}
              <Button
                variant="quiet"
                icon={Trash2}
                className="text-fail!"
                aria-label={`Eliminar para siempre a ${studentName(student)}`}
                onClick={() => onDelete(student)}
              >
                Eliminar para siempre
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
