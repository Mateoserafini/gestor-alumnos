import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { createQueryClient } from '../../../core/api/query';
import { ACCENT_COLORS } from '../../../core/design/accentColors';
import { THEME_STORAGE_KEY } from '../../../core/design/theme';
import { deferred, failure, fakeApi, json, session, TEACHER } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider, SESSION_CHANNEL } from '../../auth/AuthProvider';

const AZUL = ACCENT_COLORS.find((color) => color.name === 'Azul')!.value!;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('style');
});

type Profile = Partial<Omit<typeof TEACHER, 'theme'> & { theme: 'light' | 'dark' }>;

const profile = (user: Profile = {}) => json(200, { data: { user: { ...TEACHER, ...user } } });

/** Un `/me` que guarda lo que le mandan, como el server. */
function account(initial: Profile = {}) {
  let user = { ...TEACHER, ...initial } as Record<string, unknown>;
  return (init: RequestInit) => {
    if (init.method === 'PATCH') user = { ...user, ...JSON.parse(String(init.body)) };
    return json(200, { data: { user } });
  };
}

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function setup(routes: Parameters<typeof fakeApi>[0] = {}, path = '/settings') {
  const fake = fakeApi({ '/auth/refresh': () => session(), '/me': account(), ...routes });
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
  const patches = () =>
    fake
      .calls('/me')
      .filter(([, init]) => init?.method === 'PATCH')
      .map(([, init]) => JSON.parse(String(init?.body)) as unknown);
  return { ...fake, api, patches, user: userEvent.setup() };
}

const opened = () => screen.findByRole('heading', { name: 'Preferencias' });
const radio = (name: string | RegExp) => screen.getByRole('radio', { name });
const theme = () => document.documentElement.dataset.theme;
const seed = () => document.documentElement.style.getPropertyValue('--accent-seed');
const stored = () => localStorage.getItem(THEME_STORAGE_KEY);

