import { PASSWORD_MIN_LENGTH, resetPasswordInputSchema } from '@gestora/shared/auth';
import { useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { PasswordField } from '../../core/components/PasswordField';
import { useTitle } from '../../core/navigation/useTitle';
import { AuthLayout, LINK_CLASS } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { useAuthForm } from './useAuthForm';
import { useLinkToken } from './useLinkToken';

const formSchema = resetPasswordInputSchema.pick({ password: true });

/** A donde lleva el link del mail: anda con o sin sesión. */
export function ResetPasswordPage() {
  useTitle('Elegí una contraseña nueva');
  const { client, state } = useAuth();
  const token = useLinkToken();
  const [done, setDone] = useState(false);
  const { errors, formError, pending, formProps } = useAuthForm(formSchema, async (input) => {
    await client.request('/auth/reset-password', z.undefined(), {
      method: 'POST',
      body: { ...input, token },
    });
    setDone(true);
    // El cambio cerró las sesiones: si la de este navegador era una, que se entere.
    if (state.status === 'authenticated') client.refresh().catch(() => {});
  });

  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">Elegí una contraseña nueva</h2>
      {done ? (
        <Notice tone="success">Tu contraseña se actualizó.</Notice>
      ) : !token ? (
        <Notice tone="error">
          El link para cambiar la contraseña no es válido o venció. Pedí uno nuevo.
        </Notice>
      ) : (
        <form className="flex flex-col gap-4" {...formProps}>
          <PasswordField
            id="password"
            name="password"
            label="Contraseña nueva"
            autoComplete="new-password"
            description={`Al menos ${PASSWORD_MIN_LENGTH} caracteres.`}
            error={errors.password}
          />
          {formError && <Notice tone="error">{formError}</Notice>}
          <Button type="submit" loading={pending} className="mt-2">
            Guardar contraseña
          </Button>
        </form>
      )}
      <div className="mt-3 text-sm">
        {done ? (
          <Link to="/login" className={LINK_CLASS}>
            Entrá a tu cuenta
          </Link>
        ) : (
          <Link to="/forgot-password" className={LINK_CLASS}>
            Pedir otro link
          </Link>
        )}
      </div>
    </AuthLayout>
  );
}
