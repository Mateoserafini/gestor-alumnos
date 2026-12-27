import type { Course } from '@gestora/shared/courses';
import { useState } from 'react';
import { errorMessage } from '../../core/api/errorMessage';
import { ConfirmDialog } from '../../core/components/ConfirmDialog';
import { courseName } from './courseName';
import { useSetArchived } from './queries';
import type { ShowNotice } from './useNotice';

/** Archivar (con confirmación) y restaurar, con su aviso. */
export function useArchive(notify: ShowNotice) {
  const [asking, setAsking] = useState<Course | null>(null);
  const mutation = useSetArchived();

  async function setArchived(course: Course, archived: boolean) {
    try {
      await mutation.mutateAsync({ id: course.id, archived });
      notify(
        archived
          ? `${courseName(course)} quedó archivado. Lo encontrás en Cursos archivados.`
          : `${courseName(course)} volvió a tus cursos.`,
      );
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }

  return {
    pending: mutation.isPending,
    archive: setAsking,
    restore: (course: Course) => setArchived(course, false),
    dialog: (
      <ConfirmDialog
        open={asking !== null}
        title={`¿Archivar ${asking ? courseName(asking) : 'el curso'}?`}
        description="No se pierde nada: el curso, sus alumnos y sus notas quedan guardados, y lo podés restaurar cuando quieras desde Cursos archivados. Desde ahí también se puede eliminar para siempre."
        confirmLabel="Archivar"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asking) void setArchived(asking, true);
        }}
      />
    ),
  };
}
