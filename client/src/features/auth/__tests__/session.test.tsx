import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { THEME_STORAGE_KEY } from '../../../core/design/theme';
import { deferred, failure, fakeApi, noSession, session, TEACHER } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider, SESSION_CHANNEL } from '../AuthProvider';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('style');
});

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function setup(routes: Parameters<typeof fakeApi>[0] = {}, path = '/', state?: unknown) {
  const fake = fakeApi(routes);
  const api = createApiClient(fake.fetch);
  const queryClient = new QueryClient();
  const [pathname, query] = path.split('?');
  render(
    <QueryClientProvider client={queryClient}>
      <TestRouter initialEntries={[{ pathname, search: query ? `?${query}` : '', state }]}>
        <AuthProvider client={api}>
          <AppRoutes />
          <Location />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );
  return { ...fake, api, queryClient, user: userEvent.setup() };
}

const location = () => screen.getByTestId('location').textContent;
const signInTitle = () => screen.queryByRole('heading', { name: 'Entrá a tu cuenta' });
const coursesTitle = () => screen.queryByRole('heading', { name: 'Tus cursos' });

async function logIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
  await user.type(screen.getByLabelText('Contraseña'), 'secreta-123{Enter}');
}

describe('sesión y rutas', () => {
  it.each(['/', '/login'])('mientras renueva %s muestra la carga, no el ingreso', async (path) => {
    const pending = deferred<Response>();
    setup({ '/auth/refresh': () => pending.promise }, path);
    expect(screen.getByText('Cargando…')).toHaveAttribute('role', 'status');
    expect(signInTitle()).not.toBeInTheDocument();
    expect(coursesTitle()).not.toBeInTheDocument();
    expect(location()).toBe(path);
    await act(async () => pending.resolve(noSession()));
    expect(signInTitle()).toBeInTheDocument();
  });

  it('sin sesión manda a /login y al entrar vuelve a la página pedida', async () => {
    const { user } = setup({ '/auth/login': () => session() }, '/?colegio=demo');
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(location()).toBe('/login');
    await logIn(user);
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/?colegio=demo');
  });

  it('no sigue un destino externo', async () => {
    const { user } = setup({ '/auth/login': () => session() }, '/login', {
      from: '//evil.example',
    });
    await logIn(user);
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/');
  });

  it.each(['/login', '/register'])('con sesión, %s lleva a la portada', async (path) => {
    setup({ '/auth/refresh': () => session() }, path);
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/');
  });

  it.each([
    ['503', () => failure(503, 'INTERNAL_ERROR', 'Algo salió mal.'), 'Algo salió mal'],
    ['sin red', () => Promise.reject(new TypeError('x')), 'No se pudo conectar'],
    ['429', () => failure(429, 'RATE_LIMITED', 'x', [], { 'Retry-After': '120' }), 'en 2 minutos'],
  ])('%s al abrir ofrece reintentar, sin mandar al ingreso', async (_name, refresh, text) => {
    const { handlers, user } = setup({ '/auth/refresh': refresh }, '/?x=1');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(location()).toBe('/?x=1');
    handlers['/auth/refresh'] = () => session();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { name: 'Tus cursos' });
  });

  it('si abrió sin conexión, al volver reintenta sola', async () => {
    const { handlers } = setup({ '/auth/refresh': () => Promise.reject(new TypeError('x')) }, '/?x=1');
    await screen.findByRole('heading', { name: 'No pudimos abrir tu sesión' });
    handlers['/auth/refresh'] = () => session();
    act(() => void window.dispatchEvent(new Event('online')));
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/?x=1');
  });

  const unavailable = () =>
    screen.queryByRole('heading', { name: 'No pudimos abrir tu sesión' });

  it('un aviso que llega apenas se ve la pantalla de reintento no se pierde', async () => {
    const fake = setup({ '/auth/refresh': () => Promise.reject(new TypeError('x')) });
    // En el primer momento en que la pantalla está: antes de que React corra lo diferido.
    const observer = new MutationObserver(() => {
      if (!unavailable()) return;
      observer.disconnect();
      fake.handlers['/auth/refresh'] = () => session();
      window.dispatchEvent(new Event('online'));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    observer.disconnect();
  });

  it('si la conexión vuelve con el pedido todavía en camino, reintenta al fallar', async () => {
    let fail!: (error: Error) => void;
    const { handlers, calls } = setup(
      { '/auth/refresh': () => new Promise<Response>((_resolve, reject) => (fail = reject)) },
      '/?x=1',
    );
    act(() => void window.dispatchEvent(new Event('online')));
    handlers['/auth/refresh'] = () => session();
    await act(async () => fail(new TypeError('x')));
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/?x=1');
    expect(calls('/auth/refresh')).toHaveLength(2);
  });

  it('sin ese aviso no reintenta sola, y uno viejo no cuenta', async () => {
    const { calls, user } = setup({ '/auth/refresh': () => Promise.reject(new TypeError('x')) });
    await screen.findByRole('heading', { name: 'No pudimos abrir tu sesión' });
    expect(calls('/auth/refresh')).toHaveLength(1);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(calls('/auth/refresh')).toHaveLength(2));
    await waitFor(() => expect(unavailable()).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(unavailable()).toBeInTheDocument());
    expect(calls('/auth/refresh')).toHaveLength(3);
  });

  it('aplica el tema y el color guardados de la usuaria', async () => {
    setup({ '/auth/refresh': () => session({ theme: 'dark' as never, accentColor: '#3366CC' }) });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    const root = document.documentElement;
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.getPropertyValue('--accent-seed')).toBe('#3366CC');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(localStorage.length).toBe(1);
  });

  it('el menú muestra nombre y email, y cerrar sesión limpia todo', async () => {
    const { user, queryClient, calls } = setup({
      '/auth/refresh': () => session({ accentColor: '#3366CC' }),
    });
    await user.click(await screen.findByRole('button', { name: /Ana Inventada/ }));
    expect(screen.getByText(TEACHER.email)).toBeVisible();
    queryClient.setQueryData(['courses'], ['dato privado']);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(calls('/auth/logout')).toHaveLength(1);
    expect(queryClient.getQueryData(['courses'])).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue('--accent-seed')).toBe('');
  });

  it('después de cerrar sesión, quien entra va a la portada', async () => {
    const { user } = setup(
      { '/auth/refresh': () => session(), '/auth/login': () => session() },
      '/?colegio=demo',
    );
    await user.click(await screen.findByRole('button', { name: /Ana Inventada/ }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await logIn(user);
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(location()).toBe('/');
  });

  it('si el server no cierra la sesión, lo dice y sigue adentro', async () => {
    const { user, queryClient } = setup({
      '/auth/refresh': () => session(),
      '/auth/logout': () => failure(500, 'INTERNAL_ERROR', 'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.'),
    });
    await user.click(await screen.findByRole('button', { name: /Ana Inventada/ }));
    queryClient.setQueryData(['courses'], ['dato']);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo cerrar la sesión. Sigue abierta en este equipo.',
    );
    expect(coursesTitle()).toBeInTheDocument();
    expect(queryClient.getQueryData(['courses'])).toEqual(['dato']);
  });

  it('el menú se cierra con Escape y el foco vuelve a su botón', async () => {
    const { user } = setup({ '/auth/refresh': () => session() });
    const trigger = await screen.findByRole('button', { name: /Ana Inventada/ });
    await user.click(trigger);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('cerrar sesión en otra pestaña la cierra en esta', async () => {
    const { queryClient } = setup({ '/auth/refresh': () => session() });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    queryClient.setQueryData(['courses'], ['dato']);
    const other = new BroadcastChannel(SESSION_CHANNEL);
    other.postMessage('logout');
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(queryClient.getQueryData(['courses'])).toBeUndefined();
    other.close();
  });

  it('cerrar sesión avisa a las otras pestañas', async () => {
    const other = new BroadcastChannel(SESSION_CHANNEL);
    const message = new Promise((resolve) => {
      other.onmessage = (event) => resolve(event.data);
    });
    const { user } = setup({ '/auth/refresh': () => session() });
    await user.click(await screen.findByRole('button', { name: /Ana Inventada/ }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await expect(message).resolves.toBe('logout');
    other.close();
  });

  it('si la sesión deja de valer en medio del uso, vuelve al ingreso y limpia la caché', async () => {
    const { api, queryClient, handlers } = setup({ '/auth/refresh': () => session() });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    queryClient.setQueryData(['courses'], ['dato']);
    handlers['/auth/refresh'] = noSession;
    handlers['/thing'] = () => failure(401, 'UNAUTHORIZED');
    await act(async () => {
      await api.request('/thing', z.unknown()).catch(() => {});
    });
    expect(signInTitle()).toBeInTheDocument();
    expect(queryClient.getQueryData(['courses'])).toBeUndefined();
  });

  it('si la sesión vence en medio del uso, el ingreso lo explica sin hablar de notas', async () => {
    const { api, handlers } = setup({ '/auth/refresh': () => session() });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    handlers['/auth/refresh'] = noSession;
    handlers['/thing'] = () => failure(401, 'UNAUTHORIZED');
    await act(async () => {
      await api.request('/thing', z.unknown()).catch(() => {});
    });
    expect(screen.getByText('Tu sesión venció. Entrá de nuevo para seguir.')).toBeInTheDocument();
    expect(screen.queryByText(/sin guardar/)).toBeNull();
  });

  it('sin haber tenido sesión, el ingreso no habla de vencimiento', async () => {
    setup({}, '/login');
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(screen.queryByText(/venció/)).toBeNull();
  });

  it('al cerrar sesión, el ingreso no habla de vencimiento', async () => {
    const { user } = setup({ '/auth/refresh': () => session() });
    await user.click(await screen.findByRole('button', { name: /Ana Inventada/ }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(screen.queryByText(/venció/)).toBeNull();
  });

  it('si al renovar aparece otra cuenta, descarta los datos de la anterior', async () => {
    const { api, queryClient, handlers } = setup({ '/auth/refresh': () => session() });
    await screen.findByRole('heading', { name: 'Tus cursos' });
    queryClient.setQueryData(['courses'], ['dato']);
    handlers['/auth/refresh'] = () =>
      session({ id: '9b2d6c10-1f55-4c8e-8a2e-0d7c4b5a6e22', name: 'Bea Inventada' });
    await act(async () => {
      await api.refresh();
    });
    await waitFor(() => expect(queryClient.getQueryData(['courses'])).toBeUndefined());
  });
});
