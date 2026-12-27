import type { Course } from '@gestora/shared/courses';
import { Archive, ArchiveRestore, FolderSearch, Pencil, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError } from '../../core/api/client';
import { Button } from '../../core/components/Button';
import { EmptyState } from '../../core/components/EmptyState';
import { Notice } from '../../core/components/Notice';
import { WithSidePanel } from '../../core/components/SidePanel';
import { Skeleton } from '../../core/components/Skeleton';
import { courseFaceStyle } from '../../core/design/courseColors';
import { courseIcon } from '../../core/design/courseIcons';
import { SHIFT_LABELS } from '../../core/design/shiftLabels';
import { useCourseStudents } from '../students/useCourseStudents';
import { BackLink } from './BackLink';
import { courseName } from './courseName';
import { useCourse } from './queries';
import { LoadError } from './states';
import { useArchive } from './useArchive';
import { useCourseForm } from './useCourseForm';
import { useDeleteCourse } from './useDeleteCourse';
import { useNotice } from './useNotice';
import { useRescueFocus } from '../../core/navigation/useRescueFocus';
import { useTitle } from '../../core/navigation/useTitle';

export function CoursePage() {
  const { courseId = '' } = useParams();
  // Al pasar a otro curso, el panel y los avisos se montan de nuevo.
  return <CourseScreen key={courseId} courseId={courseId} />;
}

const details = ({ school, shift, schoolYear, passingScore }: Course) =>
  `${[school, shift && SHIFT_LABELS[shift].toLowerCase(), `ciclo ${schoolYear}`]
    .filter(Boolean)
    .join(', ')}. Se aprueba con ${passingScore}.`;

function CourseScreen({ courseId }: { courseId: string }) {
  const { data: course, error, refetch } = useCourse(courseId);
  useTitle(course && courseName(course));
  const { notify, dismiss, notice } = useNotice();
  const form = useCourseForm((message) => notify(message), dismiss);
  const archive = useArchive(notify);
  const navigate = useNavigate();
  const remove = useDeleteCourse((deleted) =>
    navigate('/archived', { replace: true, state: { deleted } }),
  );
  const students = useCourseStudents({
    courseId,
    course,
    notify,
    closeCourseForm: form.closeThen,
    onRestoreCourse: (value) => void archive.restore(value),
    courseBusy: archive.pending,
  });
  // Al archivar o restaurar cambian los botones de arriba.
  useRescueFocus(course && String(course.archivedAt !== null));

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <>
        <EmptyState
          icon={FolderSearch}
          heading="h2"
          title="No encontramos ese curso"
          action={
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-field px-2 font-semibold text-accent underline"
            >
              Volver a tus cursos
            </Link>
          }
        >
          Puede que la dirección esté mal escrita o que ese curso no sea tuyo.
        </EmptyState>
        {/* Si se perdió la respuesta al eliminarlo, la confirmación sigue para reintentar. */}
        {remove.dialog}
      </>
    );
  }

  if (!course) {
    return (
      <>
        <BackLink to="/">Tus cursos</BackLink>
        {error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <>
            <p role="status" className="sr-only">
              Cargando el curso…
            </p>
            <Skeleton className="mb-5 h-14 max-w-md" />
            <Skeleton className="h-52" />
          </>
        )}
      </>
    );
  }

  const Icon = courseIcon(course.icon);
  const archived = course.archivedAt !== null;

  return (
    <>
      <WithSidePanel panel={form.panel || students.panel}>
        {archived ? (
          <BackLink to="/archived">Cursos archivados</BackLink>
        ) : (
          <BackLink to="/">Tus cursos</BackLink>
        )}
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <span aria-hidden style={courseFaceStyle(course.color)} className="flex w-16 flex-col">
            <span className="course-face h-2 w-7 rounded-t-field" />
            <span className="course-face flex h-12 items-center justify-center rounded-field rounded-tl-none">
              <Icon className="size-7" strokeWidth={1.75} />
            </span>
          </span>
          <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
            <h2 className="text-2xl font-bold">{courseName(course)}</h2>
            <p className="text-sm text-muted">{details(course)}</p>
          </div>
          {!archived && (
            // En el teléfono: agregar a lo ancho y las otras dos abajo, a la mitad.
            <div className="flex flex-wrap gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
              {students.addButton && (
                <div className="flex max-sm:col-span-2 *:flex-1">{students.addButton}</div>
              )}
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() => students.closeThen(() => form.open(course))}
              >
                Editar
              </Button>
              <Button
                variant="quiet"
                icon={Archive}
                disabled={archive.pending}
                onClick={() =>
                  form.closeThen(() => students.closeThen(() => archive.archive(course)))
                }
              >
                Archivar
              </Button>
            </div>
          )}
        </div>

        {archived && (
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-72">
              <Notice>Este curso está archivado: se puede ver, pero no modificar.</Notice>
            </div>
            <Button
              icon={ArchiveRestore}
              loading={archive.pending}
              onClick={() => void archive.restore(course)}
            >
              Restaurar
            </Button>
            <Button
              variant="quiet"
              icon={Trash2}
              className="text-fail!"
              disabled={archive.pending}
              onClick={() => students.closeThen(() => remove.ask(course))}
            >
              Eliminar para siempre
            </Button>
          </div>
        )}

        {students.list}
      </WithSidePanel>
      {students.dialog}
      {archive.dialog}
      {remove.dialog}
      {notice}
    </>
  );
}
