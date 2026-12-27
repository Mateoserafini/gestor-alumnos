import type { Course } from '@gestora/shared/courses';
import { useState } from 'react';
import { DeleteDialog } from '../../core/components/DeleteDialog';
import { useUnsaved } from '../../core/navigation/unsaved';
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
  // Con el pedido en camino, "atrás" espera: acá se cuenta cómo salió.
  useUnsaved({ when: remove.isPending, stay: true });
  const lists = [active, archived];
  const error = active.error ?? archived.error;
  // Solo vale lo leído después de preguntar; ya contado, una relectura que falle no lo borra
  // (si el curso ya se eliminó, contesta 404 y hay que poder reintentar).
  const [count, setCount] = useState<number>();
  if (!error && lists.every((list) => list.isFetchedAfterMount)) {
    const total = active.data!.length + archived.data!.length;
    if (total !== count) setCount(total);
  }

  return (
    <DeleteDialog
      title={`¿Eliminar para siempre ${courseName(course)}?`}
      what="el año y división"
      expected={course.gradeDivision}
      ready={count !== undefined}
      onCancel={onCancel}
      onDelete={async () => {
        await remove.mutateAsync({ courseId: course.id });
        onDeleted();
      }}
    >
      {count === undefined && error ? (
        <LoadError error={error} onRetry={() => lists.forEach((list) => void list.refetch())} />
      ) : (
        <p>{count === undefined ? 'Contando los alumnos…' : losses(course.school, count)}</p>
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
        // La pantalla del curso la muestra en más de una rama: con la clave no se vuelve a montar.
        key="delete-course"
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
