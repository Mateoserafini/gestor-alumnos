import { Archive, FolderPlus, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '../core/components/Button';
import { CourseCard } from '../core/components/CourseCard';
import { EmptyState } from '../core/components/EmptyState';
import { WithSidePanel } from '../core/components/SidePanel';
import { CourseActions } from '../features/courses/CourseActions';
import { courseName } from '../features/courses/courseName';
import { folderProps } from '../features/courses/folderProps';
import { useCourses } from '../features/courses/queries';
import { COURSE_GRID, CoursesLoading, LoadError } from '../features/courses/states';
import { useArchive } from '../features/courses/useArchive';
import { useCourseForm } from '../features/courses/useCourseForm';
import { useNotice } from '../features/courses/useNotice';
import { useTitle } from '../core/navigation/useTitle';

/** El panel: las carpetas de sus cursos. */
export function HomePage() {
  useTitle('Tus cursos');
  const { data: courses, error, refetch } = useCourses();
  const { notify, dismiss, notice } = useNotice();
  const form = useCourseForm(notify, dismiss);
  const archive = useArchive(notify);

  const create = (
    <Button icon={Plus} onClick={() => form.open()}>
      Crear curso
    </Button>
  );

  return (
    <>
      <WithSidePanel panel={form.panel}>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Tus cursos</h2>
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
        ) : (
          <ul className={COURSE_GRID}>
            {courses.map((course) => (
              <li key={course.id} className="flex">
                <CourseCard
                  {...folderProps(course)}
                  to={`/courses/${course.id}`}
                  className="w-full"
                  action={
                    <CourseActions
                      name={courseName(course)}
                      onEdit={() => form.open(course)}
                      onArchive={() => form.closeThen(() => archive.archive(course))}
                    />
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </WithSidePanel>
      {archive.dialog}
      {notice}
    </>
  );
}
