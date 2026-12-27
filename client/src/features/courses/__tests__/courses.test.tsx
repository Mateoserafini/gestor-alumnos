import type { Course } from '@gestora/shared/courses';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createQueryClient } from '../../../core/api/query';
import { deferred, failure, fakeApi, json, session } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider } from '../../auth/AuthProvider';

const ID = '9c2f0a3e-1b7d-4c55-8e0a-2d9f6b1a4c01';
const OTHER_ID = '9c2f0a3e-1b7d-4c55-8e0a-2d9f6b1a4c02';

const course = (changes: Partial<Course> = {}): Course => ({
  id: ID,
  school: 'Colegio del Aromo',
  subject: 'Matemática',
  gradeDivision: '3° B',
  schoolYear: 2027,
  shift: 'morning',
  color: '#98dbf3',
  icon: 'calculator',
  nucleusCount: 8,
  passingScore: 7,
  archivedAt: null,
  studentCount: 28,
  ...changes,
});
const other = course({
  id: OTHER_ID,
  gradeDivision: '2° C',
  subject: null,
  school: 'Instituto Los Álamos',
  shift: null,
  studentCount: 1,
});
const archived = course({ archivedAt: '2027-03-01T10:00:00.000Z' });

const list = (...courses: Course[]) => json(200, { data: { courses } });
const one = (value: Course, status = 200) => json(status, { data: { course: value } });
const body = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, unknown>;

afterEach(() => vi.unstubAllGlobals());

function Location() {
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="location">{useLocation().pathname}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        atrás del navegador
      </button>
    </>
  );
}

function setup(routes: Parameters<typeof fakeApi>[0] = {}, path = '/') {
  const fake = fakeApi({
    '/auth/refresh': () => session(),
    '/courses': () => list(course(), other),
    '/courses?archived=true': () => list(),
    [`/courses/${ID}`]: () => one(course()),
    ...routes,
  });
  vi.stubGlobal('fetch', fake.fetch);
  const queryClient = createQueryClient();
  queryClient.getDefaultOptions().queries!.retryDelay = 0;
  render(
    <QueryClientProvider client={queryClient}>
      <TestRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );
  const sent = (route: string, method: string) =>
    fake.calls(route).filter(([, init]) => (init?.method ?? 'GET') === method);
  return { ...fake, sent, user: userEvent.setup() };
}

const panel = () => screen.getByRole('dialog', { name: /curso$/ });
const noPanel = () => expect(screen.queryByRole('dialog', { name: /curso$/ })).toBeNull();
const field = (label: string) => within(panel()).getByLabelText(label, { selector: 'input,select' });
const location = () => screen.getByTestId('location').textContent;
const card = (name: RegExp) => screen.getByRole('link', { name });
const confirmation = () => screen.getByRole('dialog', { name: /¿/ });
// Con dos o más cursos hay otra región de estado, vacía: la de los avisos al arrastrar.
const shownNotice = () => screen.getAllByRole('status').find((status) => status.textContent);
// jsdom no envía con Enter si el botón está fuera del <form>; el navegador sí (lo cubre el E2E).
const send = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(within(panel()).getByRole('button', { name: /^(Crear curso|Guardar)$/ }));

async function openCreate(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('link', { name: /3° B/ });
  await user.click(screen.getByRole('button', { name: 'Crear curso' }));
}

async function openActions(user: ReturnType<typeof userEvent.setup>, action: string) {
  await user.click(await screen.findByRole('button', { name: 'Acciones de 3° B Matemática' }));
  await user.click(screen.getByRole('button', { name: action }));
}

