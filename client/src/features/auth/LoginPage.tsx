import { loginInputSchema } from '@gestora/shared/auth';
import { Link, useLocation } from 'react-router';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { PasswordField } from '../../core/components/PasswordField';
import { TextField } from '../../core/components/TextField';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { useAuthForm } from './useAuthForm';
import { useTitle } from '../../core/navigation/useTitle';

export function LoginPage() {
  useTitle('Entrá a tu cuenta');
  const { login, state: auth } = useAuth();
  const expired = auth.status === 'anonymous' ? auth.expired : undefined;
  const { state } = useLocation();
  const { errors, formError, pending, formProps } = useAuthForm(loginInputSchema, login);

  return (
    <AuthLayout>
      <h2 className="mb-5 text-xl font-bold">Entrá a tu cuenta</h2>
      {expired && (
        <div className="mb-5">
          <Notice>
            {expired.unsaved
              ? 'Tu sesión venció. Quedaron notas sin guardar: cuando entres, revisalas y volvé a cargarlas.'
              : 'Tu sesión venció. Entrá de nuevo para seguir.'}
          </Notice>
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
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={pending} className="mt-2">
          Entrar
        </Button>
      </form>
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
