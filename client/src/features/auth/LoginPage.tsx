import { loginInputSchema } from '@gestora/shared/auth';
import { Link, useLocation } from 'react-router';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { PasswordField } from '../../core/components/PasswordField';
import { TextField } from '../../core/components/TextField';
import { AuthLayout, LINK_CLASS } from './AuthLayout';
import { demoWasOpen, useAuth } from './AuthProvider';
import { DemoButton } from './DemoButton';
import { GoogleSignIn } from './GoogleSignIn';
import { useAuthForm } from './useAuthForm';
import { useTitle } from '../../core/navigation/useTitle';

export function LoginPage() {
  useTitle('Entrá a tu cuenta');
  const { login, state: auth } = useAuth();
  const ended = auth.status === 'anonymous' ? auth.ended : undefined;
  const why =
    ended?.by === 'expiry' ? 'Tu sesión venció.' : 'Cerraste la sesión en otra pestaña.';
  // Si la cerró en otra pestaña y no faltaba guardar nada, no hay nada que avisar.
  // A una demo no se puede volver a entrar: no hay nada que revisar después.
  const notice = demoWasOpen()
    ? 'La demo terminó. Podés probar otra o crear tu cuenta.'
    : ended?.unsaved
      ? `${why} Quedaron notas sin guardar: cuando entres, revisalas y volvé a cargarlas.`
      : ended?.by === 'expiry' && `${why} Entrá de nuevo para seguir.`;
  const { state } = useLocation();
  const { errors, formError, pending, formProps } = useAuthForm(loginInputSchema, login);

  return (
    <AuthLayout>
      <h2 className="mb-5 text-xl font-bold">Entrá a tu cuenta</h2>
      {notice && (
        <div className="mb-5">
          <Notice>{notice}</Notice>
        </div>
      )}
      <form className="flex flex-col gap-4" {...formProps}>
        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email}
        />
        <PasswordField
          id="password"
          name="password"
          label="Contraseña"
          autoComplete="current-password"
          error={errors.password}
        />
        <Link to="/forgot-password" className={`${LINK_CLASS} -mt-3 self-start text-sm`}>
          ¿Olvidaste tu contraseña?
        </Link>
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={pending} className="mt-2">
          Entrar
        </Button>
      </form>
      <GoogleSignIn />
      <DemoButton />
      <p className="mt-3 text-sm">
        ¿No tenés cuenta?{' '}
        <Link
          to="/register"
          state={state}
          className="inline-flex min-h-11 items-center rounded-field px-1 font-semibold text-accent underline"
        >
          Creá una
        </Link>
      </p>
    </AuthLayout>
  );
}