describe('panel de cursos', () => {
  it('muestra la forma de las carpetas mientras carga y después cada curso con sus alumnos', async () => {
    const pending = deferred<Response>();
    setup({ '/courses': () => pending.promise });
    expect(await screen.findByText('Cargando cursos…')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('Todavía no tenés cursos')).toBeNull();
    await act(async () => pending.resolve(list(course(), other)));
    expect(await screen.findByRole('link', { name: /3° B/ })).toHaveTextContent('28 alumnos');
    expect(card(/2° C/)).toHaveTextContent('1 alumno');
    expect(screen.queryByText('Cargando cursos…')).toBeNull();
    // Ningún botón queda dentro del enlace de la carpeta.
    expect(card(/3° B/).querySelector('button')).toBeNull();
  });

  it('un curso sin alumnos lo dice, y un ícono o color desconocido no rompe la carpeta', async () => {
    setup({ '/courses': () => list(course({ studentCount: 0, icon: 'no-existe', color: 'x' })) });
    const link = await screen.findByRole('link', { name: /3° B/ });
    expect(link).toHaveTextContent('Sin alumnos');
    expect(link.querySelector('svg.lucide-graduation-cap')).not.toBeNull();
  });

  it('sin cursos invita a crear el primero y deja llegar a los archivados', async () => {
    const { user } = setup({ '/courses': () => list() });
    expect(await screen.findByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Cursos archivados' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crear curso' }));
    expect(panel()).toHaveAccessibleName('Crear curso');
  });

  it('ante un 500 muestra el error y permite reintentar', async () => {
    const { user, handlers, sent } = setup({
      '/courses': () => failure(500, 'INTERNAL_ERROR', 'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.'),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo falló de nuestro lado. Esperá un momento y probá de nuevo.');
    expect(sent('/courses', 'GET')).toHaveLength(3);
    handlers['/courses'] = () => list(course());
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: /3° B/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('la carpeta abre el curso', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('link', { name: /3° B/ }));
    expect(location()).toBe(`/courses/${ID}`);
    expect(await screen.findByRole('heading', { name: '3° B Matemática' })).toBeInTheDocument();
  });
});

