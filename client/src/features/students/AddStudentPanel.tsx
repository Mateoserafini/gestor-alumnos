import { createStudentInputSchema, type Student } from '@gestora/shared/students';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { SidePanel } from '../../core/components/SidePanel';
import { TextField } from '../../core/components/TextField';
import { fieldErrors, focusInvalid, sameName, type NameErrors } from './names';
import { studentName } from './queries';
import type { AddStudents } from './useAddStudents';

/** Los que no se pudieron agregar: quedan a la vista hasta reintentar o descartar. */
export function FailedAdditions({ adding }: { adding: AddStudents }) {
  return adding.additions
    .filter((addition) => addition.status === 'failed')
    .map((addition) => (
      <div
        key={addition.id}
        role="alert"
        className="rounded-field bg-fail-soft px-3 py-2 text-sm wrap-anywhere"
      >
        <p className="font-semibold text-fail">
          No se pudo agregar a {studentName(addition.input)}. {addition.error}
        </p>
        <div className="mt-1 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => adding.retry(addition)}>
            Reintentar
          </Button>
          <Button variant="quiet" onClick={() => adding.discard(addition.id)}>
            Descartar
          </Button>
        </div>
      </div>
    ));
}

export function AddStudentPanel({
  courseName,
  adding,
  active,
  archived,
  onClose,
}: {
  courseName: string;
  adding: AddStudents;
  active: Student[];
  archived: Student[];
  onClose: () => void;
}) {
  const { draft, setDraft } = adding;
  const [errors, setErrors] = useState<NameErrors>({});
  const first = useRef<HTMLInputElement>(null);
  const formId = useId();

  // Con un efecto y no con `autoFocus`: en desarrollo React monta dos veces y el foco se perdía.
  useEffect(() => first.current?.focus(), []);

  const typed = draft.firstName.trim() !== '' && draft.lastName.trim() !== '';
  const saving = adding.additions.filter((addition) => addition.status === 'saving');
  const onItsWay = saving.map((addition) => addition.input);
  const repeated = typed && [...active, ...onItsWay].some((other) => sameName(other, draft));
  const repeatedArchived = typed && !repeated && archived.some((other) => sameName(other, draft));

  const set = (name: 'firstName' | 'lastName', value: string) => {
    setDraft((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createStudentInputSchema.safeParse(draft);
    if (!parsed.success) {
      flushSync(() => setErrors(fieldErrors(parsed.error.issues)));
      return focusInvalid(event.currentTarget);
    }
    // El formulario queda limpio enseguida: puede escribir el que sigue mientras se guarda.
    adding.add(parsed.data);
    first.current?.focus();
  }

  return (
    <SidePanel
      title="Agregar alumno"
      description={courseName}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} className="flex-1">
            Agregar
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Listo
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          ref={first}
          label="Nombre"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          value={draft.firstName}
          error={errors.firstName}
          onChange={(event) => set('firstName', event.target.value)}
        />
        <TextField
          label="Apellido"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          value={draft.lastName}
          error={errors.lastName}
          onChange={(event) => set('lastName', event.target.value)}
        />
        {(repeated || repeatedArchived) && (
          <Notice>
            {repeated
              ? 'Ya hay un alumno con ese nombre en este curso. Si es otra persona, agregalo igual.'
              : 'Hay un alumno archivado con ese nombre: lo podés restaurar desde Alumnos archivados.'}
          </Notice>
        )}
        <div role="status" className="text-sm wrap-anywhere">
          {saving.length > 0 ? (
            <p className="text-muted">
              Guardando a {saving.map((addition) => studentName(addition.input)).join('; ')}…
            </p>
          ) : (
            adding.added && (
              <p className="font-semibold text-pass">Agregaste a {studentName(adding.added)}.</p>
            )
          )}
        </div>
        <FailedAdditions adding={adding} />
      </form>
    </SidePanel>
  );
}
