// "Probar sin registrarte": el botón, el aviso dentro de la app y cómo termina. Todo inventado.
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, type InitialEntry } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { createQueryClient } from '../../../core/api/query';
import { failure, fakeApi, json, noSession, session, TEACHER } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider } from '../AuthProvider';

// Martes 2 de marzo de 2027 a las 14:30, en la hora de este equipo.
const EXPIRES = new Date(2027, 2, 2, 14, 30).toISOString();
const DEMO = {
  name: 'Profe Demo',
  email: 'demo-1@demo.invalid',
  demoExpiresAt: EXPIRES,
};

const demoSession = () => session(DEMO);
const ENDED = 'La demo terminó. Podés probar otra o crear tu cuenta.';
const NOTICE = 'Es una demo con datos inventados. Se borra el martes a las 14:30.';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function setup(entry: InitialEntry, routes: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({ '/auth/demo': demoSession, ...routes });
  const api = createApiClient(fake.fetch);
  const view = render(
    <QueryClientProvider client={createQueryClient()}>
      <TestRouter initialEntries={[entry]}>
        <AuthProvider client={api}>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );
  return { ...fake, api, view, user: userEvent.setup() };
}

const location = () => screen.getByTestId('location').textContent;
const tryButton = () => screen.findByRole('button', { name: 'Probar sin registrarte' });
const courses = () => screen.findByRole('heading', { name: 'Todavía no tenés cursos' });
const notice = () => screen.queryByRole('complementary', { name: 'Cuenta demo' });
const createMine = () => screen.getByRole('button', { name: 'Crear mi cuenta' });
/** Una sesión ya abierta, como al recargar. */
const openDemo = async (path = '/', routes: Parameters<typeof fakeApi>[0] = {}) => {
  const app = setup(path, { '/auth/refresh': demoSession, ...routes });
  await screen.findByRole('complementary', { name: 'Cuenta demo' });
  return app;
};