describe('formulario de curso', () => {
  it('propone el año actual, 8 núcleos, 7 para aprobar y los colegios que ya usó', async () => {
    const { user } = setup({
      '/courses?archived=true': () => list(course({ school: 'Colegio Río Claro' })),
    });
    await openCreate(user);
    expect(field('Ciclo lectivo')).toHaveValue(String(new Date().getFullYear()));
    expect(field('Cantidad de núcleos')).toHaveValue(8);
    expect(field('Nota de aprobación')).toHaveValue(7);
    await waitFor(() => {
      const options = [...panel().querySelectorAll('datalist option')].map(
        (option) => (option as HTMLOptionElement).value,
      );
      expect(options).toEqual(['Colegio del Aromo', 'Colegio Río Claro', 'Instituto Los Álamos']);
    });
    expect(field('Colegio')).toHaveAttribute('list', panel().querySelector('datalist')!.id);
  });

  it('la vista previa sigue lo que se escribe y elige', async () => {
    const { user } = setup();
    await openCreate(user);
    const preview = within(panel()).getByRole('group', { name: 'Vista previa de la carpeta' });
    await user.type(field('Año y división'), '5° A');
    await user.type(field('Materia'), 'Química');
    await user.type(field('Colegio'), 'Colegio Nuevo');
    await user.click(within(panel()).getByRole('radio', { name: 'Verde' }));
    await user.click(within(panel()).getByRole('radio', { name: 'Física' }));
    expect(preview).toHaveTextContent('5° A');
    expect(preview).toHaveTextContent('Química');
    expect(preview).toHaveTextContent('Colegio Nuevo');
    expect(preview.querySelector('svg.lucide-atom')).not.toBeNull();
    expect(preview.innerHTML).toContain('#a2e1af');
  });

  it('crea el curso, cierra el panel y actualiza las carpetas', async () => {
    const created = course({ id: OTHER_ID, gradeDivision: '5° A', studentCount: 0 });
    let saved = false;
    const { user, sent } = setup({
      '/courses': (init) => {
        if (init.method !== 'POST') return saved ? list(course(), created) : list(course());
        saved = true;
        return one(created, 201);
      },
    });
    await openCreate(user);
    await user.type(field('Colegio'), '  Colegio del Aromo ');
    await user.type(field('Año y división'), '5° A');
    await send(user);
    expect(await screen.findByRole('link', { name: /5° A/ })).toBeInTheDocument();
    noPanel();
    expect(shownNotice()).toHaveTextContent('Curso creado.');
    expect(body(sent('/courses', 'POST')[0]![1]!)).toEqual({
      school: 'Colegio del Aromo',
      subject: null,
      gradeDivision: '5° A',
      schoolYear: new Date().getFullYear(),
      shift: null,
      color: '#ffbbad',
      icon: 'graduation-cap',
      nucleusCount: 8,
      passingScore: 7,
    });
  });

  it('marca cada campo obligatorio, enfoca el primero y no pide nada', async () => {
    const { user, sent } = setup();
    await openCreate(user);
    await user.clear(field('Ciclo lectivo'));
    await user.click(within(panel()).getByRole('button', { name: 'Crear curso' }));
    expect(field('Colegio')).toHaveAccessibleDescription('Ingresá el colegio.');
    expect(field('Año y división')).toHaveAccessibleDescription(/Ingresá el año y división\./);
    expect(field('Ciclo lectivo')).toHaveAccessibleDescription(
      'El ciclo lectivo tiene que ser un año entre 2000 y 2100.',
    );
    expect(field('Colegio')).toHaveFocus();
    expect(sent('/courses', 'POST')).toHaveLength(0);
    await user.type(field('Colegio'), 'A');
    expect(field('Colegio')).not.toHaveAttribute('aria-invalid');
    expect(field('Colegio')).toHaveFocus();
  });

  it('pone junto a su campo el error que devuelve el server', async () => {
    const { user } = setup({
      '/courses': (init) =>
        init.method === 'POST'
          ? failure(400, 'VALIDATION_ERROR', 'Mal.', [{ path: ['school'], message: 'Muy raro.' }])
          : list(course()),
    });
    await openCreate(user);
    await user.type(field('Colegio'), 'Colegio');
    await user.type(field('Año y división'), '1° A');
    await send(user);
    expect(await within(panel()).findByText('Muy raro.')).toBeInTheDocument();
    expect(field('Colegio')).toHaveAccessibleDescription('Muy raro.');
    expect(field('Colegio')).toHaveFocus();
    expect(within(panel()).queryByRole('alert')).toBeNull();
  });

  it('muestra arriba del botón un error que no es de ningún campo', async () => {
    const { user } = setup({
      '/courses': (init) =>
        init.method === 'POST' ? failure(429, 'RATE_LIMITED', 'Demasiados intentos.') : list(course()),
    });
    await openCreate(user);
    await user.type(field('Colegio'), 'Colegio');
    await user.type(field('Año y división'), '1° A');
    await send(user);
    expect(await within(panel()).findByRole('alert')).toHaveTextContent('Demasiados intentos.');
    expect(field('Colegio')).toHaveValue('Colegio');
  });

  it('no envía dos veces', async () => {
    const pending = deferred<Response>();
    const { user, sent } = setup({
      '/courses': (init) => (init.method === 'POST' ? pending.promise : list(course())),
    });
    await openCreate(user);
    await user.type(field('Colegio'), 'Colegio');
    await user.type(field('Año y división'), '1° A');
    await send(user);
    const submit = within(panel()).getByRole('button', { name: 'Crear curso' });
    expect(submit).toBeDisabled();
    fireEvent.submit(panel().querySelector('form')!);
    expect(sent('/courses', 'POST')).toHaveLength(1);
    await act(async () => pending.resolve(one(course(), 201)));
    await waitFor(noPanel);
  });

  it('edita color e ícono desde las acciones de la carpeta', async () => {
    const { user, sent } = setup({
      [`/courses/${ID}`]: () => one(course({ color: '#a2e1af', icon: 'atom' })),
    });
    await openActions(user, 'Editar');
    expect(panel()).toHaveAccessibleName('Editar curso');
    expect(field('Colegio')).toHaveValue('Colegio del Aromo');
    expect(field('Turno')).toHaveValue('morning');
    await user.click(within(panel()).getByRole('radio', { name: 'Verde' }));
    await user.click(within(panel()).getByRole('radio', { name: 'Física' }));
    await user.click(within(panel()).getByRole('button', { name: 'Guardar' }));
    await waitFor(noPanel);
    expect(body(sent(`/courses/${ID}`, 'PATCH')[0]![1]!)).toMatchObject({
      color: '#a2e1af',
      icon: 'atom',
      gradeDivision: '3° B',
    });
    expect(shownNotice()).toHaveTextContent('Cambios guardados.');
    expect(screen.getByRole('button', { name: 'Acciones de 3° B Matemática' })).toHaveFocus();
  });

  it('al abrir el formulario saca el aviso anterior, que taparía sus botones', async () => {
    const { user } = setup({ [`/courses/${ID}`]: () => one(course()) });
    await openActions(user, 'Editar');
    await send(user);
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await openActions(user, 'Editar');
    expect(screen.queryByText('Cambios guardados.')).toBeNull();
  });

  it('avisa que al cambiar la nota de aprobación se vuelven a evaluar las notas', async () => {
    const { user } = setup();
    await openActions(user, 'Editar');
    const warning = /las notas ya cargadas se vuelven a evaluar/i;
    expect(within(panel()).queryByText(warning)).toBeNull();
    await user.click(
      within(panel()).getByRole('button', { name: 'Restar uno a Nota de aprobación' }),
    );
    expect(within(panel()).getByText(warning)).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Sumar uno a Nota de aprobación' }));
    expect(within(panel()).queryByText(warning)).toBeNull();
  });

  it('muestra junto a los núcleos que hay notas cargadas en los que se quitan', async () => {
    const message = 'No se puede bajar la cantidad de núcleos. Borrá esas notas primero.';
    const { user } = setup({
      [`/courses/${ID}`]: () => failure(409, 'NUCLEI_IN_USE', message),
    });
    await openActions(user, 'Editar');
    await user.click(
      within(panel()).getByRole('button', { name: 'Restar uno a Cantidad de núcleos' }),
    );
    await user.click(within(panel()).getByRole('button', { name: 'Guardar' }));
    expect(await within(panel()).findByText(message)).toBeInTheDocument();
    expect(field('Cantidad de núcleos')).toHaveAccessibleDescription(new RegExp(message));
    expect(field('Cantidad de núcleos')).toHaveFocus();
    expect(field('Cantidad de núcleos')).toHaveValue(7);
  });
});

