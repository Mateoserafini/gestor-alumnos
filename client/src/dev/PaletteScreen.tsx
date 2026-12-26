import { COURSE_COLORS, courseFaceStyle } from '../core/design/courseColors';
import { COURSE_ICONS } from '../core/design/courseIcons';
import { GradeBadge } from '../core/components/GradeBadge';

const BASE = [
  ['Fondo', 'bg-paper'],
  ['Hoja', 'bg-sheet'],
  ['Hueco', 'bg-paper-3'],
  ['Filete', 'bg-rule'],
  ['Borde de campo', 'bg-edge'],
  ['Texto suave', 'bg-muted'],
  ['Texto', 'bg-ink'],
  ['Principal', 'bg-accent'],
  ['Principal suave', 'bg-accent-soft'],
  ['Aprobado', 'bg-pass'],
  ['No aprobado', 'bg-fail'],
  ['Ausente', 'bg-absent'],
];

export function PaletteScreen() {
  return (
    <div className="flex flex-col gap-10">
      <section>
        <h2 className="mb-4 text-2xl font-bold">Colores de las carpetas</h2>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {COURSE_COLORS.map((color) => (
            <li key={color.value} style={courseFaceStyle(color.value)}>
              <span aria-hidden className="course-face block h-2 w-2/5 rounded-t-field" />
              <span className="course-face flex h-20 items-end rounded-card rounded-tl-none p-3 font-bold">
                {color.name}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Base</h2>
        <ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {BASE.map(([name, className]) => (
            <li key={name} className="text-sm">
              <span className={`mb-1 block h-12 rounded-field border border-rule ${className}`} />
              {name}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Tipografía y notas</h2>
        <p className="text-3xl font-bold">3° B Matemática</p>
        <p className="text-base">
          Atkinson Hyperlegible: distingue bien 1, l, I, 0 y O aun en letra chica.
        </p>
        <p className="mt-2 text-lg font-semibold tabular-nums">1111111111</p>
        <p className="text-lg font-semibold tabular-nums">8888888888</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <GradeBadge grade={{ status: 'passed', score: 10 }} />
          <GradeBadge grade={{ status: 'passed', score: 7 }} />
          <GradeBadge grade={{ status: 'failed', score: 4 }} />
          <GradeBadge grade={{ status: 'absent' }} />
          <GradeBadge grade={{ status: 'none' }} />
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Íconos</h2>
        <ul className="grid grid-cols-3 gap-3 text-sm sm:grid-cols-4 lg:grid-cols-8">
          {COURSE_ICONS.map(({ id, label, Icon }) => (
            <li key={id} className="flex flex-col items-center gap-1 text-center">
              <Icon aria-hidden className="size-7" strokeWidth={1.75} />
              {label}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