describe('entrar a una demo', () => {
  it.each(['/login', '/register'])('desde %s, con un clic y sin formulario', async (path) => {
    const { user, calls } = setup(path);
    const button = await tryButton();
    expect(screen.getByText('Con datos inventados. Se borra en 24 horas.')).toBeInTheDocument();
    await user.click(button);
    await courses();
    expect(location()).toBe('/');
    expect(calls('/auth/demo')).toHaveLength(1);
    expect(calls('/auth/demo')[0]![1]).toMatchObject({ method: 'POST' });
    expect(calls('/auth/demo')[0]![1]!.body).toBeUndefined();
    expect(calls('/auth/register')).toEqual([]);
    expect(notice()).toHaveTextContent(NOTICE);
    expect(createMine()).toBeInTheDocument();
  });

  it.each(['/login', '/register'])('%s dice qué es la app y para quién', async (path) => {
    setup(path);
    await tryButton();
    expect(
      screen.getByText('Cursos, alumnos y notas por núcleo, para profesoras de secundario.'),
    ).toBeInTheDocument();
  });

  it('no vuelve a la página que pedía antes otra cuenta', async () => {
    const { user } = setup({ pathname: '/login', state: { from: '/courses/de-otra-cuenta' } });
    await user.click(await tryButton());
    await courses();
    expect(location()).toBe('/');
  });

  it('si la demo falla, se conserva la página que pedía', async () => {
    const { user } = setup(
      { pathname: '/login', state: { from: '/settings' } },
      {
        '/auth/demo': () => failure(503, 'DEMO_BUSY', 'Probá de nuevo en unos segundos.'),
        '/auth/login': () => session(),
      },
    );
    await user.click(await tryButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Probá de nuevo en unos segundos.');
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta-123{Enter}');
    expect(await screen.findByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(location()).toBe('/settings');
  });

  it('sin almacenamiento para la marca, la demo anda igual', async () => {
    const broken = (method: 'getItem' | 'setItem' | 'removeItem') => {
      const original = Storage.prototype[method] as (...args: string[]) => unknown;
      vi.spyOn(Storage.prototype, method).mockImplementation(function (
        this: Storage,
        ...args: string[]
      ) {
        if (args[0] === 'gestora.demo') throw new DOMException('denied', 'SecurityError');
        return original.apply(this, args) as never;
      });
    };
    broken('getItem');
    broken('setItem');
    broken('removeItem');
    const { user } = setup('/login');
    await user.click(await tryButton());
    await courses();
    await user.click(createMine());
    expect(await screen.findByRole('heading', { name: 'Creá tu cuenta' })).toBeInTheDocument();
  });

  it.each([
    [503, 'DEMO_FULL', 'Hay muchas demos abiertas en este momento.', {}, /muchas demos abiertas/],
    [429, 'RATE_LIMITED', 'Demasiados intentos.', { 'Retry-After': '3600' }, /en 60 minutos/],
    [429, 'RATE_LIMITED', 'Demasiados intentos.', { 'Retry-After': '86000' }, /en 24 horas/],
  ])('con un %i lo dice y sigue en el ingreso', async (status, code, message, headers, shown) => {
    const { user } = setup('/login', {
      '/auth/demo': () => failure(status, code, message, [], headers),
    });
    await user.click(await tryButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(shown);
    expect(location()).toBe('/login');
  });

  it('una cuenta real no ve el aviso', async () => {
    setup('/', { '/auth/refresh': () => session() });
    await courses();
    expect(notice()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear mi cuenta' })).toBeNull();
    expect(Object.keys(localStorage)).toEqual(['gestora.theme']);
  });
});

describe('dentro de la demo', () => {
  it('"Crear mi cuenta" sale de la demo y abre el registro', async () => {
    const { user, calls } = await openDemo();
    await user.click(createMine());
    expect(await screen.findByRole('heading', { name: 'Creá tu cuenta' })).toBeInTheDocument();
    expect(location()).toBe('/register');
    expect(calls('/auth/logout')).toHaveLength(1);
    expect(screen.queryByText(ENDED)).toBeNull();
    expect(Object.keys(localStorage)).toEqual(['gestora.theme']);
  });

  it('si no se puede salir, lo dice y sigue en la demo', async () => {
    const { user } = await openDemo('/', {
      '/auth/logout': () => failure(503, 'UNAVAILABLE', 'El servidor no responde.'),
    });
    await user.click(createMine());
    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(location()).toBe('/');
    expect(createMine()).toBeEnabled();
  });

  it('con algo sin guardar, pregunta antes de salir', async () => {
    const { user, calls } = await openDemo('/settings');
    const name = await screen.findByLabelText('Nombre');
    await user.type(name, ' y algo más');
    await user.click(createMine());
    const dialog = screen.getByRole('dialog', { name: '¿Descartar los cambios?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(calls('/auth/logout')).toEqual([]);
    expect(location()).toBe('/settings');
  });

  it('preferencias deja lo que sirve: sin email sintético ni sesiones', async () => {
    const { user } = await openDemo('/settings');
    expect(await screen.findByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Apariencia' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Profe Demo');
    expect(screen.queryByRole('heading', { name: 'Sesiones' })).toBeNull();
    expect(screen.queryByText('Email')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Profe Demo/ }));
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(screen.queryByText(/demo\.invalid/)).toBeNull();
  });

  it('una cuenta real sigue viendo su email y sus sesiones', async () => {
    const { user } = setup('/settings', { '/auth/refresh': () => session() });
    expect(await screen.findByRole('heading', { name: 'Sesiones' })).toBeInTheDocument();
    expect(screen.getByText(TEACHER.email)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: new RegExp(TEACHER.name) }));
    expect(screen.getAllByText(TEACHER.email)).toHaveLength(2);
  });
});

describe('cuando la demo termina', () => {
  const expired = () => failure(401, 'UNAUTHORIZED', 'Iniciá sesión para continuar.');

  it('con la app abierta, el ingreso lo dice y no recuerda la página de la demo', async () => {
    let over = false;
    const { user } = await openDemo('/', {
      '/auth/refresh': () => (over ? noSession() : demoSession()),
      '/auth/demo': () => ((over = false), demoSession()),
      '/courses': () => (over ? expired() : json(200, { data: { courses: [] } })),
    });
    await courses();
    over = true;
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    expect(screen.queryByText(/Tu sesión venció/)).toBeNull();
    await user.click(await tryButton());
    await courses();
    expect(location()).toBe('/');
  });

  it('al volver a abrir la app, también', async () => {
    const first = await openDemo();
    first.view.unmount();
    setup('/');
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    expect(location()).toBe('/login');
  });

  it('salir de la demo no es que haya terminado', async () => {
    const { user } = await openDemo();
    await courses();
    await user.click(screen.getByRole('button', { name: /Profe Demo/ }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await tryButton();
    expect(screen.queryByText(ENDED)).toBeNull();
  });

  it('entrar con una cuenta real olvida la demo', async () => {
    const first = await openDemo();
    first.view.unmount();
    const second = setup('/', { '/auth/refresh': () => session() });
    await courses();
    second.view.unmount();
    setup('/login');
    await tryButton();
    await waitFor(() => expect(location()).toBe('/login'));
    expect(screen.queryByText(ENDED)).toBeNull();
  });
});