describe('cambios sin guardar', () => {
  it.each(['Cerrar', 'Cancelar', 'Escape'])('%s pregunta antes de descartar', async (way) => {
    const { user } = setup();
    await openCreate(user);
    await user.type(field('Materia'), 'Física');
    const close = () =>
      way === 'Escape'
        ? user.keyboard('{Escape}')
        : user.click(within(panel()).getByRole('button', { name: way }));
    await close();
    expect(confirmation()).toHaveAccessibleName('¿Descartar los cambios?');
    await user.click(within(confirmation()).getByRole('button', { name: 'Cancelar' }));
    expect(field('Materia')).toHaveValue('Física');
    await close();
    await user.click(within(confirmation()).getByRole('button', { name: 'Descartar' }));
    noPanel();
  });

  it('sin cambios cierra sin preguntar', async () => {
    const { user } = setup();
    await openCreate(user);
    await user.click(within(panel()).getByRole('button', { name: 'Cerrar' }));
    noPanel();
  });

  it('ir a otra pantalla también pregunta', async () => {
    const { user } = setup();
    await openCreate(user);
    await user.type(field('Materia'), 'Física');
    await user.click(card(/3° B/));
    expect(location()).toBe('/');
    await user.click(within(confirmation()).getByRole('button', { name: 'Descartar' }));
    expect(location()).toBe(`/courses/${ID}`);
  });

  it('abrir otro formulario también pregunta', async () => {
    const { user } = setup();
    await openCreate(user);
    await user.type(field('Materia'), 'Física');
    await openActions(user, 'Editar');
    expect(panel()).toHaveAccessibleName('Crear curso');
    await user.click(within(confirmation()).getByRole('button', { name: 'Descartar' }));
    expect(panel()).toHaveAccessibleName('Editar curso');
    expect(field('Materia')).toHaveValue('Matemática');
  });
});

