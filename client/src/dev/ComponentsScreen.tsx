import { Archive, BookOpen, Pencil, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../core/components/Button';
import { Card } from '../core/components/Card';
import { ColorPicker } from '../core/components/ColorPicker';
import { ConfirmDialog } from '../core/components/ConfirmDialog';
import { CourseCard } from '../core/components/CourseCard';
import { EmptyState } from '../core/components/EmptyState';
import { GradeBadge } from '../core/components/GradeBadge';
import { IconButton } from '../core/components/IconButton';
import { IconPicker } from '../core/components/IconPicker';
import { Notice } from '../core/components/Notice';
import { NumberStepper } from '../core/components/NumberStepper';
import { PasswordField } from '../core/components/PasswordField';
import { SelectField } from '../core/components/SelectField';
import { Skeleton } from '../core/components/Skeleton';
import { TextField } from '../core/components/TextField';
import { COURSE_COLORS } from '../core/design/courseColors';
import { COURSES } from './fixtures';

const STATES = [
  ['Normal', {}],
  ['Con el mouse encima', { 'data-force': 'hover' }],
  ['Con foco', { 'data-force': 'focus' }],
  ['Desactivado', { disabled: true }],
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-rule py-6">
      <h3 className="mb-4 text-xl font-bold">{title}</h3>
      {children}
    </section>
  );
}

function State({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <span className="text-xs text-muted">{name}</span>
      {children}
    </div>
  );
}

export function ComponentsScreen() {
  const [color, setColor] = useState<string>(COURSE_COLORS[6]!.value);
  const [icon, setIcon] = useState('calculator');
  const [nuclei, setNuclei] = useState(8);
  const [dialog, setDialog] = useState(false);
  const [toast, setToast] = useState(false);
  const { id: _id, ...card } = COURSES[1]!;

  return (
    <>
      <h2 className="mb-4 text-2xl font-bold">Componentes</h2>

      <Section title="Botones">
        <div className="flex flex-col gap-4">
          {(['primary', 'secondary', 'quiet'] as const).map((variant) => (
            <div key={variant} className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              {STATES.map(([name, props]) => (
                <State key={name} name={name}>
                  <Button variant={variant} icon={Plus} {...props}>
                    Crear curso
                  </Button>
                </State>
              ))}
              <State name="Cargando">
                <Button variant={variant} loading>
                  Guardando
                </Button>
              </State>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {STATES.map(([name, props]) => (
              <State key={name} name={name}>
                <IconButton label="Editar curso" icon={Pencil} {...props} />
              </State>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Campos">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STATES.map(([name, props]) => (
            <TextField key={name} label={name} defaultValue="Colegio del Aromo" {...props} />
          ))}
          <TextField
            label="Con ayuda"
            placeholder="3° B"
            description="Año y división, como lo escribís vos."
          />
          <TextField label="Con error" defaultValue="" error="Escribí el nombre del colegio." />
          <PasswordField label="Contraseña" defaultValue="inventada" />
          <PasswordField
            label="Contraseña con error"
            defaultValue="123"
            error="Usá 8 caracteres o más."
          />
          {STATES.map(([name, props]) => (
            <SelectField key={name} label={`Turno, ${name.toLowerCase()}`} {...props}>
              <option>Mañana</option>
              <option>Tarde</option>
            </SelectField>
          ))}
          <SelectField label="Turno con error" error="Elegí un turno.">
            <option value="">Sin elegir</option>
          </SelectField>
          <NumberStepper label="Núcleos" min={1} max={20} value={nuclei} onChange={setNuclei} />
          <NumberStepper label="En el mínimo" min={1} max={20} value={1} onChange={() => {}} />
          <NumberStepper
            label="Desactivado"
            min={1}
            max={20}
            value={8}
            disabled
            onChange={() => {}}
          />
          <NumberStepper
            label="Con error"
            min={1}
            max={10}
            value={7}
            error="Borrá antes las notas de esos núcleos."
            onChange={() => {}}
          />
        </div>
      </Section>

      <Section title="Color e ícono de la carpeta">
        <div className="grid gap-6 lg:grid-cols-2">
          <ColorPicker label="Color" value={color} onChange={setColor} />
          <IconPicker label="Ícono" value={icon} onChange={setIcon} />
          <ColorPicker label="Color desactivado" value={color} onChange={setColor} disabled />
        </div>
      </Section>

      <Section title="Carpetas y hojas">
        <div className="grid items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STATES.slice(0, 3).map(([name, props]) => (
            <State key={name} name={name}>
              <CourseCard
                {...card}
                color={color}
                icon={icon}
                to="?pantalla=componentes"
                className="w-full"
                {...props}
              />
            </State>
          ))}
          <State name="Hoja base">
            <Card className="w-full p-5">
              <p className="font-semibold">Una hoja</p>
              <p className="text-sm text-muted">Para agrupar lo que va junto.</p>
            </Card>
          </State>
        </div>
      </Section>

      <Section title="Notas">
        <div className="flex flex-wrap gap-6">
          <State name="Aprobado">
            <GradeBadge grade={{ status: 'passed', score: 9 }} />
          </State>
          <State name="No aprobado">
            <GradeBadge grade={{ status: 'failed', score: 5 }} />
          </State>
          <State name="Ausente">
            <GradeBadge grade={{ status: 'absent' }} />
          </State>
          <State name="Sin nota">
            <GradeBadge grade={{ status: 'none' }} />
          </State>
        </div>
      </Section>

      <Section title="Avisos y confirmación">
        <div className="grid gap-3 lg:grid-cols-3">
          <Notice>Los cambios se guardan cuando tocás Guardar.</Notice>
          <Notice tone="success">Curso creado.</Notice>
          <Notice tone="error" onDismiss={() => {}}>
            No pudimos guardar. Revisá la conexión y probá de nuevo.
          </Notice>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="secondary" icon={Archive} onClick={() => setDialog(true)}>
            Archivar curso
          </Button>
          <Button variant="secondary" onClick={() => setToast(true)}>
            Mostrar aviso flotante
          </Button>
        </div>
        <ConfirmDialog
          open={dialog}
          title="¿Archivar 3° B Matemática?"
          description="Deja de verse en tus cursos. Las notas se conservan y lo podés recuperar."
          confirmLabel="Archivar"
          onConfirm={() => {
            setDialog(false);
            setToast(true);
          }}
          onCancel={() => setDialog(false)}
        />
        {toast && (
          <Notice tone="success" floating onDismiss={() => setToast(false)}>
            Curso archivado.
          </Notice>
        )}
      </Section>

      <Section title="Vacío y cargando">
        <div className="grid gap-5 lg:grid-cols-2">
          <EmptyState
            icon={BookOpen}
            title="Este curso no tiene alumnos"
            action={<Button icon={Plus}>Agregar alumno</Button>}
          >
            Cargalos de a uno. Se ordenan solos por apellido.
          </EmptyState>
          <div role="status" aria-label="Cargando" className="flex flex-col gap-3">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-3/4" />
          </div>
        </div>
      </Section>
    </>
  );
}
