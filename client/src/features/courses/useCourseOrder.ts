import type { Course } from '@gestora/shared/courses';
import { useRef, useState } from 'react';
import { ApiRequestError } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { useReorderCourses } from './queries';
import type { ShowNotice } from './useNotice';

/** Los cursos en el orden de `ids`; uno que no está en la lista queda al final. */
function inOrder(courses: Course[], ids: string[]) {
  const places = new Map(ids.map((id, index) => [id, index]));
  return courses.toSorted(
    (a, b) => (places.get(a.id) ?? ids.length) - (places.get(b.id) ?? ids.length),
  );
}

/** El orden de las carpetas: se ve apenas las suelta y, si no se puede guardar, vuelve atrás. */
export function useCourseOrder(
  courses: Course[] | undefined,
  notify: ShowNotice,
  dismiss: () => void,
) {
  const { mutateAsync } = useReorderCourses();
  const [pending, setPending] = useState<string[] | null>(null);
  /** Solo el último movimiento decide qué se ve y qué se avisa. */
  const latest = useRef(0);
  const ordered = courses && pending ? inOrder(courses, pending) : courses;

  async function save(courseIds: string[]) {
    const turn = ++latest.current;
    dismiss();
    setPending(courseIds);
    try {
      await mutateAsync(courseIds);
    } catch (error) {
      if (turn !== latest.current) return;
      const stale = error instanceof ApiRequestError && error.code === 'INVALID_COURSE_ORDER';
      notify(
        stale
          ? 'Tus cursos cambiaron, así que no se guardó el orden. Ya están actualizados: probá de nuevo.'
          : `No se guardó el orden, así que volvió como estaba. ${errorMessage(error)}`,
        'error',
      );
    } finally {
      if (turn === latest.current) setPending(null);
    }
  }

  return {
    courses: ordered,
    /**
     * Recibe los que se ven, ya en su orden nuevo. Con un filtro, los ocultos quedan en su lugar y
     * se manda la lista completa.
     */
    move(visibleIds: string[]) {
      const moved = new Set(visibleIds);
      const queue = [...visibleIds];
      void save((ordered ?? []).map(({ id }) => (moved.has(id) ? queue.shift()! : id)));
    },
  };
}
