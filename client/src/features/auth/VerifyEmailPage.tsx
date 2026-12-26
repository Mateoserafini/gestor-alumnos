import { verifyEmailInputSchema } from '@gestora/shared/auth';
import { useState } from 'react';
import { Link } from 'react-router';
import { ApiRequestError } from '../../core/api/client';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { PasswordField } from '../../core/components/PasswordField';
import { useTitle } from '../../core/navigation/useTitle';
import { AuthLayout, LINK_CLASS } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { useAuthForm } from './useAuthForm';
import { useLinkToken } from './useLinkToken';

const formSchema = verifyEmailInputSchema.pick({ password: true });

const BAD_LINK = 'El link de verificación no es válido o venció. Pedí uno nuevo.';

/**
 * A donde lleva el link del mail: anda con o sin sesión. Al abrirlo no manda nada: verificar pide la
 * contraseña de la cuenta.
 */
export function VerifyEmailPage() {
  useTitle('Verificá tu email');
  const { client, state } = useAuth();
  const token = useLinkToken();
  const [done, setDone] = useState(false);
  const [badLink, setBadLink] = useState(token ? undefined : BAD_LINK);
  const { errors, formError, pending, formProps } = useAuthForm(
    formSchema,
    async ({ password }) => {
      try {
        await client.signIn('/auth/verify-email', { token, password });
        setDone(true);
      } catch (error) {
        if (!(error instanceof ApiRequestError) || error.code !== 'INVALID_TOKEN') throw error;
        setBadLink(error.message);
      }
    },
  );

  const user = state.status === 'authenticated' ? state.user : null;
  // Abrir dos veces el link no es un error si la cuenta de esta sesión ya quedó verificada.
  const already = !done && token && badLink && user?.emailVerified;
  const asking = !done && !badLink;

  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">Verificá tu email</h2>
      {done && <Notice tone="success">Tu email quedó verificado.</Notice>}
      {already && <Notice tone="success">Tu email ya está verificado.</Notice>}
      {!done && !already && badLink && <Notice tone="error">{badLink}</Notice>}
      {asking && (
        <>
          <p className="mb-4 text-ink-2">
            Para confirmar que sos vos, escribí la contraseña que elegiste al crear la cuenta.
          </p>
          <form className="flex flex-col gap-4" {...formProps}>
            <PasswordField
              id="password"
              name="password"
              label="Contraseña"
              autoComplete="current-password"
              error={errors.password}
            />
            {formError && <Notice tone="error">{formError}</Notice>}
            <Button type="submit" loading={pending} className="mt-2">
              Verificar mi email
            </Button>
          </form>
          <Link to="/forgot-password" className={`${LINK_CLASS} mt-3 text-sm`}>
            No creé esta cuenta u olvidé la contraseña
          </Link>
          <p className="text-sm text-muted">
            Si no creaste la cuenta, sin su contraseña no se activa: podés cerrar esta página.
          </p>
        </>
      )}
      {!asking && state.status !== 'loading' && (
        <Link to={user ? '/' : '/login'} className={`${LINK_CLASS} mt-3`}>
          {!user
            ? 'Entrá a tu cuenta'
            : !done && !user.emailVerified
              ? 'Pedir un link nuevo'
              : 'Ir a tus cursos'}
        </Link>
      )}
    </AuthLayout>
  );
}