describe('archivo', () => {
  it('archiva solo después de confirmar, explicando que no se pierde nada', async () => {
    let done = false;
    const { user, sent } = setup({
      '/courses': () => (done ? list(other) : list(course(), other)),
      [`/courses/${ID}/archive`]: () => {
        done = true;
        return one(archived);
      },
    });
    await openActions(user, 'Archivar');
    expect(confirmation()).toHaveAccessibleName('¿Archivar 3° B Matemática?');
    expect(confirmation()).toHaveAccessibleDescription(/No se pierde nada/);
    await user.click(within(confirmation()).getByRole('button', { name: 'Cancelar' }));
    expect(sent(`/courses/${ID}/archive`, 'POST')).toHaveLength(0);
    await openActions(user, 'Archivar');
    await user.click(within(confirmation()).getByRole('button', { name: 'Archivar' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /3° B/ })).toBeNull());
    expect(sent(`/courses/${ID}/archive`, 'POST')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('3° B Matemática quedó archivado.');
  });

  it('si no se puede archivar, lo dice y el curso sigue', async () => {
    const { user } = setup({
      [`/courses/${ID}/archive`]: () => failure(500, 'INTERNAL_ERROR', 'Error interno.'),
    });
    await openActions(user, 'Archivar');
    await user.click(within(confirmation()).getByRole('button', { name: 'Archivar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno.');
    expect(card(/3° B/)).toBeInTheDocument();
  });

  it('en /archived se ven y se restauran', async () => {
    let done = false;
    const { user, sent } = setup(
      {
        '/courses?archived=true': () => (done ? list() : list(archived)),
        [`/courses/${ID}/restore`]: () => {
          done = true;
          return one(course());
        },
      },
      '/archived',
    );
    await user.click(await screen.findByRole('button', { name: 'Restaurar 3° B Matemática' }));
    expect(await screen.findByText('No tenés cursos archivados')).toBeInTheDocument();
    expect(sent(`/courses/${ID}/restore`, 'POST')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('3° B Matemática volvió a tus cursos.');
  });
});

describe('pantalla del curso', () => {
  const path = `/courses/${ID}`;

  it('muestra los datos, con qué nota se aprueba, y editar y archivar', async () => {
    const { user } = setup({}, path);
    expect(await screen.findByRole('heading', { name: '3° B Matemática' })).toBeInTheDocument();
    expect(
      screen.getByText('Colegio del Aromo, turno mañana, ciclo 2027. Se aprueba con 7.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Alumnos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tus cursos' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Archivar' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    expect(panel()).toHaveAccessibleName('Editar curso');
  });

  it('un curso que no existe se explica sin alarmar', async () => {
    const { sent } = setup(
      { [path]: () => failure(404, 'NOT_FOUND', 'No se encontró.') },
      path,
    );
    expect(
      await screen.findByRole('heading', { name: 'No encontramos ese curso' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a tus cursos' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent(path, 'GET')).toHaveLength(1);
  });

  it('un curso archivado es de solo lectura y se puede restaurar', async () => {
    let done = false;
    const { user } = setup(
      {
        [path]: () => one(done ? course() : archived),
        [`${path}/restore`]: () => {
          done = true;
          return one(course());
        },
      },
      path,
    );
    expect(await screen.findByText(/Este curso está archivado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archivar' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Restaurar' }));
    expect(await screen.findByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByText(/Este curso está archivado/)).toBeNull();
  });
});

describe('direcciones y títulos', () => {
  it('una dirección que no existe lo dice y deja volver', async () => {
    const { user } = setup({}, '/no-existe');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No encontramos esa página' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No encontramos esa página - Gestora de Alumnos');
    await user.click(screen.getByRole('link', { name: 'Volver a tus cursos' }));
    expect(location()).toBe('/');
    expect(await screen.findByRole('heading', { name: 'Tus cursos' })).toBeInTheDocument();
  });

  it('cada pantalla tiene su título', async () => {
    const { user } = setup();
    await screen.findByRole('link', { name: /3° B/ });
    expect(document.title).toBe('Tus cursos - Gestora de Alumnos');
    await user.click(screen.getByRole('link', { name: 'Cursos archivados' }));
    await waitFor(() => expect(document.title).toBe('Cursos archivados - Gestora de Alumnos'));
    await user.click(screen.getByRole('link', { name: 'Tus cursos' }));
    await user.click(await screen.findByRole('link', { name: /3° B/ }));
    await waitFor(() => expect(document.title).toBe('3° B Matemática - Gestora de Alumnos'));
  });
});

describe('eliminar un curso para siempre', () => {
  const ask = () =>
    screen.queryByRole('dialog', { name: '¿Eliminar para siempre 3° B Matemática?' });
  const confirm = () => within(ask()!).getByRole('button', { name: 'Eliminar para siempre' });
  const typeCourse = (value: string) =>
    fireEvent.change(within(ask()!).getByRole('textbox'), { target: { value } });
  const student = (n: number, archivedAt: string | null = null) => ({
    id: `5b1e7a10-2222-4aaa-8bbb-00000000000${n}`,
    courseId: ID,
    firstName: 'Inventado',
    lastName: `Prueba ${n}`,
    archivedAt,
    nuclei: [],
  });
  const roster = (...students: object[]) => () => json(200, { data: { students } });

  /** Dos activos y uno archivado, en un curso archivado. */
  function archivedCourse(path = '/archived', routes: Parameters<typeof fakeApi>[0] = {}) {
    let deleted = false;
    const app = setup(
      {
        '/courses?archived=true': () => (deleted ? list() : list(archived)),
        [`/courses/${ID}`]: (init) => {
          if (init.method !== 'DELETE') return one(archived);
          deleted = true;
          return json(204);
        },
        [`/courses/${ID}/students`]: roster(student(1), student(2)),
        [`/courses/${ID}/students?archived=true`]: roster(student(3, '2027-03-01T10:00:00.000Z')),
        ...routes,
      },
      path,
    );
    return app;
  }
  const fromCard = () =>
    screen.findByRole('button', { name: 'Eliminar para siempre 3° B Matemática' });
  const description =
    'Se borran el curso de Colegio del Aromo y sus 3 alumnos, contando los archivados, con todas sus notas y observaciones. No se puede deshacer.';

  it('no aparece en el panel de cursos ni en un curso activo', async () => {
    const { user } = setup({
      [`/courses/${ID}/students`]: roster(),
      [`/courses/${ID}/students?archived=true`]: roster(),
    });
    await user.click(await screen.findByRole('button', { name: 'Acciones de 3° B Matemática' }));
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull();
    await user.click(screen.getByRole('link', { name: /3° B/ }));
    await screen.findByRole('heading', { name: '3° B Matemática' });
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull();
  });

  it('desde Cursos archivados: cuenta a todos sus alumnos, pide año y división y elimina', async () => {
    const { user, sent } = archivedCourse();
    await user.click(await fromCard());
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(description));
    expect(within(ask()!).getByRole('textbox')).toHaveAccessibleName(
      'Para confirmar, escribí el año y división: 3° B',
    );
    expect(within(ask()!).getByRole('textbox')).toHaveFocus();
    typeCourse('3° C');
    expect(confirm()).toBeDisabled();
    await user.type(within(ask()!).getByRole('textbox'), '{Enter}');
    expect(sent(`/courses/${ID}`, 'DELETE')).toHaveLength(0);

    typeCourse(' 3° b ');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó 3° B Matemática.')).toBeInTheDocument();
    expect(sent(`/courses/${ID}`, 'DELETE')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /3° B/ })).toBeNull();
    expect(screen.getByText('No tenés cursos archivados')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('desde el curso archivado: vuelve a Cursos archivados y lo avisa', async () => {
    const { user } = archivedCourse(`/courses/${ID}`);
    await user.click(await screen.findByRole('button', { name: 'Eliminar para siempre' }));
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(description));
    typeCourse('3° B');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó 3° B Matemática.')).toBeInTheDocument();
    expect(location()).toBe('/archived');
    expect(await screen.findByText('No tenés cursos archivados')).toBeInTheDocument();
    expect(screen.queryByText('No encontramos ese curso')).toBeNull();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it.each([
    [[], 'Se borran el curso de Colegio del Aromo, que no tiene alumnos.'],
    [[student(1)], 'Se borran el curso de Colegio del Aromo y su único alumno, contando los archivados, con todas sus notas y observaciones.'],
  ])('dice cuántos alumnos se pierden (%#)', async (students, text) => {
    const { user } = archivedCourse('/archived', {
      [`/courses/${ID}/students`]: roster(...students),
      [`/courses/${ID}/students?archived=true`]: roster(),
    });
    await user.click(await fromCard());
    await waitFor(() =>
      expect(ask()).toHaveAccessibleDescription(`${text} No se puede deshacer.`),
    );
  });

  it('lo contado la vez anterior no habilita: espera a volver a contar', async () => {
    const { user, handlers } = archivedCourse();
    await user.click(await fromCard());
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(description));
    await user.click(within(ask()!).getByRole('button', { name: 'Cancelar' }));

    // Desde otro equipo entró un alumno más, y la relectura tarda.
    const slow = deferred<Response>();
    handlers[`/courses/${ID}/students`] = () => slow.promise;
    await user.click(await fromCard());
    await act(async () => {});
    typeCourse('3° B');
    expect(confirm()).toBeDisabled();
    expect(ask()).toHaveAccessibleDescription(/Contando los alumnos…/);

    await act(async () => slow.resolve(roster(student(1), student(2), student(4))()));
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(/sus 4 alumnos/));
    expect(confirm()).toBeEnabled();
  });

  it('sin poder contar los alumnos no se puede, y deja reintentar', async () => {
    const { user, handlers } = archivedCourse();
    const good = handlers[`/courses/${ID}/students`]!;
    handlers[`/courses/${ID}/students`] = () => failure(503, 'UNAVAILABLE', 'El servidor no responde.');
    await user.click(await fromCard());
    expect(await within(ask()!).findByRole('alert')).toHaveTextContent('El servidor no responde.');
    typeCourse('3° B');
    expect(confirm()).toBeDisabled();
    handlers[`/courses/${ID}/students`] = good;
    await user.click(within(ask()!).getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(confirm()).toBeEnabled());
  });

  it('si no se puede eliminar, lo dice y el curso sigue', async () => {
    const { user, handlers } = archivedCourse();
    handlers[`/courses/${ID}`] = () => failure(503, 'UNAVAILABLE', 'El servidor no responde.');
    await user.click(await fromCard());
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(description));
    typeCourse('3° B');
    await user.click(confirm());
    expect(await within(ask()!).findByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(card(/3° B/)).toBeInTheDocument();
    expect(screen.queryByText('Se eliminó 3° B Matemática.')).toBeNull();
  });

  it.each([
    ['Cursos archivados', '/archived', 'Eliminar para siempre 3° B Matemática'],
    ['el curso', `/courses/${ID}`, 'Eliminar para siempre'],
  ])(
    'desde %s, si se pierde la respuesta, reintentar lo da por eliminado',
    async (_case, path, name) => {
      let deleted = false;
      const gone = () => failure(404, 'NOT_FOUND', 'No encontramos ese curso.');
      const students = () => (deleted ? gone() : roster(student(1))());
      const { user, sent } = archivedCourse(path, {
        '/courses?archived=true': () => (deleted ? list() : list(archived)),
        [`/courses/${ID}`]: (init) => {
          if (init.method !== 'DELETE') return deleted ? gone() : one(archived);
          if (deleted) return gone();
          deleted = true;
          throw new TypeError('Failed to fetch');
        },
        [`/courses/${ID}/students`]: students,
        [`/courses/${ID}/students?archived=true`]: students,
      });
      await user.click(await screen.findByRole('button', { name }));
      await waitFor(() => expect(ask()).toHaveAccessibleDescription(/sus 2 alumnos/));
      typeCourse('3° B');
      await user.click(confirm());
      expect(await within(ask()!).findByRole('alert')).toHaveTextContent('No se pudo conectar.');
      // Con lo releído (ya no existe) se puede igual reintentar.
      await waitFor(() =>
        expect(sent(`/courses/${ID}/students`, 'GET').length).toBeGreaterThan(1),
      );
      await act(async () => {});
      await user.click(confirm());
      expect(await screen.findByText('Se eliminó 3° B Matemática.')).toBeInTheDocument();
      expect(sent(`/courses/${ID}`, 'DELETE')).toHaveLength(2);
      expect(ask()).toBeNull();
      expect(location()).toBe('/archived');
      expect(await screen.findByText('No tenés cursos archivados')).toBeInTheDocument();
    },
  );

  const back = () => screen.getByRole('button', { name: 'atrás del navegador' });

  /** Entra por el panel: así hay a dónde volver. */
  async function deletingFrom(screenName: 'Cursos archivados' | 'el curso') {
    const slow = deferred<Response>();
    const app = archivedCourse('/', {
      [`/courses/${ID}`]: (init) => (init.method === 'DELETE' ? slow.promise : one(archived)),
    });
    await app.user.click(await screen.findByRole('link', { name: 'Cursos archivados' }));
    if (screenName === 'el curso') {
      await app.user.click(await screen.findByRole('link', { name: /3° B/ }));
      await app.user.click(await screen.findByRole('button', { name: 'Eliminar para siempre' }));
    } else await app.user.click(await fromCard());
    await waitFor(() => expect(ask()).toHaveAccessibleDescription(description));
    typeCourse('3° B');
    return { ...app, slow, path: location() };
  }

  it.each(['Cursos archivados', 'el curso'] as const)(
    'desde %s, con el pedido en camino "atrás" espera: si falla, se entera',
    async (screenName) => {
      const { user, slow, path } = await deletingFrom(screenName);
      await user.click(confirm());
      fireEvent.click(back());
      await act(async () => {});
      expect(location()).toBe(path);
      await act(async () => slow.resolve(failure(503, 'UNAVAILABLE', 'El servidor no responde.')));
      expect(await within(ask()!).findByRole('alert')).toHaveTextContent('El servidor no responde.');
      expect(screen.queryByRole('dialog', { name: '¿Descartar los cambios?' })).toBeNull();
      // Contestado, "atrás" vuelve a salir de la pregunta.
      fireEvent.click(back());
      await waitFor(() => expect(location()).not.toBe(path));
      expect(ask()).toBeNull();
    },
  );

  it('con el pedido en camino desde el curso, al eliminar termina en Cursos archivados', async () => {
    const { user, slow } = await deletingFrom('el curso');
    await user.click(confirm());
    fireEvent.click(back());
    await act(async () => slow.resolve(json(204)));
    expect(await screen.findByText('Se eliminó 3° B Matemática.')).toBeInTheDocument();
    expect(location()).toBe('/archived');
    expect(ask()).toBeNull();
  });

  it('archivar avisa que después se puede eliminar para siempre', async () => {
    const { user } = setup();
    await openActions(user, 'Archivar');
    expect(confirmation()).toHaveAccessibleDescription(
      /Desde ahí también se puede eliminar para siempre\./,
    );
  });
});
