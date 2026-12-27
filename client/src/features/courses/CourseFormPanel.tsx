import { fieldIssueSchema } from '@gestora/shared/api';
import {
  createCourseInputSchema,
  DEFAULT_NUCLEUS_COUNT,
  DEFAULT_PASSING_SCORE,
  MAX_NUCLEUS_COUNT,
  MIN_NUCLEUS_COUNT,
  SHIFTS,
  type Course,
} from '@gestora/shared/courses';
import { MAX_SCORE, MIN_SCORE } from '@gestora/shared/grades';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { ColorPicker } from '../../core/components/ColorPicker';
import { CourseFolder } from '../../core/components/CourseCard';
import { IconPicker } from '../../core/components/IconPicker';
import { Notice } from '../../core/components/Notice';
import { NumberStepper } from '../../core/components/NumberStepper';
import { SelectField } from '../../core/components/SelectField';
import { SidePanel } from '../../core/components/SidePanel';
import { TextField } from '../../core/components/TextField';
import { COURSE_COLORS } from '../../core/design/courseColors';
import { COURSE_ICONS } from '../../core/design/courseIcons';
import { SHIFT_NAMES } from '../../core/design/shiftLabels';
import { courseName } from './courseName';
import { useCourses, useSaveCourse } from './queries';

/** Campos que muestran su propio error; los demás van arriba del botón. */
const FIELDS = [
  'school',
  'subject',
  'gradeDivision',
  'schoolYear',
  'shift',
  'nucleusCount',
  'passingScore',
] as const;
type FieldErrors = Partial<Record<(typeof FIELDS)[number], string>>;

function initialValues(course?: Course) {
  return {
    school: course?.school ?? '',
    subject: course?.subject ?? '',
    gradeDivision: course?.gradeDivision ?? '',
    schoolYear: String(course?.schoolYear ?? new Date().getFullYear()),
    shift: course?.shift ?? '',
    color: course?.color ?? COURSE_COLORS[0].value,
    icon: course?.icon ?? COURSE_ICONS[0].id,
    nucleusCount: course?.nucleusCount ?? DEFAULT_NUCLEUS_COUNT,
    passingScore: course?.passingScore ?? DEFAULT_PASSING_SCORE,
  };
}
type Values = ReturnType<typeof initialValues>;

/** El primer mensaje de cada campo; `rest` es el primero que no tiene dónde mostrarse. */
function splitIssues(issues: unknown[]) {
  const fields: FieldErrors = {};
  let rest: string | undefined;
  for (const issue of issues) {
    const parsed = fieldIssueSchema.safeParse(issue);
    if (!parsed.success) continue;
    const field = FIELDS.find((name) => name === parsed.data.path[0]);
    if (field) fields[field] ??= parsed.data.message;
    else rest ??= parsed.data.message;
  }
  return { fields, rest };
}

