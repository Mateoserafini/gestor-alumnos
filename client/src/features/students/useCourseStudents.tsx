import type { Course } from '@gestora/shared/courses';
import type { Student } from '@gestora/shared/students';
import { Plus, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate, useNavigationType } from 'react-router';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { ConfirmDialog } from '../../core/components/ConfirmDialog';
import { DeleteDialog } from '../../core/components/DeleteDialog';
import { EmptyState } from '../../core/components/EmptyState';
import { Skeleton } from '../../core/components/Skeleton';
import { useConfirmLeave } from '../../core/navigation/unsaved';
import { rescueFocus, useRescueFocus } from '../../core/navigation/useRescueFocus';
import { courseName } from '../courses/courseName';
import { LoadError } from '../courses/states';
import type { ShowNotice } from '../courses/useNotice';
import { AddStudentPanel, FailedAdditions } from './AddStudentPanel';
import { ArchivedStudents } from './ArchivedStudents';
import { studentName, useDeleteForever, useSetStudentArchived, useStudents } from './queries';
import { StudentPanel } from './StudentPanel';
import { GradeLegend, StudentTable } from './StudentTable';
import { useAddStudents } from './useAddStudents';

type Options = {
  courseId: string;
  course?: Course;
  notify: ShowNotice;
  /** Cierra el formulario del curso antes de abrir otro panel. */
  closeCourseForm: (action: () => void) => void;
  onRestoreCourse: (course: Course) => void;
  courseBusy: boolean;
};

/**
 * Los alumnos dentro de la pantalla del curso: la lista, sus paneles (cuál está abierto lo dice la
 * dirección) y el archivo.
 */
