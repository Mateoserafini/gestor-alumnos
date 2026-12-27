import { createStudentInputSchema, type Student } from '@gestora/shared/students';
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { SidePanel } from '../../core/components/SidePanel';
import { Skeleton } from '../../core/components/Skeleton';
import { TextField } from '../../core/components/TextField';
import { useConfirmLeave, useUnsaved } from '../../core/navigation/unsaved';
import { LoadError } from '../courses/states';
import { GradeGrid } from './GradeGrid';
import { unsavedText, useSaves } from './gradeSaves';
import { Observations } from './Observations';
import { studentName, useUpdateStudent } from './queries';
import { fieldErrors, focusInvalid, type NameErrors } from './names';

/** El nombre se guarda con "Guardar": a medio escribir no se manda nada. */
function NameForm({
  student,
  onUnsaved,
  onSaved,
}: {
  student: Student;
  onUnsaved: (unsaved: boolean) => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<{ firstName: string; lastName: string } | null>(null);
  const [errors, setErrors] = useState<NameErrors>({});
  const [formError, setFormError] = useState<string>();
  const rename = useUpdateStudent();
  const busy = useRef(false);
  const values = draft ?? student;
  const dirty =
    draft !== null && (draft.firstName !== student.firstName || draft.lastName !== student.lastName);
  useUnsaved({ when: dirty });
  useEffect(() => {
    onUnsaved(dirty);
    return () => onUnsaved(false);
  }, [dirty, onUnsaved]);

  const set = (name: 'firstName' | 'lastName', value: string) => {
    setDraft({ firstName: values.firstName, lastName: values.lastName, [name]: value });
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const reset = () => {
    setDraft(null);
    setErrors({});
    setFormError(undefined);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || busy.current) return;
    const parsed = createStudentInputSchema.safeParse(values);
    if (!parsed.success) {
      flushSync(() => setErrors(fieldErrors(parsed.error.issues)));
      return focusInvalid(event.currentTarget);
    }
    busy.current = true;
    setFormError(undefined);
    try {
      await rename.mutateAsync({ id: student.id, input: parsed.data });
      // Lo que haya seguido escribiendo mientras tanto se conserva.
      setDraft((current) => (current === draft ? null : current));
      onSaved();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      busy.current = false;
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          label="Nombre"
          autoComplete="off"
          value={values.firstName}
          error={errors.firstName}
          onChange={(event) => set('firstName', event.target.value)}
        />
        <TextField
          label="Apellido"
          autoComplete="off"
          value={values.lastName}
          error={errors.lastName}
          onChange={(event) => set('lastName', event.target.value)}
        />
      </div>
      {formError && <Notice tone="error">{formError}</Notice>}
      {dirty && (
        <div className="flex gap-2">
          <Button type="submit" loading={rename.isPending} className="flex-1">
            Guardar
          </Button>
          <Button variant="secondary" disabled={rename.isPending} onClick={reset}>
            Cancelar
          </Button>
        </div>
      )}
    </form>
  );
}

type StudentPanelProps = {
  courseName: string;
  courseArchived: boolean;
  studentId: string;
  /** La lista donde está (activos o archivados); `undefined` mientras se lee. */
  list?: Student[];
  /** Las dos listas ya se leyeron: si no está, no existe. */
  loaded: boolean;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
  onGo: (studentId: string) => void;
  /** Se guardó el nombre o las observaciones. */
  onSaved: () => void;
  onArchive: (student: Student) => void;
  onRestore: (student: Student) => void;
  onRestoreCourse: () => void;
  /** Eliminar para siempre: solo un alumno archivado. */
  onDelete: (student: Student) => void;
  busy: boolean;
};

export function StudentPanel({
  courseName,
  courseArchived,
  studentId: addressId,
  list,
  loaded,
  error,
  onRetry,
  onClose,
  onGo,
  onSaved,
  onArchive,
  onRestore,
  onRestoreCourse,
  onDelete,
  busy,
}: StudentPanelProps) {
  const saves = useSaves();
  /**
   * Al pasar de alumno se lo muestra antes de que la dirección lo alcance: la dirección se pinta
   * después, y las teclas seguirían cayendo en el anterior.
   */
  const [ahead, setAhead] = useState<{ from: string; to: string }>();
  const studentId = ahead?.from === addressId ? ahead.to : addressId;
  const index = list?.findIndex((student) => student.id === studentId) ?? -1;
  const student = list?.[index];
  const archived = !!student && student.archivedAt !== null;
  const readOnly = courseArchived || archived;
  const unsaved = saves.some((save) => save.studentId === studentId && save.status !== 'saved');
  const elsewhere = saves.filter((save) => save.studentId !== studentId && save.status === 'failed');
  const archiveHintId = useId();
  /** Hay un nombre u observaciones sin guardar: archivar los perdería. */
  const [renaming, setRenaming] = useState(false);
  const [writing, setWriting] = useState(false);
  const pending = unsaved
    ? 'Para archivar, primero tienen que guardarse las notas.'
    : renaming
      ? 'Para archivar, primero guardá o cancelá los cambios del nombre.'
      : writing && 'Para archivar, primero guardá o cancelá las observaciones.';

  const content = useRef<HTMLDivElement>(null);
  /** El último casillero donde estuvo: al pasar de alumno, el foco vuelve ahí. */
  const lastCell = useRef<string>(undefined);
  const focusOnArrival = useRef<string>(undefined);
  const confirmLeave = useConfirmLeave();

  const settleFocus = () => {
    const cell =
      lastCell.current &&
      content.current?.querySelector<HTMLElement>(`[data-cell="${lastCell.current}"]`);
    if (cell) return cell.focus();
    // El botón que se usó puede haber quedado deshabilitado: el foco sigue en el panel.
    const active = document.activeElement;
    if (active === document.body || active?.matches(':disabled')) {
      content.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    }
  };

  const go = (offset: -1 | 1) => {
    const next = list?.[index + offset];
    if (!next) return;
    let direct = true;
    let moved = false;
    // Se pinta antes de volver: la tecla que sigue ya cae en el alumno nuevo, o en el aviso de
    // que hay un nombre sin guardar.
    flushSync(() =>
      confirmLeave(() => {
        setAhead({ from: addressId, to: next.id });
        if (direct) moved = true;
        // Si preguntó antes, el foco se acomoda cuando el diálogo ya se cerró.
        else focusOnArrival.current = next.id;
        onGo(next.id);
      }, `/courses/${next.courseId}/students/${next.id}`),
    );
    direct = false;
    if (moved) settleFocus();
  };

  useEffect(() => {
    // La dirección llegó, o cambió por otro lado: vuelve a mandar ella.
    setAhead((current) => (current?.from === addressId ? current : undefined));
    if (focusOnArrival.current !== addressId) return;
    focusOnArrival.current = undefined;
    settleFocus();
  }, [addressId]);

  const step = (offset: -1 | 1, label: string) => {
    return (
      <Button
        variant="secondary"
        aria-label={label}
        disabled={!list?.[index + offset]}
        onClick={() => go(offset)}
        className="flex-1"
      >
        {offset < 0 && <ChevronLeft aria-hidden className="size-4" />}
        {offset < 0 ? 'Anterior' : 'Siguiente'}
        {offset > 0 && <ChevronRight aria-hidden className="size-4" />}
      </Button>
    );
  };

  return (
    <SidePanel
      title={student ? studentName(student) : 'Alumno'}
      description={courseName}
      onClose={onClose}
      footer={
        student && (
          <>
            {step(-1, 'Alumno anterior')}
            <p
              aria-live="polite"
              aria-atomic="true"
              className="flex shrink-0 items-center px-1 text-sm text-muted tabular-nums"
            >
              {/* Con el foco en una nota, así se sabe a quién se pasó. */}
              <span className="sr-only">{studentName(student)}, </span>
              {index + 1} de {list!.length}
            </p>
            {step(1, 'Alumno siguiente')}
          </>
        )
      }
    >
      {!student ? (
        loaded ? (
          <p>No encontramos ese alumno en este curso.</p>
        ) : error ? (
          <LoadError error={error} onRetry={onRetry} />
        ) : (
          <>
            <p role="status" className="sr-only">
              Cargando el alumno…
            </p>
            <Skeleton className="mb-4 h-11" />
            <Skeleton className="h-80" />
          </>
        )
      ) : (
        <div ref={content} className="flex flex-col gap-5 wrap-anywhere">
          {courseArchived ? (
            <div className="flex flex-col items-start gap-2">
              <Notice>El curso está archivado: se puede ver, pero no modificar.</Notice>
              <Button icon={ArchiveRestore} disabled={busy} onClick={onRestoreCourse}>
                Restaurar curso
              </Button>
            </div>
          ) : (
            archived && (
              <div className="flex flex-col items-start gap-2">
                <Notice>Este alumno está archivado: se puede ver, pero no modificar.</Notice>
                <Button icon={ArchiveRestore} disabled={busy} onClick={() => onRestore(student)}>
                  Restaurar
                </Button>
              </div>
            )
          )}
          {elsewhere.length > 0 && (
            <Notice tone="error">
              {unsavedText(elsewhere.length)} de otro alumno.{' '}
              <Link
                to={`/courses/${elsewhere[0]!.courseId}/students/${elsewhere[0]!.studentId}`}
                replace
                className="text-ink underline"
              >
                Ver a {elsewhere[0]!.studentName}
              </Link>
            </Notice>
          )}
          {!readOnly && (
            <NameForm
              key={`name-${student.id}`}
              student={student}
              onUnsaved={setRenaming}
              onSaved={onSaved}
            />
          )}
          {/* Sin `key`: al pasar de alumno el casillero con foco es el mismo y no se pierde nada. */}
          <GradeGrid
            student={student}
            readOnly={readOnly}
            onStep={go}
            onCellFocus={(position) => (lastCell.current = position)}
          />
          <Observations
            key={`observations-${student.id}`}
            student={student}
            readOnly={readOnly}
            onUnsaved={setWriting}
            onSaved={onSaved}
          />
          {!readOnly && (
            <div className="flex flex-col items-start border-t border-rule pt-3">
              <Button
                variant="quiet"
                icon={Archive}
                disabled={!!pending || busy}
                aria-describedby={pending ? archiveHintId : undefined}
                onClick={() => onArchive(student)}
              >
                Archivar alumno
              </Button>
              {pending && (
                <p id={archiveHintId} className="text-xs text-muted">
                  {pending}
                </p>
              )}
            </div>
          )}
          {/* Abajo y lejos de "Restaurar". */}
          {archived && (
            <div className="flex flex-col items-start border-t border-rule pt-3">
              <Button
                variant="quiet"
                icon={Trash2}
                className="text-fail!"
                disabled={busy}
                onClick={() => onDelete(student)}
              >
                Eliminar para siempre
              </Button>
            </div>
          )}
        </div>
      )}
    </SidePanel>
  );
}
