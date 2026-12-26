import { forgotPasswordInputSchema, type ForgotPasswordInput } from '@gestora/shared/auth';
import { useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { TextField } from '../../core/components/TextField';
import { useTitle } from '../../core/navigation/useTitle';
import { AuthLayout, LINK_CLASS } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { useAuthConfig } from './useAuthConfig';
import { useAuthForm } from './useAuthForm';

export function ForgotPasswordPage() {
  useTitle('Recuperá tu contraseña');
  const { client } = useAuth();
  const available = useAuthConfig().data?.passwordReset ?? true;
  const [sent, setSent] = useState(false);
  const { errors, formError, pending, formProps } = useAuthForm(
    forgotPasswordInputSchema,
    async (input: ForgotPasswordInput) => {
      await client.request('/auth/forgot-password', z.undefined(), {
        method: 'POST',
        body: input,
      });
      setSent(true);
    },
  );

  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">Recuperá tu contraseña</h2>
      {!available ? (
        <Notice>La recuperación de contraseña todavía no está disponible.</Notice>
      ) : sent ? (
        <Notice tone="success">
          Si existe una cuenta con ese email, te mandamos un link. Vence en 30 minutos.
        </Notice>
      ) : (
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
          {formError && <Notice tone="error">{formError}</Notice>}
          <Button type="submit" loading={pending} className="mt-2">
            Mandarme el link
          </Button>
        </form>
      )}
      <Link to="/login" className={`${LINK_CLASS} mt-3 text-sm`}>
        Volver al ingreso
      </Link>
    </AuthLayout>
  );
}