/** Colegios que ya usó, en los cursos activos y en los archivados. */
function useUsedSchools() {
  const active = useCourses().data ?? [];
  const archived = useCourses({ archived: true }).data ?? [];
  return [...new Set([...active, ...archived].map((course) => course.school))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
}

type CourseFormPanelProps = {
  /** Sin curso, se crea uno. */
  course?: Course;
  onClose: () => void;
  onSaved: (course: Course) => void;
  onDirtyChange: (dirty: boolean) => void;
};

export function CourseFormPanel({ course, onClose, onSaved, onDirtyChange }: CourseFormPanelProps) {
  // Lo que había al abrir: una relectura del curso no cambia el formulario a medio escribir.
  const [initial] = useState(() => initialValues(course));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const save = useSaveCourse();
  const schools = useUsedSchools();
  const busy = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const focusError = useRef(false);
  const formId = useId();
  const schoolsId = useId();

  // El aviso aparece debajo del último campo: que no quede tapado por el pie del panel.
  const reveal = useCallback((node: HTMLElement | null) => {
    node?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  // Solo después de enviar: al corregir un campo el foco no salta al siguiente.
  useEffect(() => {
    if (!focusError.current) return;
    focusError.current = false;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    invalid?.focus();
    invalid?.scrollIntoView?.({ block: 'center' });
  }, [errors]);

  function set<K extends keyof Values>(name: K, value: Values[K]) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  const text = (name: 'school' | 'subject' | 'gradeDivision' | 'schoolYear') => ({
    value: values[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => set(name, event.target.value),
  });

  function showErrors(fields: FieldErrors, rest?: string) {
    focusError.current = true;
    setErrors(fields);
    setFormError(rest);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const parsed = createCourseInputSchema.safeParse({
      ...values,
      schoolYear: values.schoolYear.trim() ? Number(values.schoolYear) : undefined,
    });
    if (!parsed.success) {
      const { fields, rest } = splitIssues(parsed.error.issues);
      showErrors(fields, rest);
      return;
    }

    busy.current = true;
    showErrors({});
    try {
      const { data } = await save.mutateAsync({ id: course?.id, input: parsed.data });
      onSaved(data.course);
    } catch (error) {
      const apiError = error instanceof ApiRequestError ? error : undefined;
      if (apiError?.code === 'NUCLEI_IN_USE') {
        showErrors({ nucleusCount: apiError.message });
        return;
      }
      const { fields, rest } = splitIssues(
        apiError?.code === 'VALIDATION_ERROR' ? apiError.details : [],
      );
      showErrors(fields, Object.keys(fields).length > 0 ? rest : (rest ?? errorMessage(error)));
    } finally {
      busy.current = false;
    }
  }

  // Mientras guarda no se cierra: el resultado tiene que verse.
  const close = () => {
    if (!busy.current) onClose();
  };

  return (
    <SidePanel
      title={course ? 'Editar curso' : 'Crear curso'}
      description={course && courseName(course)}
      onClose={close}
      footer={
        <>
          <Button type="submit" form={formId} loading={save.isPending} className="flex-1">
            {course ? 'Guardar' : 'Crear curso'}
          </Button>
          <Button variant="secondary" disabled={save.isPending} onClick={close}>
            Cancelar
          </Button>
        </>
      }
    >
      <form
        ref={form}
        id={formId}
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-4 [&_:is(input,select)]:scroll-mt-48"
      >
        <div
          role="group"
          aria-label="Vista previa de la carpeta"
          className="z-10 -my-2 flex bg-sheet py-2 [@media(min-height:40rem)]:sticky [@media(min-height:40rem)]:-top-4"
        >
          <CourseFolder
            compact
            gradeDivision={values.gradeDivision.trim() || 'Año y división'}
            subject={values.subject.trim()}
            school={values.school.trim() || 'Colegio'}
            schoolYear={values.schoolYear}
            shift={SHIFTS.find((shift) => shift === values.shift)}
            color={values.color}
            icon={values.icon}
          />
        </div>

        <TextField label="Colegio" list={schoolsId} autoComplete="off" {...text('school')} />
        <datalist id={schoolsId}>
          {schools.map((school) => (
            <option key={school} value={school} />
          ))}
        </datalist>
        <TextField label="Materia" description="Opcional." {...text('subject')} />
        <TextField
          label="Año y división"
          description="Por ejemplo, 3° B."
          autoComplete="off"
          {...text('gradeDivision')}
        />
        <div className="grid grid-cols-2 items-start gap-3">
          <TextField
            label="Ciclo lectivo"
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
            {...text('schoolYear')}
          />
          <SelectField
            label="Turno"
            value={values.shift}
            error={errors.shift}
            onChange={(event) => set('shift', event.target.value as Values['shift'])}
          >
            <option value="">Sin turno</option>
            {SHIFTS.map((shift) => (
              <option key={shift} value={shift}>
                {SHIFT_NAMES[shift]}
              </option>
            ))}
          </SelectField>
        </div>
        <ColorPicker label="Color" value={values.color} onChange={(next) => set('color', next)} />
        <IconPicker label="Ícono" value={values.icon} onChange={(next) => set('icon', next)} />
        <NumberStepper
          label="Cantidad de núcleos"
          min={MIN_NUCLEUS_COUNT}
          max={MAX_NUCLEUS_COUNT}
          value={values.nucleusCount}
          error={errors.nucleusCount}
          onChange={(next) => set('nucleusCount', next)}
        />
        <NumberStepper
          label="Nota de aprobación"
          min={MIN_SCORE}
          max={MAX_SCORE}
          value={values.passingScore}
          error={errors.passingScore}
          onChange={(next) => set('passingScore', next)}
        />
        {course && values.passingScore !== course.passingScore && (
          <div ref={reveal}>
            <Notice>
              Al guardar, las notas ya cargadas se vuelven a evaluar: se aprueba con{' '}
              {values.passingScore}.
            </Notice>
          </div>
        )}
        {formError && <Notice tone="error">{formError}</Notice>}
      </form>
    </SidePanel>
  );
}
