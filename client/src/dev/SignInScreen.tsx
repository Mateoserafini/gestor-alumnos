import { Folder } from 'lucide-react';
import { Button } from '../core/components/Button';
import { Card } from '../core/components/Card';
import { PasswordField } from '../core/components/PasswordField';
import { TextField } from '../core/components/TextField';

export function SignInScreen() {
  return (
    <main className="flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-6 px-4 py-10">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Folder aria-hidden className="size-8 fill-accent-soft text-accent" />
        Gestora de Alumnos
      </h1>
      <Card className="w-full max-w-sm p-6 sm:p-8">
        <h2 className="mb-5 text-xl font-bold">Entrá a tu cuenta</h2>
        <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()}>
          <TextField label="Email" type="email" autoComplete="email" />
          <PasswordField label="Contraseña" autoComplete="current-password" />
          <Button type="submit" className="mt-2">
            Entrar
          </Button>
        </form>
        <p className="mt-3 text-sm">
          ¿No tenés cuenta?{' '}
          <a href="?pantalla=ingreso" className="inline-flex min-h-11 items-center px-1 font-semibold text-accent underline">
            Creá una
          </a>
        </p>
      </Card>
    </main>
  );
}
