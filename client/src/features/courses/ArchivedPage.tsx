import { Archive, ArchiveRestore } from 'lucide-react';
import { Button } from '../../core/components/Button';
import { CourseCard } from '../../core/components/CourseCard';
import { EmptyState } from '../../core/components/EmptyState';
import { BackLink } from './BackLink';
import { courseName } from './courseName';
import { folderProps } from './folderProps';
import { useCourses } from './queries';
import { COURSE_GRID, CoursesLoading, LoadError } from './states';
import { useArchive } from './useArchive';
import { useNotice } from './useNotice';
import { useRescueFocus } from '../../core/navigation/useRescueFocus';
import { useTitle } from '../../core/navigation/useTitle';

export function ArchivedPage() {
  useTitle('Cursos archivados');
  const { data: courses, error, refetch } = useCourses({ archived: true });
  const { notify, notice } = useNotice();
  const archive = useArchive(notify);
  // Al restaurar, la carpeta que tenía el foco se va.
  useRescueFocus(courses?.length);

  return (
    <>
      <BackLink to="/">Tus cursos</BackLink>
      <h2 className="mb-6 text-2xl font-bold">Cursos archivados</h2>
      {!courses ? (
        error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <CoursesLoading />
        )
      ) : courses.length === 0 ? (
        <EmptyState icon={Archive} title="No tenés cursos archivados">
          Cuando archives un curso, va a quedar guardado acá con sus alumnos y sus notas.
        </EmptyState>
      ) : (
        <ul className={COURSE_GRID}>
          {courses.map((course) => (
            <li key={course.id} className="flex flex-col gap-2">
              <CourseCard {...folderProps(course)} to={`/courses/${course.id}`} className="flex-1" />
              <Button
                aria-label={`Restaurar ${courseName(course)}`}
                variant="secondary"
                icon={ArchiveRestore}
                disabled={archive.pending}
                onClick={() => void archive.restore(course)}
              >
                Restaurar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {notice}
    </>
  );
}
