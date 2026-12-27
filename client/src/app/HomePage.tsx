import { Archive, FolderPlus, Plus, SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '../core/components/Button';
import { EmptyState } from '../core/components/EmptyState';
import { WithSidePanel } from '../core/components/SidePanel';
import { CourseActions } from '../features/courses/CourseActions';
import { CourseFilters } from '../features/courses/CourseFilters';
import { CourseGrid } from '../features/courses/CourseGrid';
import { courseName } from '../features/courses/courseName';
import { useCourses } from '../features/courses/queries';
import { CoursesLoading, LoadError } from '../features/courses/states';
import { useArchive } from '../features/courses/useArchive';
import { useCourseFilters } from '../features/courses/useCourseFilters';
import { useCourseForm } from '../features/courses/useCourseForm';
import { useCourseOrder } from '../features/courses/useCourseOrder';
import { useNotice } from '../features/courses/useNotice';
import { useRescueFocus } from '../core/navigation/useRescueFocus';
import { useTitle } from '../core/navigation/useTitle';

/** El panel: las carpetas de sus cursos. */
export function HomePage() {
  useTitle('Tus cursos');
  const { data, error, refetch } = useCourses();
  const { notify, dismiss, notice } = useNotice();
  const { courses, move } = useCourseOrder(data, notify, dismiss);
  const filters = useCourseFilters(courses ?? []);
  const form = useCourseForm((message, saved) => {
    // Un curso que el filtro oculta parecería no haberse guardado.
    if (!filters.hides(saved)) return notify(message);
    filters.clear();
    notify(`${message} Quitamos los filtros para que lo veas.`);
  }, dismiss);
  const archive = useArchive(notify);
  // Al archivar, la carpeta que tenía el foco se va.
  useRescueFocus(data?.length);

  const create = (
    <Button icon={Plus} onClick={() => form.open()}>
      Crear curso
    </Button>
  );
  const clearFilters = (variant: 'quiet' | 'secondary') => (
    <Button variant={variant} onClick={filters.clear}>
      Quitar filtros
    </Button>
  );

  return (
    <>
      <WithSidePanel panel={form.panel}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="flex min-h-11 items-center text-2xl font-bold">Tus cursos</h2>
          <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
            <CourseFilters filters={filters} />
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/archived"
                className="inline-flex min-h-11 items-center gap-2 rounded-field px-3 text-sm font-semibold text-ink-2 hovered:bg-paper-3"
              >
                <Archive aria-hidden className="size-4" />
                Cursos archivados
              </Link>
              {!!courses?.length && create}
            </div>
          </div>
        </div>

        {!courses ? (
          error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <CoursesLoading />
          )
        ) : courses.length === 0 ? (
          <EmptyState icon={FolderPlus} title="Todavía no tenés cursos" action={create}>
            Creá el primero y va a aparecer acá como una carpeta, con el color y el ícono que elijas.
          </EmptyState>
        ) : filters.visible.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No hay cursos con esos filtros"
            action={clearFilters('secondary')}
          >
            Probá con otro colegio o ciclo lectivo, o mirá todos.
          </EmptyState>
        ) : (
          <>
            {filters.active && (
              <div className="mb-4 flex flex-wrap items-center gap-x-3">
                <p className="text-sm text-muted">
                  Mostrando {filters.visible.length} de {courses.length} cursos.
                  {filters.visible.length > 1 && ' Si los ordenás, los ocultos no cambian de lugar.'}
                </p>
                {clearFilters('quiet')}
              </div>
            )}
            <CourseGrid
              courses={filters.visible}
              sortable={courses.length > 1}
              onMove={move}
              action={(course) => (
                <CourseActions
                  name={courseName(course)}
                  onEdit={() => form.open(course)}
                  onArchive={() => form.closeThen(() => archive.archive(course))}
                />
              )}
            />
          </>
        )}
      </WithSidePanel>
      {archive.dialog}
      {notice}
    </>
  );
}
