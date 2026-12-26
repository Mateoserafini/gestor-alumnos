import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { ApiRequestError } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { Notice } from '../../core/components/Notice';
import { useTitle } from '../../core/navigation/useTitle';
import { AuthLayout, LINK_CLASS } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { useLinkToken } from './useLinkToken';

type Result =
  | { status: 'pending' }
  | { status: 'done' }
  | { status: 'failed'; message: string; invalid: boolean };

const BAD_LINK: Result = {
  status: 'failed',
  message: 'El link de verificación no es válido o venció. Pedí uno nuevo.',
  invalid: true,
};

/** A donde lleva el link del mail: anda con o sin sesión. */
export function VerifyEmailPage() {
  useTitle('Verificá tu email');
  const { client, state } = useAuth();
  const token = useLinkToken();
  const [result, setResult] = useState<Result>(token ? { status: 'pending' } : BAD_LINK);
  // El token sirve una vez: se manda una sola aunque el efecto se repita.
  const sent = useRef(false);
  const reread = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    client
      .request('/auth/verify-email', z.undefined(), { method: 'POST', body: { token } })
      .then(
        () => setResult({ status: 'done' }),
        (error: unknown) =>
          setResult({
            status: 'failed',
            message: errorMessage(error),
            invalid: error instanceof ApiRequestError && error.code === 'INVALID_TOKEN',
          }),
      );
  }, [client, token]);

  const user = state.status === 'authenticated' ? state.user : null;
  // Con la sesión abierta se relee la cuenta, que todavía figura sin verificar.
  const stale = result.status === 'done' && user?.emailVerified === false;
  useEffect(() => {
    if (!stale || reread.current) return;
    reread.current = true;
    client.refresh().catch(() => {});
  }, [client, stale]);

  // Abrir dos veces el link no es un error si la cuenta ya quedó verificada.
  const already = result.status === 'failed' && result.invalid && user?.emailVerified;

  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">Verificá tu email</h2>
      {result.status === 'pending' && <p role="status">Verificando…</p>}
      {result.status === 'done' && <Notice tone="success">Tu email quedó verificado.</Notice>}
      {result.status === 'failed' &&
        (already ? (
          <Notice tone="success">Tu email ya está verificado.</Notice>
        ) : (
          <Notice tone="error">{result.message}</Notice>
        ))}
      {result.status !== 'pending' && state.status !== 'loading' && (
        <Link to={user ? '/' : '/login'} className={`${LINK_CLASS} mt-3`}>
          {!user
            ? 'Entrá a tu cuenta'
            : result.status === 'failed' && !user.emailVerified
              ? 'Pedir un link nuevo'
              : 'Ir a tus cursos'}
        </Link>
      )}
    </AuthLayout>
  );
}
