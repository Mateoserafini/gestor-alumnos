import { useState } from 'react';
import { z } from 'zod';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { useTitle } from '../../core/navigation/useTitle';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './AuthProvider';

type Pending = 'check' | 'resend' | 'logout';
type Result = { tone: 'info' | 'success' | 'error'; text: string };

/** Lo único que ve una cuenta con el email sin verificar. */
export function CheckEmailPage({ email }: { email: string }) {
  useTitle('Revisá tu correo');
  const { client, logout } = useAuth();
  const [pending, setPending] = useState<Pending>();
  const [result, setResult] = useState<Result>();

  async function run(kind: Pending, action: () => Promise<Result | void>) {
    setResult(undefined);
    setPending(kind);
    try {
      setResult((await action()) ?? undefined);
    } catch (error) {
      setResult({ tone: 'error', text: errorMessage(error) });
    } finally {
      setPending(undefined);
    }
  }

  /** Relee la cuenta: si ya se verificó (quizá en otra pestaña), la app se abre sola. */
  const verified = async () => (await client.refresh()).data.user.emailVerified;

  const check = () =>
    run('check', async () => {
      if (await verified()) return;
      return { tone: 'info', text: 'Todavía no verificaste tu email. Abrí el link del mail.' };
    });

  const resend = () =>
    run('resend', async () => {
      if (await verified()) return;
      await client.request('/auth/resend-verification', z.undefined(), { method: 'POST' });
      return { tone: 'success', text: 'Te mandamos un mail nuevo.' };
    });

  return (
    <AuthLayout>
      <h2 className="mb-4 text-xl font-bold">Revisá tu correo</h2>
      <p className="text-ink-2">Te mandamos un link para verificar tu cuenta a</p>
      <p className="my-1 font-bold break-all">{email}</p>
      <p className="text-ink-2">
        Abrilo para empezar; vence en 1 hora. Si no lo ves, mirá en el correo no deseado.
      </p>
      {result && (
        <div className="mt-4">
          <Notice tone={result.tone}>{result.text}</Notice>
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2">
        <Button loading={pending === 'check'} disabled={!!pending} onClick={() => void check()}>
          Ya verifiqué
        </Button>
        <Button
          variant="secondary"
          loading={pending === 'resend'}
          disabled={!!pending}
          onClick={() => void resend()}
        >
          Reenviar mail
        </Button>
        <Button
          variant="quiet"
          loading={pending === 'logout'}
          disabled={!!pending}
          onClick={() => void run('logout', logout)}
        >
          Cerrar sesión
        </Button>
      </div>
    </AuthLayout>
  );
}
