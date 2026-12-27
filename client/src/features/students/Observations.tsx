import {
  STUDENT_OBSERVATIONS_MAX_LENGTH,
  updateStudentInputSchema,
  type Student,
} from '@gestora/shared/students';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { CONTROL_CLASS, Field } from '../../core/components/Field';
import { Notice } from '../../core/components/Notice';
import { Skeleton } from '../../core/components/Skeleton';
import { useUnsaved } from '../../core/navigation/unsaved';
import { useAuth } from '../auth/AuthProvider';
import { LoadError } from '../courses/states';
import { focusInvalid } from './names';
import { useStudent, useUpdateStudent } from './queries';

/** Desde acá se muestra el contador. */
const COUNTER_FROM = STUDENT_OBSERVATIONS_MAX_LENGTH - 500;

/** El texto largo del alumno. Como el nombre, se guarda con "Guardar". */
export function Observations({
  student,
  readOnly,
  onUnsaved,
  onSaved,
}: {
  student: Student;
  readOnly: boolean;
  onUnsaved: (unsaved: boolean) => void;
  onSaved: () => void;
}) {
  const { data, error: loadError, refetch } = useStudent(student.courseId, student.id);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const update = useUpdateStudent();
  const busy = useRef(false);
  const headingId = useId();
  const saved = data?.observations;
  const dirty = draft !== null && saved !== undefined && draft !== saved;
  useUnsaved({ when: dirty });
  // Si la sesión termina, el ingreso dice que quedó algo; el texto no se guarda en ningún lado.
  const { watchUnsaved } = useAuth();
  useEffect(() => watchUnsaved(() => dirty), [dirty, watchUnsaved]);
  useEffect(() => {
    onUnsaved(dirty);
    return () => onUnsaved(false);
  }, [dirty, onUnsaved]);

  const reset = () => {
    setDraft(null);
    setError(undefined);
    setFormError(undefined);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || readOnly || busy.current) return;
    const parsed = updateStudentInputSchema.safeParse({ observations: draft });
    if (!parsed.success) {
      flushSync(() => setError(parsed.error.issues[0]!.message));
      return focusInvalid(event.currentTarget);
    }
    busy.current = true;
    setFormError(undefined);
    try {
      await update.mutateAsync({ id: student.id, input: parsed.data });
      // Lo que haya seguido escribiendo mientras tanto se conserva.
      setDraft((current) => (current === draft ? null : current));
      onSaved();
    } catch (failure) {
      setFormError(errorMessage(failure));
    } finally {
      busy.current = false;
    }
  }

  const content = () => {
    // Sin haberlo leído no se puede escribir: se pisaría lo que no se ve.
    if (saved === undefined) {
      return loadError ? (
        <LoadError error={loadError} onRetry={() => void refetch()} />
      ) : (
        <>
          <p role="status" className="sr-only">
            Cargando las observaciones…
          </p>
          <Skeleton className="h-72" />
        </>
      );
    }
    // Lo archivado se lee; lo que haya quedado sin guardar sigue a la vista hasta descartarlo.
    if (readOnly && !dirty) {
      return saved ? (
        <p className="whitespace-pre-wrap">{saved}</p>
      ) : (
        <p className="text-muted">Sin observaciones.</p>
      );
    }
    const value = draft ?? saved;
    return (
      <form noValidate onSubmit={submit} className="flex flex-col gap-3">
        <Field
          label="Observaciones"
          hideLabel
          description={
            value.length >= COUNTER_FROM
              ? `${value.length} de ${STUDENT_OBSERVATIONS_MAX_LENGTH} caracteres.`
              : undefined
          }
          error={error}
        >
          {(control) => (
            <textarea
              {...control}
              readOnly={readOnly}
              value={value}
              onChange={(event) => {
                const next = event.target.value;
                // Escrito de vuelta como está guardado no es un borrador, salvo con un guardado en
                // camino: ahí lo guardado está por cambiar.
                if (next === saved && !update.isPending) return reset();
                setDraft(next);
                setError(undefined);
              }}
              className={`${CONTROL_CLASS} h-72 resize-y py-2`}
            />
          )}
        </Field>
        {formError && <Notice tone="error">{formError}</Notice>}
        {dirty && (
          <div className="flex gap-2">
            {!readOnly && (
              <Button type="submit" loading={update.isPending} className="flex-1">
                Guardar
              </Button>
            )}
            <Button variant="secondary" disabled={update.isPending} onClick={reset}>
              {readOnly ? 'Descartar' : 'Cancelar'}
            </Button>
          </div>
        )}
      </form>
    );
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-base font-bold">
        Observaciones
      </h3>
      {content()}
    </section>
  );
}
