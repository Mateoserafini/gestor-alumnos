import type { Course } from '@gestora/shared/courses';
import { ATTEMPTS } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { createQueryClient } from '../../../core/api/query';
import { deferred, failure, fakeApi, json, session, TEACHER } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider } from '../AuthProvider';

// Todo inventado.
const COURSE_ID = '9c2f0a3e-1b7d-4c55-8e0a-2d9f6b1a4c01';
const ANA_ID = '5b1e7a10-2222-4aaa-8bbb-000000000001';
const COURSE_PATH = `/courses/${COURSE_ID}`;
const BEA = {
  id: '9b2d6c10-1f55-4c8e-8a2e-0d7c4b5a6e22',
  email: 'bea@example.com',
  name: 'Bea Inventada',
};

const course = (school: string, gradeDivision: string, last = '1'): Course => ({
  id: COURSE_ID.slice(0, -1) + last,
  school,
  subject: null,
  gradeDivision,
  schoolYear: 2027,
  shift: null,
  color: '#98dbf3',
  icon: 'calculator',
  nucleusCount: 3,
  passingScore: 7,
  archivedAt: null,
  studentCount: 1,
});
const COURSES = [course('Aromo', '1° A'), course('Río', '2° B', '2')];

const STUDENT: Student = {
  id: ANA_ID,
  courseId: COURSE_ID,
  firstName: 'Ana',
  lastName: 'Acosta',
  archivedAt: null,
  nuclei: [1, 2, 3].map((nucleus) => ({
    nucleus,
    attempts: Object.fromEntries(
      ATTEMPTS.map((attempt) => [attempt, null]),
    ) as Student['nuclei'][number]['attempts'],
    final: { status: 'none' },
  })),
};
const gradePath = (attempt: string) => `/students/${ANA_ID}/grades/1/${attempt}`;

function Location() {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{pathname + search}</span>;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('style');
});
afterEach(() => vi.unstubAllGlobals());

/** La app de Ana; `switchAccount` es lo que pasa si la cookie ya es de otra al renovar. */
function setup(path: string, routes: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({
    '/auth/refresh': () => session(),
    '/courses': () => json(200, { data: { courses: COURSES } }),
    [COURSE_PATH]: () => json(200, { data: { course: COURSES[0] } }),
    [`${COURSE_PATH}/students`]: () => json(200, { data: { students: [STUDENT] } }),
    [`${COURSE_PATH}/students?archived=true`]: () => json(200, { data: { students: [] } }),
    ...routes,
  });
  const api = createApiClient(fake.fetch);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TestRouter initialEntries={[path]}>
        <AuthProvider client={api}>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );
  const renewAsBea = () => {
    fake.handlers['/auth/refresh'] = () => session(BEA, 'access-bea');
  };
  const switchAccount = async () => {
    renewAsBea();
    await act(async () => void (await api.refresh()));
    await screen.findByRole('button', { name: BEA.name });
  };
  /** Cada escritura, con el token con el que salió. */
  const writes = () =>
    fake.fetch.mock.calls
      .filter(([url, init]) => !String(url).includes('/auth/') && !!init?.method && init.method !== 'GET')
      .map(([, init]) => new Headers(init!.headers).get('Authorization'));
  return { ...fake, api, renewAsBea, switchAccount, writes, user: userEvent.setup() };
}

const unauthorized = () => failure(401, 'UNAUTHORIZED', 'Iniciá sesión.');
const theme = () => document.documentElement.dataset.theme;
const seed = () => document.documentElement.style.getPropertyValue('--accent-seed');
const radio = (name: string) => screen.getByRole('radio', { name });
const saved = (user: object) => json(200, { data: { user: { ...TEACHER, ...user } } });

