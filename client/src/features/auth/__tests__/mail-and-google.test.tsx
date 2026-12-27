import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { authConfig, failure, fakeApi, json, noSession, session } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider } from '../AuthProvider';

const UNVERIFIED = { emailVerified: false };

function Location() {
  const { pathname, search, hash } = useLocation();
  // No `<output>`: su rol es `status`, el mismo de los avisos.
  return <span data-testid="location">{pathname + search + hash}</span>;
}

function setup(path: string, routes: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi(routes);
  const [pathname, hash] = path.split('#');
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <TestRouter initialEntries={[{ pathname, hash: hash ? `#${hash}` : '' }]}>
          <AuthProvider client={createApiClient(fake.fetch)}>
            <AppRoutes />
            <Location />
          </AuthProvider>
        </TestRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
  return { ...fake, user: userEvent.setup() };
}

const location = () => screen.getByTestId('location').textContent;
const title = (name: string) => screen.findByRole('heading', { name });
const button = (name: string) => screen.findByRole('button', { name });
const bodyOf = (call: unknown[] | undefined) => JSON.parse(String((call![1] as RequestInit).body));
const noContent = () => json(204);

describe('cuenta sin verificar', () => {
  it.each(['/', '/courses/abc', '/archived'])(
    'en %s ve "Revisá tu correo" y no se piden datos',
    async (path) => {
      const { calls, fetch } = setup(path, { '/auth/refresh': () => session(UNVERIFIED) });
      await title('Revisá tu correo');
      expect(screen.getByText('ana@example.com')).toBeInTheDocument();
      expect(screen.getByText(/vence en 1 hora/)).toBeInTheDocument();
      expect(calls('/courses')).toHaveLength(0);
      expect(fetch.mock.calls.every(([url]) => String(url).startsWith('/api/v1/auth/'))).toBe(true);
    },
  );

  it('después de registrarse llega ahí', async () => {
    const { user } = setup('/register', { '/auth/register': () => session(UNVERIFIED) });
    await user.type(await screen.findByLabelText('Nombre'), 'Ana Inventada');
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta-123{Enter}');
    await title('Revisá tu correo');
  });

  it('reenvía el mail y lo dice', async () => {
    const { user, calls } = setup('/', {
      '/auth/refresh': () => session(UNVERIFIED),
      '/auth/resend-verification': noContent,
    });
    await user.click(await button('Reenviar mail'));
    expect(await screen.findByRole('status')).toHaveTextContent('Te mandamos un mail nuevo.');
    expect(calls('/auth/resend-verification')).toHaveLength(1);
  });

  it('si el reenvío falla, muestra el mensaje del server', async () => {
    const { user } = setup('/', {
      '/auth/refresh': () => session(UNVERIFIED),
      '/auth/resend-verification': () =>
        failure(502, 'MAIL_FAILED', 'No se pudo enviar el mail.'),
    });
    await user.click(await button('Reenviar mail'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo enviar el mail.');
  });

  it('"Ya verifiqué" entra si el server ya la da por verificada', async () => {
    const { user, handlers } = setup('/', { '/auth/refresh': () => session(UNVERIFIED) });
    await user.click(await button('Ya verifiqué'));
    expect(await screen.findByRole('status')).toHaveTextContent('Todavía no verificaste tu email');
    handlers['/auth/refresh'] = () => session();
    await user.click(await button('Ya verifiqué'));
    await title('Tus cursos');
  });

  it('puede cerrar la sesión', async () => {
    const { user } = setup('/', { '/auth/refresh': () => session(UNVERIFIED) });
    await user.click(await button('Cerrar sesión'));
    await title('Entrá a tu cuenta');
  });
});

describe('/verify-email', () => {
  const NO_ACCOUNT = 'No creé esta cuenta u olvidé la contraseña';
  const password = () => screen.getByLabelText('Contraseña');
  const submit = () => screen.getByRole('button', { name: 'Verificar mi email' });
  const invalid = () =>
    failure(400, 'INVALID_TOKEN', 'El link de verificación no es válido o venció.');

  it('al abrir el link no manda nada, solo pide la contraseña', async () => {
    const { calls, fetch } = setup('/verify-email#token=abc_123', {
      '/auth/verify-email': () => session(),
    });
    await screen.findByText(/Para confirmar que sos vos/);
    await act(async () => {});
    expect(location()).toBe('/verify-email');
    expect(password()).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByText(/Si no creaste la cuenta/)).toBeInTheDocument();
    expect(calls('/auth/verify-email')).toHaveLength(0);
    // Ni un solo pedido que cambie algo: un antivirus que abre el link no hace nada.
    const writes = fetch.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET');
    expect(writes.map(([url]) => url)).toEqual(
      writes.map(() => '/api/v1/auth/refresh'),
    );
  });

  it('con la contraseña verifica, abre la sesión y deja ir a los cursos', async () => {
    const { user, calls } = setup('/verify-email#token=abc_123', {
      '/auth/verify-email': () => session(),
    });
    await user.type(await screen.findByLabelText('Contraseña'), 'secreta-123{Enter}');
    await screen.findByText('Tu email quedó verificado.');
    expect(calls('/auth/verify-email')).toHaveLength(1);
    expect(bodyOf(calls('/auth/verify-email')[0])).toEqual({
      token: 'abc_123',
      password: 'secreta-123',
    });
    await user.click(screen.getByRole('link', { name: 'Ir a tus cursos' }));
    await title('Tus cursos');
  });

  it('con otra contraseña lo dice y se puede volver a probar', async () => {
    const { user, handlers } = setup('/verify-email#token=abc', {
      '/auth/verify-email': () =>
        failure(401, 'INVALID_CREDENTIALS', 'Esa no es la contraseña de esta cuenta.'),
    });
    await user.type(await screen.findByLabelText('Contraseña'), 'otra-clave{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esa no es la contraseña de esta cuenta.',
    );
    handlers['/auth/verify-email'] = () => session();
    await user.clear(password());
    await user.type(password(), 'secreta-123{Enter}');
    await screen.findByText('Tu email quedó verificado.');
  });

  it('sin contraseña no llama a la API', async () => {
    const { user, calls } = setup('/verify-email#token=abc');
    await screen.findByLabelText('Contraseña');
    await user.click(submit());
    expect(password()).toHaveAccessibleDescription('Ingresá tu contraseña.');
    expect(calls('/auth/verify-email')).toHaveLength(0);
  });

  it.each([
    ['sin sesión', {}],
    ['con la sesión sin verificar', { '/auth/refresh': () => session(UNVERIFIED) }],
  ])('%s, quien no creó la cuenta va a cambiar la contraseña', async (_case, routes) => {
    const { user } = setup('/verify-email#token=abc', routes);
    await user.click(await screen.findByRole('link', { name: NO_ACCOUNT }));
    await title('Recuperá tu contraseña');
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('un link vencido lo dice', async () => {
    const { user } = setup('/verify-email#token=viejo', { '/auth/verify-email': invalid });
    await user.type(await screen.findByLabelText('Contraseña'), 'secreta-123{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('no es válido o venció');
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrá a tu cuenta' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('un link ya usado, con la cuenta verificada en esta sesión, no es un error', async () => {
    const { user } = setup('/verify-email#token=usado', {
      '/auth/refresh': () => session(),
      '/auth/verify-email': invalid,
    });
    await user.type(await screen.findByLabelText('Contraseña'), 'secreta-123{Enter}');
    await screen.findByText('Tu email ya está verificado.');
  });

  it('sin token no muestra el formulario', async () => {
    const { calls } = setup('/verify-email');
    expect(await screen.findByRole('alert')).toHaveTextContent('no es válido o venció');
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
    expect(calls('/auth/verify-email')).toHaveLength(0);
  });
});

describe('/forgot-password', () => {
  it('se llega desde el ingreso, pide el link y no dice si la cuenta existe', async () => {
    const { user, calls } = setup('/login', { '/auth/forgot-password': noContent });
    await user.click(await screen.findByRole('link', { name: '¿Olvidaste tu contraseña?' }));
    await title('Recuperá tu contraseña');
    await user.type(screen.getByLabelText('Email'), 'ANA@Example.com{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Si existe una cuenta con ese email, te mandamos un link.',
    );
    expect(bodyOf(calls('/auth/forgot-password')[0])).toEqual({ email: 'ana@example.com' });
  });

  it('con un email mal escrito no llama a la API', async () => {
    const { user, calls } = setup('/forgot-password');
    await user.type(await screen.findByLabelText('Email'), 'no-es{Enter}');
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Ingresá un email válido.');
    expect(calls('/auth/forgot-password')).toHaveLength(0);
  });

  it('sin mails, lo dice y no muestra el formulario', async () => {
    setup('/forgot-password', { '/auth/config': () => authConfig({ passwordReset: false }) });
    await screen.findByText('La recuperación de contraseña todavía no está disponible.');
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });
});

describe('/reset-password', () => {
  const PASSWORD = () => screen.getByLabelText('Contraseña nueva');

  it('saca el token de la dirección y cambia la contraseña', async () => {
    const { user, calls } = setup('/reset-password#token=abc', {
      '/auth/reset-password': noContent,
    });
    await title('Elegí una contraseña nueva');
    expect(location()).toBe('/reset-password');
    await user.type(PASSWORD(), 'corta{Enter}');
    expect(PASSWORD()).toHaveAccessibleDescription(/al menos 8 caracteres/);
    expect(calls('/auth/reset-password')).toHaveLength(0);
    await user.clear(PASSWORD());
    await user.type(PASSWORD(), 'clave-nueva-1{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent('Tu contraseña se actualizó.');
    expect(bodyOf(calls('/auth/reset-password')[0])).toEqual({
      token: 'abc',
      password: 'clave-nueva-1',
    });
    expect(screen.getByRole('link', { name: 'Entrá a tu cuenta' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('un link vencido lo dice y ofrece pedir otro', async () => {
    const { user } = setup('/reset-password#token=viejo', {
      '/auth/reset-password': () => failure(400, 'INVALID_TOKEN', 'El link no es válido o venció.'),
    });
    await user.type(await screen.findByLabelText('Contraseña nueva'), 'clave-nueva-1{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('El link no es válido o venció.');
    expect(screen.getByRole('link', { name: 'Pedir otro link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('sin token no muestra el formulario', async () => {
    setup('/reset-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('no es válido o venció');
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
  });

  it('si había una sesión abierta, queda cerrada', async () => {
    let closed = false;
    const { user } = setup('/reset-password#token=abc', {
      '/auth/refresh': () => (closed ? noSession() : session()),
      '/auth/reset-password': () => {
        closed = true;
        return noContent();
      },
    });
    await user.type(await screen.findByLabelText('Contraseña nueva'), 'clave-nueva-1{Enter}');
    await user.click(await screen.findByRole('link', { name: 'Entrá a tu cuenta' }));
    await title('Entrá a tu cuenta');
  });
});

describe('registro sin mails', () => {
  it('lo dice y no muestra el formulario', async () => {
    setup('/register', { '/auth/config': () => authConfig({ register: false }) });
    await screen.findByText('Crear una cuenta con email todavía no está disponible.');
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrá' })).toHaveAttribute('href', '/login');
  });
});

describe('ingreso con Google', () => {
  const GOOGLE = { clientId: 'cliente-inventado', nonce: 'nonce-1' };
  const script = () => document.querySelector('script[src="https://accounts.google.com/gsi/client"]');

  function fakeGoogle() {
    const id = {
      initialize: vi.fn(),
      renderButton: vi.fn((box: HTMLElement) => {
        box.textContent = 'Continuar con Google';
      }),
    };
    window.google = { accounts: { id } };
    const credential = (value: string) =>
      act(async () => id.initialize.mock.calls.at(-1)![0].callback({ credential: value }));
    return { id, credential };
  }

  afterEach(() => {
    delete window.google;
    script()?.remove();
  });

  it.each(['/login', '/register'])('%s ofrece el botón con el nonce del server', async (path) => {
    const { id, credential } = fakeGoogle();
    const { calls } = setup(path, {
      '/auth/config': () => authConfig({ google: GOOGLE }),
      '/auth/google': () => session(),
    });
    await screen.findByText('Continuar con Google');
    expect(id.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({ client_id: GOOGLE.clientId, nonce: GOOGLE.nonce }),
    );
    await credential('token-de-google');
    await title('Tus cursos');
    expect(bodyOf(calls('/auth/google')[0])).toEqual({ credential: 'token-de-google' });
  });

  it('muestra el error del server y sigue en el ingreso', async () => {
    const { credential } = fakeGoogle();
    setup('/login', {
      '/auth/config': () => authConfig({ google: GOOGLE }),
      '/auth/google': () => failure(401, 'GOOGLE_REJECTED', 'No se pudo con Google.'),
    });
    await screen.findByText('Continuar con Google');
    await credential('malo');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo con Google.');
    await title('Entrá a tu cuenta');
  });

  describe('con el script de Google en la página', () => {
    const reload = vi.fn();
    const withGoogle = { '/auth/config': () => authConfig({ google: GOOGLE }) };

    /** Como queda la página de verdad: el script de Google agregado. jsdom no lo baja. */
    function fakeLoadedGoogle() {
      const element = document.createElement('script');
      element.src = 'https://accounts.google.com/gsi/client';
      document.head.appendChild(element);
      return fakeGoogle();
    }

    beforeEach(() => {
      reload.mockReset();
      vi.stubGlobal('location', { origin: window.location.origin, reload });
    });
    afterEach(() => vi.unstubAllGlobals());

    /** La página no muestra datos ni pide alumnos o cursos: se vuelve a cargar de cero. */
    async function expectFreshLoad(calls: (path: string) => unknown[], path: string) {
      await waitFor(() => expect(reload).toHaveBeenCalled());
      expect(location()).toBe(path);
      expect(screen.queryByRole('heading', { name: 'Tus cursos' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Entrá a tu cuenta' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('ana@example.com')).not.toBeInTheDocument();
      expect(calls('/courses')).toHaveLength(0);
      expect(calls('/courses?archived=true')).toHaveLength(0);
    }

    it('entrar con Google vuelve a cargar la app en la página pedida', async () => {
      const { credential } = fakeLoadedGoogle();
      const { calls } = setup('/archived', { ...withGoogle, '/auth/google': () => session() });
      await screen.findByText('Continuar con Google');
      expect(location()).toBe('/login');
      await credential('token-de-google');
      await expectFreshLoad(calls, '/archived');
    });

    it('entrar con contraseña en esa misma página también', async () => {
      fakeLoadedGoogle();
      const { user, calls } = setup('/login', {
        ...withGoogle,
        '/auth/login': () => session(),
      });
      await screen.findByText('Continuar con Google');
      await user.type(screen.getByLabelText('Email'), 'ana@example.com');
      await user.type(screen.getByLabelText('Contraseña'), 'secreta-123{Enter}');
      await expectFreshLoad(calls, '/');
    });

    it('con la sesión vencida lo dice, y al entrar vuelve adonde estaba', async () => {
      const { credential } = fakeLoadedGoogle();
      script()!.remove();
      const { handlers, calls } = setup('/archived', {
        ...withGoogle,
        '/auth/refresh': () => session(),
        '/auth/google': () => session(),
        '/courses?archived=true': () => json(200, { data: { courses: [] } }),
      });
      await title('Cursos archivados');
      expect(reload).not.toHaveBeenCalled();
      handlers['/auth/refresh'] = noSession;
      handlers['/me'] = () => failure(401, 'UNAUTHORIZED');
      await act(async () => void window.dispatchEvent(new Event('focus')));
      await screen.findByText('Tu sesión venció. Entrá de nuevo para seguir.');
      // Ahora el ingreso baja el script.
      document.head.appendChild(
        Object.assign(document.createElement('script'), {
          src: 'https://accounts.google.com/gsi/client',
        }),
      );
      await screen.findByText('Continuar con Google');
      const before = calls('/courses?archived=true').length;
      await credential('token-de-google');
      await waitFor(() => expect(reload).toHaveBeenCalled());
      expect(location()).toBe('/archived');
      expect(calls('/courses?archived=true')).toHaveLength(before);
    });

    it('sin el script, con la sesión guardada se ve la app sin recargar', async () => {
      setup('/', { ...withGoogle, '/auth/refresh': () => session() });
      await title('Tus cursos');
      expect(reload).not.toHaveBeenCalled();
    });
  });

  it('carga el script de Google en el ingreso, solo si está configurado', async () => {
    setup('/login', { '/auth/config': () => authConfig({ google: GOOGLE }) });
    await waitFor(() => expect(script()).not.toBeNull());
  });

  it.each(['/login', '/register', '/forgot-password'])(
    '%s sin Google configurado no carga nada',
    async (path) => {
      const { id } = fakeGoogle();
      const { calls } = setup(path);
      await waitFor(() => expect(calls('/auth/config').length).toBeGreaterThan(0));
      await act(async () => {});
      expect(id.initialize).not.toHaveBeenCalled();
      expect(screen.queryByText(/google/i)).not.toBeInTheDocument();
      expect(script()).toBeNull();
    },
  );
});
