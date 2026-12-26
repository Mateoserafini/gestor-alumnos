import { Moon, Sun, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AppShell } from '../app/AppShell';
import { Button } from '../core/components/Button';
import { applyStoredTheme } from '../core/design/theme';
import { ComponentsScreen } from './ComponentsScreen';
import { CoursesScreen } from './CoursesScreen';
import { PaletteScreen } from './PaletteScreen';
import { SignInScreen } from './SignInScreen';
import { StudentsScreen } from './StudentsScreen';

const SCREENS = [
  ['cursos', 'Cursos'],
  ['vacio', 'Sin cursos'],
  ['curso', 'Alumnos'],
  ['ingreso', 'Ingreso'],
  ['paleta', 'Paleta'],
  ['componentes', 'Componentes'],
] as const;

/** Vista de diseño, solo en desarrollo: pantallas armadas con datos inventados. */
export default function DesignPage() {
  const [params, setParams] = useSearchParams();
  const screen = params.get('pantalla') ?? 'cursos';
  const dark = params.get('tema') === 'oscuro';

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    return applyStoredTheme;
  }, [dark]);

  const href = (next: string) => `?pantalla=${next}${dark ? '&tema=oscuro' : ''}`;

  return (
    <>
      <nav
        data-behind-panel
        aria-label="Pantallas de la vista de diseño"
        className="flex min-h-12 flex-wrap items-center gap-1 border-b border-rule bg-paper-3 px-3 text-sm"
      >
        {SCREENS.map(([id, label]) => (
          <Link
            key={id}
            to={href(id)}
            aria-current={id === screen ? 'page' : undefined}
            className="flex min-h-11 items-center rounded-field px-2.5 aria-[current]:font-bold aria-[current]:underline"
          >
            {label}
          </Link>
        ))}
        <Button
          variant="quiet"
          icon={dark ? Sun : Moon}
          className="ml-auto"
          onClick={() =>
            setParams((current) => {
              if (dark) current.delete('tema');
              else current.set('tema', 'oscuro');
              return current;
            })
          }
        >
          {dark ? 'Ver en claro' : 'Ver en oscuro'}
        </Button>
      </nav>

      {screen === 'ingreso' ? (
        <SignInScreen />
      ) : (
        <AppShell
          userMenu={
            <Button variant="quiet" icon={UserRound}>
              Marcela
            </Button>
          }
        >
          {screen === 'cursos' && <CoursesScreen />}
          {screen === 'vacio' && <CoursesScreen empty />}
          {screen === 'curso' && <StudentsScreen />}
          {screen === 'paleta' && <PaletteScreen />}
          {screen === 'componentes' && <ComponentsScreen />}
        </AppShell>
      )}
    </>
  );
}
