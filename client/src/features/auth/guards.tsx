import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { AppShell } from '../../app/AppShell';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { Skeleton } from '../../core/components/Skeleton';
import { UnsavedProvider } from '../../core/navigation/unsaved';
import { AuthLayout } from './AuthLayout';
import { demoWasOpen, useAuth } from './AuthProvider';
import { CheckEmailPage } from './CheckEmailPage';
import { DemoNotice } from './DemoNotice';
import { hasGoogleScript } from './GoogleSignIn';
import { returnPath } from './returnPath';
import { UserMenu } from './UserMenu';

function Loading() {
  return (
    <p role="status" className="sr-only">
      Cargando…
    </p>
  );
}

function SessionUnavailable({ message }: { message: string }) {
  const { retry } = useAuth();
  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">No pudimos abrir tu sesión</h2>
      <Notice tone="error">{message}</Notice>
      <p className="mt-3 text-sm text-ink-2">Esto no cierra tu sesión.</p>
      <Button className="mt-4 w-full" onClick={retry}>
        Reintentar
      </Button>
    </AuthLayout>
  );
}

function PrivateLoading() {
  return (
    <AppShell>
      <Loading />
      <Skeleton className="mb-6 h-8 w-48" />
      <Skeleton className="h-52" />
    </AppShell>
  );
}

/** Carga de cero la dirección en la que está: la sesión sigue por la cookie. */
function FreshPage() {
  useEffect(() => window.location.reload(), []);
  return <PrivateLoading />;
}

/** Rutas privadas: el encabezado con el menú y la pantalla pedida. */
export function RequireAuth() {
  const { state, preferencesError, dismissPreferencesError } = useAuth();
  const { pathname, search, hash } = useLocation();

  switch (state.status) {
    case 'loading':
      return <PrivateLoading />;
    case 'unavailable':
      return <SessionUnavailable message={state.message} />;
    case 'anonymous':
      return (
        <Navigate
          to="/login"
          replace
          // Si cerró la sesión o terminó una demo, quien entre después arranca en la portada.
          state={state.signedOut || demoWasOpen() ? null : { from: pathname + search + hash }}
        />
      );
    case 'authenticated':
      // Sin verificar el email no hay datos que pedir: el server respondería 403.
      if (!state.user.emailVerified) return <CheckEmailPage email={state.user.email} />;
      // El script de Google, que se baja para ingresar, no se queda donde hay datos de alumnos.
      if (hasGoogleScript()) return <FreshPage />;
      return (
        <UnsavedProvider key={state.user.id}>
          <AppShell
            userMenu={<UserMenu user={state.user} />}
            notice={
              state.user.demoExpiresAt && <DemoNotice expiresAt={state.user.demoExpiresAt} />
            }
          >
            <Outlet />
          </AppShell>
          {preferencesError && (
            <Notice tone="error" floating onDismiss={dismissPreferencesError}>
              No se pudo guardar el cambio. Quedó como estaba. {preferencesError}
            </Notice>
          )}
        </UnsavedProvider>
      );
  }
}

/** Ingreso y registro: con sesión, se va a donde quería ir. */
export function GuestOnly() {
  const { state } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case 'loading':
      return (
        <AuthLayout>
          <Loading />
          <Skeleton className="mb-5 h-7 w-40" />
          <Skeleton className="mb-4 h-11" />
          <Skeleton className="mb-6 h-11" />
          <Skeleton className="h-11" />
        </AuthLayout>
      );
    case 'unavailable':
      return <SessionUnavailable message={state.message} />;
    case 'authenticated':
      // Las páginas que se pedían antes no existen en una demo: se empieza en la portada.
      return (
        <Navigate to={state.user.demoExpiresAt ? '/' : returnPath(location.state)} replace />
      );
    case 'anonymous':
      return <Outlet />;
  }
}
