import type { Course } from '@gestora/shared/courses';
import { useState } from 'react';
import { DeleteDialog } from '../../core/components/DeleteDialog';
import { useDeleteForever, useStudents } from '../students/queries';
import { courseName } from './courseName';
import { LoadError } from './states';

/** Lo que se pierde, contando también a los archivados (la carpeta solo cuenta a los activos). */
const losses = (school: string, students: number) =>
  students === 0
    ? `Se borran el curso de ${school}, que no tiene alumnos.`
    : `Se borran el curso de ${school} y ${
        students === 1 ? 'su único alumno' : `sus ${students} alumnos`
      }, contando los archivados, con todas sus notas y observaciones.`;

function DeleteCourseDialog({
  course,
  onCancel,
  onDeleted,
}: {
  course: Course;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const active = useStudents(course.id);
  const archived = useStudents(course.id, { archived: true });
  const remove = useDeleteForever();
  const lists = [active, archived];
  const error = active.error ?? archived.error;
  // Solo vale lo leído después de preguntar.
  const counted = !error && lists.every((list) => list.isFetchedAfterMount);

  return (
    <DeleteDialog
      title={`¿Eliminar para siempre ${courseName(course)}?`}
      what="el año y división"
      expected={course.gradeDivision}
      ready={counted}
      onCancel={onCancel}
      onDelete={async () => {
        await remove.mutateAsync({ courseId: course.id });
        onDeleted();
      }}
    >
      {error ? (
        <LoadError error={error} onRetry={() => lists.forEach((list) => void list.refetch())} />
      ) : (
        <p>
          {counted
            ? losses(course.school, active.data!.length + archived.data!.length)
            : 'Contando los alumnos…'}
        </p>
      )}
    </DeleteDialog>
  );
}

/** "Eliminar para siempre" un curso archivado, con su confirmación. */
export function useDeleteCourse(onDeleted: (message: string) => void) {
  const [asking, setAsking] = useState<Course | null>(null);
  return {
    ask: setAsking,
    dialog: asking && (
      <DeleteCourseDialog
        course={asking}
        onCancel={() => setAsking(null)}
        onDeleted={() => {
          setAsking(null);
          onDeleted(`Se eliminó ${courseName(asking)}.`);
        }}
      />
    ),
  };
}