describe('preferencias', () => {
  it('muestra lo que tiene la cuenta, con el color de la app marcado', async () => {
    setup();
    await opened();
    expect(document.title).toBe('Preferencias - Gestora de Alumnos');
    expect(radio('Claro')).toBeChecked();
    expect(radio('Oscuro')).not.toBeChecked();
    expect(radio(/^Coral.*el de la app/i)).toBeChecked();
    expect(screen.getByLabelText('Nombre')).toHaveValue(TEACHER.name);
    expect(screen.getByRole('main')).toHaveTextContent(TEACHER.email);
    expect(screen.queryByRole('textbox', { name: 'Email' })).not.toBeInTheDocument();
  });

  it('el tema cambia en el acto, se guarda en la cuenta y queda', async () => {
    const pending = deferred<Response>();
    const { user, patches } = setup({ '/me': () => pending.promise });
    await opened();
    await user.click(radio('Oscuro'));
    expect([theme(), stored()]).toEqual(['dark', 'dark']);
    expect(patches()).toEqual([{ theme: 'dark' }]);
    await act(async () => pending.resolve(profile({ theme: 'dark' })));
    expect(theme()).toBe('dark');
    expect(radio('Oscuro')).toBeChecked();
  });

  it('elige un color y vuelve al de la app con accentColor nulo', async () => {
    const { user, patches } = setup();
    await opened();
    await user.click(radio('Azul'));
    expect(seed()).toBe(AZUL);
    await user.click(radio(/^Coral/));
    expect(seed()).toBe('');
    await waitFor(() => expect(patches()).toEqual([{ accentColor: AZUL }, { accentColor: null }]));
    expect(radio(/^Coral/)).toBeChecked();
  });

  it('si no se puede guardar vuelve atrás y lo dice', async () => {
    const { user } = setup({ '/me': () => failure(500, 'INTERNAL_ERROR', 'Algo salió mal.') });
    await opened();
    await user.click(radio('Oscuro'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo guardar el cambio. Quedó como estaba. Algo salió mal.',
    );
    expect([theme(), stored()]).toEqual(['light', 'light']);
    expect(radio('Claro')).toBeChecked();
  });

  it('con cambios seguidos va un pedido a la vez y queda el último', async () => {
    const first = deferred<Response>();
    const me = account();
    const { user, patches } = setup({
      '/me': (init) => (patches().length === 1 ? (me(init), first.promise) : me(init)),
    });
    await opened();
    await user.click(radio('Oscuro'));
    await user.click(radio('Claro'));
    await user.click(radio('Azul'));
    expect(patches()).toEqual([{ theme: 'dark' }]);
    expect([theme(), seed()]).toEqual(['light', AZUL]);
    await act(async () => first.resolve(profile({ theme: 'dark' })));
    await waitFor(() =>
      expect(patches()).toEqual([{ theme: 'dark' }, { theme: 'light', accentColor: AZUL }]),
    );
    expect([theme(), stored(), seed()]).toEqual(['light', 'light', AZUL]);
    expect(radio('Claro')).toBeChecked();
    expect(radio('Azul')).toBeChecked();
  });

  it('si falla uno y hay otro más nuevo, se guarda el nuevo', async () => {
    const first = deferred<Response>();
    const me = account();
    const { user, patches } = setup({
      '/me': (init) => (patches().length === 1 ? first.promise : me(init)),
    });
    await opened();
    await user.click(radio('Oscuro'));
    await user.click(radio('Azul'));
    await act(async () => first.resolve(failure(500, 'INTERNAL_ERROR', 'Algo salió mal.')));
    await waitFor(() =>
      expect(patches()).toEqual([{ theme: 'dark' }, { theme: 'dark', accentColor: AZUL }]),
    );
    expect([theme(), seed()]).toEqual(['dark', AZUL]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lo guardado sigue al cambiar de pantalla', async () => {
    const { user } = setup();
    await opened();
    await user.click(radio('Oscuro'));
    await user.click(screen.getByRole('link', { name: 'Tus cursos' }));
    await screen.findByRole('heading', { name: 'Tus cursos' });
    await user.click(screen.getByRole('button', { name: TEACHER.name }));
    await user.click(screen.getByRole('link', { name: 'Preferencias' }));
    await opened();
    expect(radio('Oscuro')).toBeChecked();
    expect(theme()).toBe('dark');
  });

  it('al salir no manda lo que esperaba y saca el color', async () => {
    const first = deferred<Response>();
    const { user, patches } = setup({ '/me': () => first.promise });
    await opened();
    await user.click(radio('Azul'));
    await user.click(radio('Oscuro'));
    await user.click(screen.getByRole('button', { name: TEACHER.name }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    expect(seed()).toBe('');
    await act(async () => first.resolve(profile({ accentColor: AZUL })));
    expect(patches()).toEqual([{ accentColor: AZUL }]);
    expect(seed()).toBe('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('nombre', () => {
  const save = () => screen.getByRole('button', { name: 'Guardar' });
  const field = () => screen.getByLabelText('Nombre');

  it('se guarda con "Guardar" y el menú lo muestra', async () => {
    const { user, patches } = setup();
    await opened();
    await user.clear(field());
    await user.type(field(), '  Ana Nueva ');
    expect(patches()).toEqual([]);
    await user.click(save());
    expect(await screen.findByText('Tu nombre se guardó.')).toBeInTheDocument();
    expect(patches()).toEqual([{ name: 'Ana Nueva' }]);
    expect(field()).toHaveValue('Ana Nueva');
    expect(screen.getByRole('button', { name: 'Ana Nueva' })).toBeInTheDocument();
  });

  it('vacío no se manda y lo dice junto al campo', async () => {
    const { user, patches } = setup();
    await opened();
    await user.clear(field());
    await user.click(save());
    expect(field()).toHaveAccessibleDescription('Ingresá tu nombre.');
    expect(patches()).toEqual([]);
    expect(screen.getByRole('button', { name: TEACHER.name })).toBeInTheDocument();
  });

  it('si falla, avisa y deja lo escrito', async () => {
    const { user } = setup({ '/me': () => failure(500, 'INTERNAL_ERROR', 'Algo salió mal.') });
    await opened();
    await user.type(field(), ' Dos');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo salió mal.');
    expect(field()).toHaveValue(`${TEACHER.name} Dos`);
    expect(screen.getByRole('button', { name: TEACHER.name })).toBeInTheDocument();
  });

  it('sin guardar, pregunta antes de salir', async () => {
    const { user } = setup();
    await opened();
    await user.type(field(), ' Dos');
    await user.click(screen.getByRole('link', { name: 'Tus cursos' }));
    expect(screen.getByRole('dialog', { name: '¿Descartar los cambios?' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/settings');
  });
});

describe('otra pestaña', () => {
  const refocus = () => act(async () => void window.dispatchEvent(new Event('focus')));

  it('al volver a la ventana trae lo que se cambió', async () => {
    const { handlers } = setup();
    await opened();
    handlers['/me'] = () => profile({ theme: 'dark', accentColor: AZUL, name: 'Ana Otra' });
    await refocus();
    await waitFor(() => expect([theme(), seed()]).toEqual(['dark', AZUL]));
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Otra');
    expect(radio('Oscuro')).toBeChecked();
  });

  it('lo leído antes de guardar y contestado después no pisa lo nuevo', async () => {
    const reading = deferred<Response>();
    const me = account();
    const { user } = setup({
      '/me': (init) => (init.method === 'PATCH' ? me(init) : reading.promise),
    });
    await opened();
    await refocus();
    await user.click(radio('Oscuro'));
    // El guardado ya terminó: lo que se lee ahora es de antes.
    await act(async () => reading.resolve(profile()));
    expect(theme()).toBe('dark');
    expect(radio('Oscuro')).toBeChecked();
  });

  it('lo leído mientras se guarda no pisa lo nuevo', async () => {
    const saving = deferred<Response>();
    const { user } = setup({
      '/me': (init) => (init.method === 'PATCH' ? saving.promise : profile()),
    });
    await opened();
    await user.click(radio('Oscuro'));
    await refocus();
    expect(theme()).toBe('dark');
    await act(async () => saving.resolve(profile({ theme: 'dark' })));
    expect(theme()).toBe('dark');
  });
});

describe('cerrar sesión en todos los dispositivos', () => {
  const closeAll = () =>
    screen.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' });
  const confirmation = () =>
    screen.queryByRole('dialog', { name: '¿Cerrar sesión en todos los dispositivos?' });
  const confirm = () => screen.getByRole('button', { name: 'Cerrar en todos' });
  const signInTitle = () => screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
  const noContent = () => json(204);

  it('avisa que los otros dispositivos pueden tardar y pide confirmar', async () => {
    const { user, calls } = setup({ '/auth/logout-all': noContent });
    await opened();
    expect(screen.getByRole('main')).toHaveTextContent(
      'Los otros dispositivos pueden tardar hasta 15 minutos en cerrarse.',
    );
    await user.click(closeAll());
    expect(confirmation()).toHaveTextContent('hasta 15 minutos');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(confirmation()).not.toBeInTheDocument();
    expect(calls('/auth/logout-all')).toHaveLength(0);
    expect(closeAll()).toBeInTheDocument();
  });

  it('al confirmar la cierra acá y avisa a las otras pestañas', async () => {
    const other = new BroadcastChannel(SESSION_CHANNEL);
    const message = new Promise((resolve) => {
      other.onmessage = (event) => resolve(event.data);
    });
    const { user, calls } = setup({ '/auth/logout-all': noContent });
    await opened();
    await user.click(closeAll());
    await user.click(confirm());
    await signInTitle();
    expect(calls('/auth/logout-all')).toHaveLength(1);
    expect(calls('/auth/logout')).toHaveLength(0);
    await expect(message).resolves.toBe('logout');
    expect(screen.queryByText(/venció/)).toBeNull();
    other.close();
  });

  it('si falla no da por cerradas las sesiones y queda adentro', async () => {
    const { user } = setup({
      '/auth/logout-all': () => failure(500, 'INTERNAL_ERROR', 'Algo falló.'),
    });
    await opened();
    await user.click(closeAll());
    await user.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos confirmar que se cerraran las sesiones. Algo falló.',
    );
    expect(screen.getByRole('heading', { name: 'Preferencias' })).toBeInTheDocument();
    expect(closeAll()).toBeEnabled();
  });

  it.each([
    ['/auth/logout-all', 'todos'],
    ['/auth/logout', 'este equipo'],
  ])('si %s falla después de "Descartar", lo que falta guardar sigue protegido', async (path) => {
    const { user } = setup({ [path]: () => failure(500, 'INTERNAL_ERROR', 'Algo falló.') });
    await opened();
    await user.type(screen.getByLabelText('Nombre'), ' Dos');
    if (path === '/auth/logout-all') {
      await user.click(closeAll());
      await user.click(confirm());
    } else {
      await user.click(screen.getByRole('button', { name: TEACHER.name }));
      await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    }
    await user.click(screen.getByRole('button', { name: 'Descartar' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Nombre')).toHaveValue(`${TEACHER.name} Dos`);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  it('con algo sin guardar pregunta antes, como al cerrar sesión', async () => {
    const { user, calls } = setup({ '/auth/logout-all': noContent });
    await opened();
    await user.type(screen.getByLabelText('Nombre'), ' Dos');
    await user.click(closeAll());
    await user.click(confirm());
    const discard = () => screen.getByRole('dialog', { name: '¿Descartar los cambios?' });
    await user.click(within(discard()).getByRole('button', { name: 'Cancelar' }));
    expect(calls('/auth/logout-all')).toHaveLength(0);
    expect(screen.getByLabelText('Nombre')).toHaveValue(`${TEACHER.name} Dos`);
    await user.click(closeAll());
    await user.click(confirm());
    await user.click(within(discard()).getByRole('button', { name: 'Descartar' }));
    await signInTitle();
    expect(calls('/auth/logout-all')).toHaveLength(1);
  });
});

describe('menú de la usuaria', () => {
  it('lleva a Preferencias y cambia el tema desde ahí', async () => {
    const { user, patches } = setup({}, '/');
    await screen.findByRole('heading', { name: 'Tus cursos' });
    const menu = () => screen.getByRole('button', { name: TEACHER.name });
    await user.click(menu());
    await user.click(screen.getByRole('button', { name: 'Usar tema oscuro' }));
    expect(theme()).toBe('dark');
    expect(patches()).toEqual([{ theme: 'dark' }]);
    await user.click(screen.getByRole('button', { name: 'Usar tema claro' }));
    expect(theme()).toBe('light');
    await user.click(screen.getByRole('link', { name: 'Preferencias' }));
    await opened();
    // El menú se cerró al navegar.
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'Preferencias' })).toBe(
      null,
    );
  });
});