export function useCourseStudents({
  courseId,
  course,
  notify,
  closeCourseForm,
  onRestoreCourse,
  courseBusy,
}: Options) {
  const navigate = useNavigate();
  const location = useLocation();
  const confirmLeave = useConfirmLeave();
  const studentId = useMatch('/courses/:courseId/students/:studentId')?.params.studentId;
  const state = location.state as { panel?: 'student' | 'add' } | null;
  const coursePath = `/courses/${courseId}`;
  const addOpen = !studentId && state?.panel === 'add';

  const active = useStudents(courseId);
  const archivedQuery = useStudents(courseId, { archived: true });
  const students = active.data;
  const archived = archivedQuery.data ?? [];
  const adding = useAddStudents(courseId, addOpen);
  const setArchived = useSetStudentArchived();
  const [asking, setAsking] = useState<Student | null>(null);
  const remove = useDeleteForever();
  const [deleting, setDeleting] = useState<Student | null>(null);
  // "Atrás" es salir de la pregunta; ya confirmada, se queda hasta saber cómo salió.
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType === 'POP' && !remove.isPending) setDeleting(null);
  }, [location.key]);

  const studentPath = (id: string) => `${coursePath}/students/${id}`;
  const goTo = (id: string) => void navigate(studentPath(id), { replace: true, state });

  const select = (id: string) => {
    if (id === studentId) return;
    if (studentId) return goTo(id);
    const open = () => void navigate(studentPath(id), { state: { panel: 'student' } });
    closeCourseForm(() => (addOpen ? adding.leaveDraft(open) : open()));
  };

  const closePanel = () => {
    // Si se abrió desde la lista, cerrar es volver: así "atrás" no lo reabre.
    if (studentId && state?.panel === 'student') void navigate(-1);
    else void navigate(coursePath, { replace: true });
  };

  const openAdd = () =>
    closeCourseForm(() =>
      confirmLeave(() => {
        adding.reset();
        void navigate(coursePath, { replace: true, state: { panel: 'add' } });
      }, coursePath),
    );

  /** Cierra el panel de alumnos que haya, preguntando si se perdería algo. */
  const closeThen = (action: () => void) => {
    if (!studentId && !addOpen) return action();
    const close = () => {
      void navigate(coursePath, { replace: true });
      action();
    };
    if (addOpen) adding.leaveDraft(close);
    else confirmLeave(close, coursePath);
  };

  async function changeArchived(student: Student, value: boolean) {
    try {
      await setArchived.mutateAsync({ id: student.id, archived: value });
      if (value) {
        void navigate(coursePath, { replace: true });
        notify(
          `Se archivó a ${studentName(student)}. Está en Alumnos archivados, abajo de la lista.`,
        );
      } else notify(`Se restauró a ${studentName(student)}.`);
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }

  async function deleteForever(student: Student) {
    await remove.mutateAsync({ courseId, studentId: student.id });
    setDeleting(null);
    if (studentId === student.id) void navigate(coursePath, { replace: true });
    notify(`Se eliminó a ${studentName(student)}.`);
  }

  // Al cerrar el panel, el foco vuelve a la fila del último que vio.
  const last = useRef(studentId);
  useEffect(() => {
    if (!studentId && !addOpen && last.current) {
      const row = document.querySelector<HTMLElement>(
        `[data-student="${CSS.escape(last.current)}"]`,
      );
      // Archivado, ya no tiene fila.
      if (row) row.focus();
      else rescueFocus();
    }
    last.current = studentId;
  }, [studentId, addOpen]);
  useRescueFocus(students?.length);
  useRescueFocus(archivedQuery.data?.length);

  const courseArchived = !!course && course.archivedAt !== null;
  const add = (
    <Button icon={Plus} onClick={openAdd}>
      Agregar alumno
    </Button>
  );
  const inArchived = archived.some((student) => student.id === studentId);
  const panelList = inArchived ? archived : students;

  const panel = !course ? null : studentId ? (
    <StudentPanel
      courseName={courseName(course)}
      courseArchived={courseArchived}
      studentId={studentId}
      list={panelList}
      loaded={!!students && !!archivedQuery.data}
      error={active.error ?? archivedQuery.error}
      onRetry={() => {
        void active.refetch();
        void archivedQuery.refetch();
      }}
      onClose={closePanel}
      onGo={goTo}
      onSaved={() => notify('Cambios guardados.')}
      onArchive={setAsking}
      onRestore={(student) => void changeArchived(student, false)}
      onRestoreCourse={() => onRestoreCourse(course)}
      onDelete={setDeleting}
      busy={setArchived.isPending || courseBusy}
    />
  ) : (
    addOpen &&
    !courseArchived && (
      <AddStudentPanel
        courseName={courseName(course)}
        adding={adding}
        active={students ?? []}
        archived={archived}
        onClose={() =>
          adding.leaveDraft(() => void navigate(coursePath, { replace: true }))
        }
      />
    )
  );

  const list = (
    <>
      <h3 className="sr-only">Alumnos</h3>
      {!addOpen && adding.additions.some((addition) => addition.status === 'failed') && (
        <div className="mb-4 flex flex-col gap-2">
          <FailedAdditions adding={adding} />
        </div>
      )}
      {!students ? (
        active.error ? (
          <LoadError error={active.error} onRetry={() => void active.refetch()} />
        ) : (
          <>
            <p role="status" className="sr-only">
              Cargando los alumnos…
            </p>
            <Skeleton className="h-72 rounded-card" />
          </>
        )
      ) : students.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={courseArchived ? 'El curso no tiene alumnos' : 'Todavía no hay alumnos'}
          action={courseArchived ? undefined : add}
        >
          {courseArchived
            ? 'No quedó ninguno cargado en la lista.'
            : 'Cargá el primero y va a aparecer acá, con la nota final de cada núcleo.'}
        </EmptyState>
      ) : (
        <>
          <StudentTable students={students} selectedId={studentId} onSelect={select} />
          <GradeLegend />
        </>
      )}
      <ArchivedStudents
        students={archived}
        busy={setArchived.isPending}
        onSelect={select}
        onRestore={courseArchived ? undefined : (student) => void changeArchived(student, false)}
        onDelete={setDeleting}
      />
    </>
  );

  const dialog = (
    <>
      <ConfirmDialog
        open={asking !== null}
        title={`¿Archivar a ${asking ? studentName(asking) : 'este alumno'}?`}
        description="No se pierde nada: sus datos y sus notas quedan guardados, y se puede restaurar cuando quieras desde Alumnos archivados, abajo de la lista. Desde ahí también se puede eliminar para siempre."
        confirmLabel="Archivar"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asking) void changeArchived(asking, true);
        }}
      />
      {deleting && course && (
        <DeleteDialog
          title={`¿Eliminar para siempre a ${studentName(deleting)}?`}
          what="el apellido"
          expected={deleting.lastName}
          onCancel={() => setDeleting(null)}
          onDelete={() => deleteForever(deleting)}
        >
          <p>
            Se borran su nombre, todas sus notas y sus observaciones de {courseName(course)}.
          </p>
        </DeleteDialog>
      )}
    </>
  );

  return {
    list,
    panel,
    dialog,
    /** El botón del encabezado; con la lista vacía lo ofrece el hueco. */
    addButton: !courseArchived && !!students?.length && add,
    closeThen,
  };
}
