import { ArrowLeft, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '../core/components/Button';
import { GradeBadge } from '../core/components/GradeBadge';
import { Notice } from '../core/components/Notice';
import { SelectField } from '../core/components/SelectField';
import { SidePanel, WithSidePanel } from '../core/components/SidePanel';
import { TextField } from '../core/components/TextField';
import { courseFaceStyle } from '../core/design/courseColors';
import { courseIcon } from '../core/design/courseIcons';
import { SHIFT_LABELS } from '../core/design/shiftLabels';
import {
  COURSES,
  NUCLEI,
  nucleusFinal,
  PASSING_SCORE,
  STUDENTS,
  type DemoStudent,
  type NucleusCells,
} from './fixtures';

const ATTEMPT_LABELS = ['Evaluación', 'Recup. 1', 'Recup. 2'];
const SCORES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const FORM_ID = 'formulario-alumno';

export function StudentsScreen() {
  const course = COURSES[0]!;
  const Icon = courseIcon(course.icon);
  const [students, setStudents] = useState(STUDENTS);
  const [saved, setSaved] = useState(false);
  const [params, setParams] = useSearchParams();

  const selected = students.find((student) => String(student.id) === params.get('alumno'));
  const select = (id: number | null) =>
    setParams(
      (current) => {
        if (id === null) current.delete('alumno');
        else current.set('alumno', String(id));
        return current;
      },
      { replace: true },
    );

  return (
    <>
      <WithSidePanel
        panel={
          selected && (
            <StudentPanel
              key={selected.id}
              student={selected}
              courseName={`${course.gradeDivision} ${course.subject}`}
              onClose={() => select(null)}
              onSave={(next) => {
                setStudents((list) => list.map((item) => (item.id === next.id ? next : item)));
                setSaved(true);
                select(null);
              }}
            />
          )
        }
      >
        <Link
          to="?pantalla=cursos"
          className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-field text-sm font-semibold text-ink-2"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Tus cursos
        </Link>
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <span aria-hidden style={courseFaceStyle(course.color)} className="flex w-16 flex-col">
            <span className="course-face h-2 w-7 rounded-t-field" />
            <span className="course-face flex h-12 items-center justify-center rounded-field rounded-tl-none">
              <Icon className="size-7" strokeWidth={1.75} />
            </span>
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-2xl font-bold">
              {course.gradeDivision} {course.subject}
            </h2>
            <p className="text-sm text-muted">
              {course.school}, {SHIFT_LABELS[course.shift].toLowerCase()}, ciclo {course.schoolYear}.
              Se aprueba con {PASSING_SCORE}.
            </p>
          </div>
          <Button icon={Plus}>Agregar alumno</Button>
        </div>

        <StudentTable students={students} selectedId={selected?.id} onSelect={select} />

        <ul aria-label="Referencias" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {(
            [
              [{ status: 'passed', score: 8 }, 'Aprobado'],
              [{ status: 'failed', score: 4 }, 'No aprobado'],
              [{ status: 'absent' }, 'Ausente'],
              [{ status: 'none' }, 'Sin nota'],
            ] as const
          ).map(([grade, label]) => (
            <li key={label} className="flex items-center gap-2">
              <span aria-hidden className="flex">
                <GradeBadge grade={grade} />
              </span>
              {label}
            </li>
          ))}
        </ul>
      </WithSidePanel>

      {saved && (
        <Notice tone="success" floating onDismiss={() => setSaved(false)}>
          Cambios guardados.
        </Notice>
      )}
    </>
  );
}

function StudentTable({
  students,
  selectedId,
  onSelect,
}: {
  students: DemoStudent[];
  selectedId?: number;
  onSelect: (id: number) => void;
}) {
  return (
    <div className="md:overflow-x-auto md:rounded-card md:bg-sheet md:shadow-sheet">
      <table className="w-full border-collapse max-md:block">
        <caption className="sr-only">Nota final de cada núcleo por alumno</caption>
        <thead className="max-md:sr-only">
          <tr>
            <th
              scope="col"
              rowSpan={2}
              className="sticky left-0 bg-sheet px-4 pt-3 pb-2 text-left align-bottom text-sm font-semibold text-muted"
            >
              Alumno
            </th>
            <th
              scope="colgroup"
              colSpan={NUCLEI.length}
              className="px-1 pt-3 text-sm font-semibold text-muted"
            >
              Nota final por núcleo
            </th>
          </tr>
          <tr>
            {NUCLEI.map((nucleus) => (
              <th key={nucleus} scope="col" className="px-1 pb-2 text-sm font-bold tabular-nums">
                <span className="sr-only">Núcleo </span>
                {nucleus}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:flex max-md:flex-col max-md:gap-3">
          {students.map((student) => {
            const selected = student.id === selectedId;
            const surface = selected ? 'bg-accent-soft' : 'bg-sheet';
            return (
              <tr
                key={student.id}
                className={`border-t border-rule max-md:grid max-md:grid-cols-4 max-md:gap-x-2 max-md:gap-y-3 max-md:rounded-card max-md:border-0 max-md:p-3 max-md:shadow-sheet ${surface}`}
              >
                <th
                  scope="row"
                  className={`sticky left-0 py-1 pr-2 pl-2 text-left font-normal max-md:static max-md:col-span-4 max-md:p-0 ${surface}`}
                >
                  <button
                    type="button"
                    aria-current={selected || undefined}
                    onClick={() => onSelect(student.id)}
                    className="min-h-11 w-full min-w-40 rounded-field px-2 text-left underline-offset-4 hovered:underline max-md:font-bold aria-[current]:font-bold"
                  >
                    {student.lastName}, {student.firstName}
                  </button>
                </th>
                {student.cells.map((cells, index) => (
                  <td
                    key={index}
                    className="px-1 py-1 text-center max-md:flex max-md:flex-col max-md:items-center max-md:gap-1 max-md:p-0"
                  >
                    <span className="text-xs text-muted md:hidden">Núcleo {index + 1}</span>
                    <GradeBadge grade={nucleusFinal(cells)} />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StudentPanel({
  student,
  courseName,
  onClose,
  onSave,
}: {
  student: DemoStudent;
  courseName: string;
  onClose: () => void;
  onSave: (student: DemoStudent) => void;
}) {
  const [draft, setDraft] = useState(student);

  const setCell = (nucleus: number, attempt: number, value: string) =>
    setDraft((current) => ({
      ...current,
      cells: current.cells.map((cells, index) =>
        index === nucleus
          ? (cells.map((cell, i) => (i === attempt ? value : cell)) as NucleusCells)
          : cells,
      ),
    }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(draft);
  };

  return (
    <SidePanel
      title={`${student.lastName}, ${student.firstName}`}
      description={courseName}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={FORM_ID} className="flex-1">
            Guardar
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Nombre"
            value={draft.firstName}
            onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
          />
          <TextField
            label="Apellido"
            value={draft.lastName}
            onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
          />
        </div>
        <table className="w-full border-collapse">
          <caption className="mb-2 text-left text-base font-bold">Notas por núcleo</caption>
          <thead>
            <tr className="text-xs text-muted">
              <th scope="col" className="w-20 pb-1 text-left font-semibold">
                Núcleo
              </th>
              {ATTEMPT_LABELS.map((label) => (
                <th key={label} scope="col" className="px-0.5 pb-1 text-left font-semibold">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {draft.cells.map((cells, nucleus) => (
              <tr key={nucleus} className="border-t border-rule">
                <th scope="row" className="py-1 pr-1 text-left">
                  <span className="flex items-center gap-1.5">
                    <span className="w-4 text-right text-sm font-bold tabular-nums">
                      {nucleus + 1}
                    </span>
                    <GradeBadge grade={nucleusFinal(cells)} />
                  </span>
                </th>
                {cells.map((cell, attempt) => (
                  <td key={attempt} className="px-0.5 py-1">
                    <SelectField
                      label={`Núcleo ${nucleus + 1}, ${ATTEMPT_LABELS[attempt]}`}
                      hideLabel
                      value={cell}
                      onChange={(event) => setCell(nucleus, attempt, event.target.value)}
                      className="tabular-nums max-sm:pr-5! max-sm:pl-2!"
                    >
                      <option value=""></option>
                      {SCORES.map((score) => (
                        <option key={score} value={score}>
                          {score}
                        </option>
                      ))}
                      <option value="absent">Ausente</option>
                    </SelectField>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </form>
    </SidePanel>
  );
}
