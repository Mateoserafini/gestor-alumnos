import type { Course } from '@gestora/shared/courses';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createQueryClient } from '../../../core/api/query';
import { deferred, failure, fakeApi, json, session } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider } from '../../auth/AuthProvider';

const id = (n: number) => `9c2f0a3e-1b7d-4c55-8e0a-2d9f6b1a4c0${n}`;
const course = (n: number, gradeDivision: string, school = 'Aromo', schoolYear = 2027): Course => ({
  id: id(n),
  school,
  subject: null,
  gradeDivision,
  schoolYear,
  shift: null,
  color: '#98dbf3',
  icon: 'calculator',
  nucleusCount: 8,
  passingScore: 7,
  archivedAt: null,
  studentCount: 0,
});
const A = course(1, '1° A');
const B = course(2, '2° B', 'Río');
const C = course(3, '3° C');
const D = course(4, '4° D', 'Aromo', 2026);

const list = (...courses: Course[]) => json(200, { data: { courses } });
const ids = (init: RequestInit) => (JSON.parse(String(init.body)) as { courseIds: string[] }).courseIds;

/** jsdom no dibuja: cada carpeta queda en su lugar de la fila, que es lo que mira el teclado. */
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const item = this.closest('li');
    const x = item ? [...item.parentElement!.children].indexOf(item) * 100 : 0;
    return { x, y: 0, left: x, top: 0, width: 90, height: 90, right: x + 90, bottom: 90 } as DOMRect;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Location() {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{decodeURIComponent(pathname + search)}</span>;
}

