import { PASSWORD_MIN_LENGTH, registerInputSchema } from '@gestora/shared/auth';
import { Link, useLocation } from 'react-router';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { PasswordField } from '../../core/components/PasswordField';
import { TextField } from '../../core/components/TextField';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { DemoButton } from './DemoButton';
import { GoogleSignIn } from './GoogleSignIn';
import { useAuthConfig } from './useAuthConfig';
import { useAuthForm } from './useAuthForm';
import { useTitle } from '../../core/navigation/useTitle';

export function RegisterPage() {
  useTitle('Creá tu cuenta');
  const { register } = useAuth();
  const { state } = useLocation();
  const available = useAuthConfig().data?.register ?? true;
  const { errors, formError, pending, formProps } = useAuthForm(registerInputSchema, register);

  return (
    <AuthLayout>
      <h2 className="mb-5 text-xl font-bold">Creá tu cuenta</h2>
      {available ? (
        <form className="flex flex-col gap-4" {...formProps}>
          <TextField id="name" name="name" label="Nombre" autoComplete="name" error={errors.name} />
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
            autoComplete="new-password"
            description={`Al menos ${PASSWORD_MIN_LENGTH} caracteres.`}
            error={errors.password}
          />
          {formError && <Notice tone="error">{formError}</Notice>}
          <Button type="submit" loading={pending} className="mt-2">
            Crear cuenta
          </Button>
        </form>
      ) : (
        <Notice>Crear una cuenta con email todavía no está disponible.</Notice>
      )}
      <GoogleSignIn />
      <DemoButton />
      <p className="mt-3 text-sm">
        ¿Ya tenés cuenta?{' '}
        <Link
          to="/login"
          state={state}
          className="inline-flex min-h-11 items-center rounded-field px-1 font-semibold text-accent underline"
        >
          Entrá
        </Link>
      </p>
    </AuthLayout>
  );
}
