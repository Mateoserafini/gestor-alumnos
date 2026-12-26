import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestRouter } from '../../../test/TestRouter';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createApiClient } from '../../../core/api/client';
import { deferred, failure, fakeApi, session } from '../../../test/fakeApi';
import { AuthProvider } from '../AuthProvider';

async function setup(path: '/login' | '/register', routes: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi(routes);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TestRouter initialEntries={[path]}>
        <AuthProvider client={createApiClient(fake.fetch)}>
          <AppRoutes />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: path === '/login' ? 'Entrar' : 'Crear cuenta' });
  return { ...fake, user: userEvent.setup() };
}

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Contraseña');
const name = () => screen.getByLabelText('Nombre');
const sent = (init: RequestInit | undefined) => JSON.parse(String(init?.body));

describe('/login', () => {
  it('sirve para el gestor de contraseñas y no ofrece lo que todavía no existe', async () => {
    await setup('/login');
    expect(email()).toHaveAttribute('type', 'email');
    expect(email()).toHaveAttribute('autocomplete', 'username');
    expect(email()).toHaveAttribute('name', 'email');
    expect(password()).toHaveAttribute('autocomplete', 'current-password');
    expect(password()).toHaveAttribute('name', 'password');
    expect(screen.queryByText(/olvid|recuper|google/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/register',
    ]);
  });

  it('muestra y oculta la contraseña', async () => {
    const { user } = await setup('/login');
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' });
    await user.click(toggle);
    expect(password()).toHaveAttribute('type', 'text');
    await user.click(toggle);
    expect(password()).toHaveAttribute('type', 'password');
  });

  it('con campos vacíos marca cada uno, enfoca el primero y no llama a la API', async () => {
    const { user, calls } = await setup('/login');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(email()).toHaveAccessibleDescription('Ingresá un email válido.');
    expect(email()).toBeInvalid();
    expect(password()).toHaveAccessibleDescription('Ingresá tu contraseña.');
    expect(email()).toHaveFocus();
    expect(calls('/auth/login')).toHaveLength(0);
    await user.type(email(), 'a');
    expect(email()).not.toHaveAccessibleDescription();
  });

  it('entra con Enter, con los datos normalizados por el esquema compartido', async () => {
    const { user, calls } = await setup('/login', { '/auth/login': () => session() });
    await user.type(email(), 'ANA@Example.com');
    await user.type(password(), ' secreta-123 {Enter}');
    await screen.findByRole('heading', { name: 'Tus cursos' });
    expect(sent(calls('/auth/login')[0]![1])).toEqual({
      email: 'ana@example.com',
      password: ' secreta-123 ',
    });
  });

  it('muestra el mensaje del server ante credenciales incorrectas', async () => {
    const { user } = await setup('/login', {
      '/auth/login': () => failure(401, 'INVALID_CREDENTIALS', 'Email o contraseña incorrectos.'),
    });
    await user.type(email(), 'ana@example.com');
    await user.type(password(), 'otra{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos.');
    expect(email()).toHaveValue('ana@example.com');
  });

  it.each([
    ['45', 'Probá de nuevo en 45 segundos.'],
    ['60', 'Probá de nuevo en 1 minuto.'],
    ['845', 'Probá de nuevo en 15 minutos.'],
  ])('con Retry-After %s dice cuánto esperar', async (seconds, text) => {
    const { user } = await setup('/login', {
      '/auth/login': () =>
        failure(429, 'RATE_LIMITED', 'Demasiados intentos.', [], { 'Retry-After': seconds }),
    });
    await user.type(email(), 'ana@example.com');
    await user.type(password(), 'otra{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(`Demasiados intentos. ${text}`);
  });

  it('no envía dos veces mientras espera', async () => {
    const pending = deferred<Response>();
    const { user, calls } = await setup('/login', { '/auth/login': () => pending.promise });
    await user.type(email(), 'ana@example.com');
    await user.type(password(), 'secreta-123{Enter}{Enter}');
    const button = screen.getByRole('button', { name: 'Entrar' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    expect(calls('/auth/login')).toHaveLength(1);
    await act(async () => pending.resolve(session()));
  });
});

describe('/register', () => {
  it('sirve para el gestor de contraseñas', async () => {
    await setup('/register');
    expect(name()).toHaveAttribute('autocomplete', 'name');
    expect(email()).toHaveAttribute('autocomplete', 'username');
    expect(password()).toHaveAttribute('autocomplete', 'new-password');
    expect(password()).toHaveAccessibleDescription('Al menos 8 caracteres.');
    expect(screen.queryByText(/google/i)).not.toBeInTheDocument();
  });

  it('valida con el esquema compartido', async () => {
    const { user, calls } = await setup('/register');
    await user.type(password(), 'corta{Enter}');
    expect(name()).toHaveAccessibleDescription('Ingresá tu nombre.');
    expect(email()).toHaveAccessibleDescription('Ingresá un email válido.');
    expect(password()).toHaveAccessibleDescription(
      /La contraseña necesita al menos 8 caracteres\./,
    );
    expect(name()).toHaveFocus();
    expect(calls('/auth/register')).toHaveLength(0);
  });

  it('crea la cuenta y entra a los cursos vacíos', async () => {
    const { user, calls } = await setup('/register', { '/auth/register': () => session() });
    await user.type(name(), 'Ana Inventada');
    await user.type(email(), 'ana@example.com');
    await user.type(password(), 'secreta-123{Enter}');
    await screen.findByRole('heading', { name: 'Todavía no tenés cursos' });
    expect(sent(calls('/auth/register')[0]![1])).toEqual({
      name: 'Ana Inventada',
      email: 'ana@example.com',
      password: 'secreta-123',
    });
  });

  it.each([
    [409, 'EMAIL_TAKEN', 'Ya existe una cuenta con ese email.', []],
    [
      400,
      'VALIDATION_ERROR',
      'Ingresá un email válido.',
      [{ path: ['email'], message: 'Ingresá un email válido.' }],
    ],
  ])('un %i del server queda junto a su campo', async (status, code, message, details) => {
    const { user } = await setup('/register', {
      '/auth/register': () => failure(status, code, message, details),
    });
    await user.type(name(), 'Ana');
    await user.type(email(), 'ana@example.com');
    await user.type(password(), 'secreta-123{Enter}');
    await screen.findByText(message);
    expect(email()).toHaveAccessibleDescription(message);
    expect(email()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