/** Un server falso que guarda el orden. */
function setup(courses: Course[] = [A, B, C], path = '/', routes: Parameters<typeof fakeApi>[0] = {}) {
  const state = { courses };
  const save = (init: RequestInit) => {
    state.courses = ids(init).map((courseId) => state.courses.find((c) => c.id === courseId)!);
    return list(...state.courses);
  };
  const fake = fakeApi({
    '/auth/refresh': () => session(),
    '/courses': () => list(...state.courses),
    '/courses?archived=true': () => list(),
    '/courses/order': save,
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
  const saved = () => fake.calls('/courses/order').map(([, init]) => ids(init!));
  return { ...fake, state, save, saved, user: userEvent.setup() };
}

const location = () => screen.getByTestId('location').textContent;
const shown = () =>
  screen.queryAllByRole('link', { name: /°/ }).map((link) => link.textContent!.slice(0, 4).trim());
const handle = (name: string) => screen.getByRole('button', { name: `Mover ${name}` });
const handles = () => screen.queryAllByRole('button', { name: /^Mover / });
const select = (label: string) => screen.queryByRole('combobox', { name: label });
const options = (label: string) =>
  within(select(label)!)
    .getAllByRole('option')
    .map((option) => option.textContent);
const loaded = () => screen.findByRole('link', { name: /1° A/ });
const said = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());

async function move(user: ReturnType<typeof userEvent.setup>, name: string, ...keys: string[]) {
  handle(name).focus();
  await user.keyboard('[Space]');
  for (const key of keys) await user.keyboard(`[${key}]`);
  await user.keyboard('[Space]');
}

describe('ordenar carpetas', () => {
  it('con un solo curso no hay agarradera ni filtros', async () => {
    setup([A]);
    await loaded();
    expect(handles()).toHaveLength(0);
    expect(select('Colegio')).toBeNull();
    expect(select('Ciclo lectivo')).toBeNull();
  });

  it('cada carpeta tiene su agarradera, fuera del enlace y con instrucciones en español', async () => {
    const { user } = setup();
    await loaded();
    expect(handles()).toHaveLength(3);
    expect(handle('1° A')).toHaveAccessibleDescription(/Espacio.*flechas.*Escape/);
    expect(handle('1° A')).toHaveAttribute('aria-roledescription', 'curso que se puede mover');
    expect(screen.getByRole('link', { name: /1° A/ }).querySelector('button')).toBeNull();
    await user.click(handle('1° A'));
    expect(location()).toBe('/');
  });

  it('mueve con el teclado, lo anuncia, deja el foco y guarda la lista completa', async () => {
    const pending = deferred<Response>();
    const { user, saved } = setup([A, B, C], '/', { '/courses/order': () => pending.promise });
    await loaded();
    handle('1° A').focus();
    await user.keyboard('[Space]');
    await said('Levantaste 1° A, posición 1 de 3.');
    await user.keyboard('[ArrowRight]');
    await said('1° A pasa a la posición 2 de 3.');
    await user.keyboard('[Space]');
    await said('1° A quedó en la posición 2 de 3.');
    // Se ve antes de que el server conteste.
    expect(shown()).toEqual(['2° B', '1° A', '3° C']);
    expect(saved()).toEqual([[B.id, A.id, C.id]]);
    await waitFor(() => expect(handle('1° A')).toHaveFocus());
    expect(location()).toBe('/');
    await act(async () => pending.resolve(list(B, A, C)));
  });

  it('Escape cancela sin guardar y sin cerrar el formulario abierto', async () => {
    const { user, saved } = setup();
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Crear curso' }));
    handle('1° A').focus();
    await user.keyboard('[Space]');
    await user.keyboard('[ArrowRight]');
    await user.keyboard('[Escape]');
    await said('Cancelaste. 1° A volvió a la posición 1 de 3.');
    expect(shown()).toEqual(['1° A', '2° B', '3° C']);
    expect(saved()).toEqual([]);
    expect(screen.getByRole('dialog', { name: 'Crear curso' })).toBeInTheDocument();
  });

  it('si no se puede guardar, vuelve como estaba y lo dice', async () => {
    const { user } = setup([A, B, C], '/', {
      '/courses/order': () => failure(500, 'INTERNAL_ERROR', 'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.'),
    });
    await loaded();
    await move(user, '1° A', 'ArrowRight');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se guardó el orden, así que volvió como estaba. Algo falló de nuestro lado. Esperá un momento y probá de nuevo.',
    );
    expect(shown()).toEqual(['1° A', '2° B', '3° C']);
  });

  it('si falla uno viejo después de salir y volver a ordenar, no dice que se perdió', async () => {
    const first = deferred<Response>();
    let calls = 0;
    const api = setup([A, B, C], '/', {
      '/courses/order': (init) => (++calls === 1 ? first.promise : api.save(init)),
    });
    await loaded();
    await move(api.user, '1° A', 'ArrowRight');
    await api.user.click(screen.getByRole('link', { name: 'Cursos archivados' }));
    await api.user.click(await screen.findByRole('link', { name: 'Tus cursos' }));
    await loaded();
    await move(api.user, '1° A', 'ArrowRight', 'ArrowRight');
    await act(async () => first.resolve(failure(500, 'INTERNAL_ERROR', 'Algo falló.')));
    await waitFor(() => expect(api.state.courses).toEqual([B, C, A]));
    await waitFor(() => expect(shown()).toEqual(['2° B', '3° C', '1° A']));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('varios movimientos seguidos se mandan de a uno y queda el último', async () => {
    const first = deferred<Response>();
    let calls = 0;
    const api = setup([A, B, C], '/', {
      '/courses/order': (init) => (++calls === 1 ? first.promise : api.save(init)),
    });
    await loaded();
    await move(api.user, '1° A', 'ArrowRight');
    await move(api.user, '1° A', 'ArrowRight');
    expect(shown()).toEqual(['2° B', '3° C', '1° A']);
    expect(api.saved()).toEqual([[B.id, A.id, C.id]]);
    api.state.courses = [B, A, C];
    await act(async () => first.resolve(list(B, A, C)));
    await waitFor(() => expect(api.saved()).toHaveLength(2));
    expect(api.saved()[1]).toEqual([B.id, C.id, A.id]);
    await waitFor(() => expect(api.state.courses).toEqual([B, C, A]));
    expect(shown()).toEqual(['2° B', '3° C', '1° A']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('si la lista cambió en otro lado, la vuelve a cargar y lo dice', async () => {
    const api = setup([A, B, C], '/', {
      '/courses/order': () => {
        api.state.courses = [A, B, C, D];
        return failure(400, 'INVALID_COURSE_ORDER', 'El orden no coincide.');
      },
    });
    await loaded();
    await move(api.user, '1° A', 'ArrowRight');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tus cursos cambiaron, así que no se guardó el orden. Ya están actualizados: probá de nuevo.',
    );
    expect(shown()).toEqual(['1° A', '2° B', '3° C', '4° D']);
  });

  it('con un filtro mueve entre los que se ven y los ocultos quedan en su lugar', async () => {
    const { user, saved } = setup([A, B, C, D], '/?colegio=Aromo');
    await loaded();
    expect(shown()).toEqual(['1° A', '3° C', '4° D']);
    expect(screen.getByText(/Mostrando 3 de 4 cursos/)).toHaveTextContent(
      'Si los ordenás, los ocultos no cambian de lugar.',
    );
    await move(user, '1° A', 'ArrowRight');
    await said('1° A quedó en la posición 2 de 3.');
    expect(shown()).toEqual(['3° C', '1° A', '4° D']);
    expect(saved()).toEqual([[C.id, B.id, A.id, D.id]]);
  });

  it('si el filtro deja uno solo, no hay agarradera', async () => {
    setup([A, B, C], '/?colegio=Río');
    await screen.findByRole('link', { name: /2° B/ });
    expect(handles()).toHaveLength(0);
  });
});

describe('filtros', () => {
  it('solo aparecen cuando hay entre qué elegir', async () => {
    setup([A, C]);
    await loaded();
    expect(select('Colegio')).toBeNull();
    expect(select('Ciclo lectivo')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
  });

  it('combina colegio y ciclo, los deja en la dirección y se pueden quitar', async () => {
    const { user } = setup([A, B, C, D]);
    await loaded();
    expect(options('Colegio')).toEqual(['Todos los colegios', 'Aromo', 'Río']);
    expect(options('Ciclo lectivo')).toEqual(['Todos', '2027', '2026']);
    await user.selectOptions(select('Colegio')!, 'Aromo');
    await user.selectOptions(select('Ciclo lectivo')!, '2027');
    expect(shown()).toEqual(['1° A', '3° C']);
    expect(location()).toBe('/?colegio=Aromo&ciclo=2027');
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(shown()).toEqual(['1° A', '2° B', '3° C', '4° D']);
    expect(location()).toBe('/');
  });

  it('toma los filtros de la dirección e ignora un valor que no es de sus cursos', async () => {
    setup([A, B, C, D], '/?colegio=Otro&ciclo=2026');
    await screen.findByRole('link', { name: /4° D/ });
    expect(shown()).toEqual(['4° D']);
    expect(select('Colegio')).toHaveValue('');
    expect(select('Ciclo lectivo')).toHaveValue('2026');
  });

  it('sin resultados lo explica y ofrece quitar los filtros', async () => {
    const { user } = setup([A, B, C, D], '/?colegio=Río&ciclo=2026');
    expect(
      await screen.findByRole('heading', { name: 'No hay cursos con esos filtros' }),
    ).toBeInTheDocument();
    expect(handles()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(shown()).toEqual(['1° A', '2° B', '3° C', '4° D']);
  });

  it('al crear un curso que el filtro ocultaría, quita los filtros y lo dice', async () => {
    const created = course(5, '5° E', 'Río');
    const api = setup([A, B, C], '/?colegio=Aromo', {
      '/courses': (init) => {
        if (init.method !== 'POST') return list(...api.state.courses);
        api.state.courses = [...api.state.courses, created];
        return json(201, { data: { course: created } });
      },
    });
    await loaded();
    await api.user.click(screen.getByRole('button', { name: 'Crear curso' }));
    const panel = screen.getByRole('dialog', { name: 'Crear curso' });
    await api.user.type(within(panel).getByLabelText('Colegio'), 'Río');
    await api.user.type(within(panel).getByLabelText('Año y división'), '5° E');
    await api.user.click(within(panel).getByRole('button', { name: 'Crear curso' }));
    expect(await screen.findByRole('link', { name: /5° E/ })).toBeInTheDocument();
    expect(screen.getByText('Curso creado. Quitamos los filtros para que lo veas.')).toBeVisible();
    expect(location()).toBe('/');
  });

  it('al crear un curso que el filtro muestra, los filtros quedan', async () => {
    const created = course(5, '5° E');
    const api = setup([A, B, C], '/?colegio=Aromo', {
      '/courses': (init) => {
        if (init.method !== 'POST') return list(...api.state.courses);
        api.state.courses = [...api.state.courses, created];
        return json(201, { data: { course: created } });
      },
    });
    await loaded();
    await api.user.click(screen.getByRole('button', { name: 'Crear curso' }));
    const panel = screen.getByRole('dialog', { name: 'Crear curso' });
    await api.user.type(within(panel).getByLabelText('Colegio'), 'Aromo');
    await api.user.type(within(panel).getByLabelText('Año y división'), '5° E');
    await api.user.click(within(panel).getByRole('button', { name: 'Crear curso' }));
    expect(await screen.findByRole('link', { name: /5° E/ })).toBeInTheDocument();
    expect(screen.getByText('Curso creado.')).toBeVisible();
    expect(location()).toBe('/?colegio=Aromo');
  });
});

describe('volver al panel', () => {
  it("'Tus cursos' vuelve con los filtros puestos", async () => {
    const { user } = setup([A, B, C], '/?colegio=Aromo');
    await user.click(await screen.findByRole('link', { name: 'Cursos archivados' }));
    await user.click(await screen.findByRole('link', { name: 'Tus cursos' }));
    await waitFor(() => expect(location()).toBe('/?colegio=Aromo'));
    await loaded();
    expect(shown()).toEqual(['1° A', '3° C']);
  });

  it('un orden que falla después de salir del panel se avisa, y el aviso se cierra', async () => {
    const pending = deferred<Response>();
    const { user } = setup([A, B, C], '/', { '/courses/order': () => pending.promise });
    await loaded();
    await move(user, '1° A', 'ArrowRight');
    await user.click(screen.getByRole('link', { name: 'Cursos archivados' }));
    await screen.findByRole('heading', { name: 'Cursos archivados' });
    await act(async () => pending.resolve(failure(500, 'INTERNAL_ERROR', 'Algo falló.')));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se guardó el orden, así que volvió como estaba. Algo falló.',
    );
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('foco y conexión', () => {
  const main = () => screen.getByRole('main');

  it('al cambiar de pantalla el foco pasa al contenido, pero no en la primera carga', async () => {
    const { user } = setup();
    await loaded();
    expect(document.body).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Cursos archivados' }));
    await screen.findByRole('heading', { name: 'Cursos archivados' });
    await waitFor(() => expect(main()).toHaveFocus());
  });

  it('al restaurar, la carpeta se va y el foco no se pierde', async () => {
    let archived = [{ ...D, archivedAt: '2027-03-01T00:00:00.000Z' }];
    const { user } = setup([A, B, C], '/archived', {
      '/courses?archived=true': () => list(...archived),
      [`/courses/${D.id}/restore`]: () => {
        archived = [];
        return json(200, { data: { course: D } });
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Restaurar 4° D' }));
    await screen.findByRole('heading', { name: 'No tenés cursos archivados' });
    await waitFor(() => expect(main()).toHaveFocus());
  });

  it('si los cursos no cargaron, al volver la conexión se vuelven a pedir', async () => {
    let online = false;
    setup([A], '/', {
      '/courses': () => (online ? list(A) : Promise.reject(new TypeError('sin red'))),
    });
    await screen.findByRole('alert');
    act(() => void window.dispatchEvent(new Event('offline')));
    online = true;
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await loaded()).toBeInTheDocument();
  });
});