describe('de una cuenta a otra: tema, color y nombre', () => {
  it.each([
    ['contesta bien', () => saved({ accentColor: '#3366CC' })],
    ['contesta 401', unauthorized],
  ])('lo que esperaba no se manda con la otra cuenta si el primero %s', async (_case, reply) => {
    const first = deferred<Response>();
    const { user, switchAccount, writes } = setup('/settings', { '/me': () => first.promise });
    await screen.findByRole('heading', { name: 'Preferencias' });
    await user.click(radio('Azul'));
    await user.click(radio('Oscuro'));
    await switchAccount();
    await act(async () => first.resolve(reply()));
    expect(writes()).toEqual(['Bearer access-1']);
    expect([theme(), seed()]).toEqual(['light', '']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un nombre que contesta 401 no se manda con la otra cuenta', async () => {
    const first = deferred<Response>();
    const { user, switchAccount, writes } = setup('/settings', { '/me': () => first.promise });
    await screen.findByRole('heading', { name: 'Preferencias' });
    await user.type(screen.getByLabelText('Nombre'), ' Dos');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await switchAccount();
    await act(async () => first.resolve(unauthorized()));
    expect(writes()).toEqual(['Bearer access-1']);
    expect(screen.getByLabelText('Nombre')).toHaveValue(BEA.name);
  });

  it('si el propio guardado descubre la otra cuenta, no se reintenta', async () => {
    const first = deferred<Response>();
    const { user, renewAsBea, writes } = setup('/settings', { '/me': () => first.promise });
    await screen.findByRole('heading', { name: 'Preferencias' });
    await user.click(radio('Oscuro'));
    renewAsBea();
    await act(async () => first.resolve(unauthorized()));
    await screen.findByRole('button', { name: BEA.name });
    expect(writes()).toEqual(['Bearer access-1']);
    expect(theme()).toBe('light');
  });
});

describe('de una cuenta a otra: notas', () => {
  const studentPath = `${COURSE_PATH}/students/${ANA_ID}`;
  const cell = (label: string) => screen.findByRole('combobox', { name: label });
  const EXAM = 'Núcleo 1, evaluación';
  const MAKEUP = 'Núcleo 1, recuperatorio 1';
  const graded = () =>
    json(200, { data: { nucleus: STUDENT.nuclei[0] } });

  it.each([
    ['contesta bien', graded],
    ['contesta 401', unauthorized],
  ])('la que esperaba turno no sale si la primera %s', async (_case, reply) => {
    const first = deferred<Response>();
    const { user, switchAccount, writes } = setup(studentPath, {
      [gradePath('exam')]: () => first.promise,
      [gradePath('makeup1')]: graded,
    });
    await user.click(await cell(EXAM));
    await user.keyboard('8');
    await user.click(await cell(MAKEUP));
    await user.keyboard('9');
    await switchAccount();
    await act(async () => first.resolve(reply()));
    expect(writes()).toEqual(['Bearer access-1']);
  });

  it('un 1 que esperaba su 0 no se manda con la otra cuenta', async () => {
    const { user, switchAccount, writes } = setup(studentPath, { [gradePath('exam')]: graded });
    await user.click(await cell(EXAM));
    await user.keyboard('1');
    await switchAccount();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 1100))));
    expect(writes()).toEqual([]);
  });
});

describe('de una cuenta a otra: lo que recordaba el panel', () => {
  it('olvida los filtros', async () => {
    const { user, switchAccount } = setup('/');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Colegio' }), 'Aromo');
    await user.click(screen.getByRole('link', { name: /1° A/ }));
    const back = () => screen.findByRole('link', { name: 'Tus cursos' });
    expect(await back()).toHaveAttribute('href', '/?colegio=Aromo');
    await switchAccount();
    expect(await back()).toHaveAttribute('href', '/');
  });

  it('olvida el aviso del orden que no se guardó', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const item = this.closest('li');
      const x = item ? [...item.parentElement!.children].indexOf(item) * 100 : 0;
      return { x, y: 0, left: x, top: 0, width: 90, height: 90, right: x + 90, bottom: 90 } as DOMRect;
    });
    const order = deferred<Response>();
    const { user, switchAccount } = setup('/', { '/courses/order': () => order.promise });
    (await screen.findByRole('button', { name: 'Mover 1° A' })).focus();
    await user.keyboard('[Space]');
    await user.keyboard('[ArrowRight]');
    await user.keyboard('[Space]');
    await user.click(screen.getByRole('link', { name: /1° A/ }));
    await screen.findByRole('link', { name: 'Tus cursos' });
    await act(async () => order.resolve(failure(500, 'INTERNAL_ERROR', 'Algo falló.')));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó el orden');
    await switchAccount();
    expect(screen.queryByText(/No se guardó el orden/)).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
