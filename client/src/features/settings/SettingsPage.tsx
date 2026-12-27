import { updateMeInputSchema, type PublicUser } from '@gestora/shared/auth';
import { Check, LogOut, Moon, Sun } from 'lucide-react';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Card } from '../../core/components/Card';
import { ConfirmDialog } from '../../core/components/ConfirmDialog';
import { Notice } from '../../core/components/Notice';
import { TextField } from '../../core/components/TextField';
import { ACCENT_COLORS, DEFAULT_ACCENT_SEED } from '../../core/design/accentColors';
import { useConfirmLeave, useUnsaved } from '../../core/navigation/unsaved';
import { useTitle } from '../../core/navigation/useTitle';
import { useAuth } from '../auth/AuthProvider';
import { useAuthForm } from '../auth/useAuthForm';
import { BackLink } from '../courses/BackLink';

const THEME_CHOICES = [
  { value: 'light', label: 'Claro', Icon: Sun },
  { value: 'dark', label: 'Oscuro', Icon: Moon },
] as const;

const NAME_FORM = updateMeInputSchema.pick({ name: true }).required();

export function SettingsPage() {
  useTitle('Preferencias');
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  const demo = state.user.demoExpiresAt !== undefined;

  return (
    <>
      <BackLink to="/">Tus cursos</BackLink>
      <h2 className="mb-6 text-2xl font-bold">Preferencias</h2>
      <div className="flex max-w-2xl flex-col gap-4">
        <Appearance user={state.user} />
        <Account user={state.user} />
        {/* Una demo vive en un solo navegador: cerrar en todos es perderla. */}
        {!demo && <Sessions />}
      </div>
    </>
  );
}

/** Se ve en el acto y se guarda solo; si falla, el aviso lo pone `RequireAuth`. */
function Appearance({ user }: { user: PublicUser }) {
  const { savePreferences } = useAuth();
  const themeGroup = useId();
  const colorGroup = useId();
  const accent = user.accentColor?.toLowerCase() ?? null;

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-6">
      <h3 className="text-xl font-bold">Apariencia</h3>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Tema</legend>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {THEME_CHOICES.map(({ value, label, Icon }) => (
            <Choice
              key={value}
              group={themeGroup}
              checked={user.theme === value}
              onChoose={() => savePreferences({ theme: value })}
              sample={<Icon aria-hidden className="size-5 shrink-0" />}
            >
              {label}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Color principal</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ACCENT_COLORS.map(({ name, value }) => (
            <Choice
              key={name}
              group={colorGroup}
              checked={accent === value}
              onChoose={() => savePreferences({ accentColor: value })}
              sample={
                // `data-theme` vuelve a calcular los tokens acá adentro, con esta semilla.
                <span
                  aria-hidden
                  data-theme={user.theme}
                  style={{ '--accent-seed': value ?? DEFAULT_ACCENT_SEED } as CSSProperties}
                  className="size-6 shrink-0 rounded-full bg-accent"
                />
              }
            >
              {name}
              {value === null && (
                <span className="block text-xs font-normal text-muted">El de la app</span>
              )}
            </Choice>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-muted">
        Se guarda solo, en tu cuenta. Los colores de tus cursos y de las notas no cambian.
      </p>
    </Card>
  );
}

const SLOW_DEVICES = 'Los otros dispositivos pueden tardar hasta 15 minutos en cerrarse.';

function Sessions() {
  const { logoutEverywhere } = useAuth();
  const confirmLeave = useConfirmLeave();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function closeAll() {
    setError(undefined);
    setPending(true);
    try {
      await logoutEverywhere();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
      return false;
    }
  }

  return (
    <Card className="flex flex-col items-start gap-4 p-4 sm:p-6">
      <h3 className="text-xl font-bold">Sesiones</h3>
      <p className="text-ink-2">
        Cerrá tu sesión en este equipo y en todos los demás donde hayas entrado. {SLOW_DEVICES}
      </p>
      {error && (
        <Notice tone="error">No pudimos confirmar que se cerraran las sesiones. {error}</Notice>
      )}
      <Button
        variant="secondary"
        icon={LogOut}
        loading={pending}
        className="max-w-full whitespace-normal!"
        onClick={() => setAsking(true)}
      >
        Cerrar sesión en todos los dispositivos
      </Button>
      <ConfirmDialog
        open={asking}
        title="¿Cerrar sesión en todos los dispositivos?"
        description={`Vas a tener que entrar de nuevo. ${SLOW_DEVICES}`}
        confirmLabel="Cerrar en todos"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          confirmLeave(closeAll);
        }}
      />
    </Card>
  );
}

/** Un radio nativo dibujado como ficha, con su nombre a la vista. */
function Choice({
  group,
  checked,
  onChoose,
  sample,
  children,
}: {
  group: string;
  checked: boolean;
  onChoose: () => void;
  sample: ReactNode;
  children: ReactNode;
}) {
  return (
    <label
      className={`relative flex min-h-14 min-w-0 cursor-pointer items-center gap-2 rounded-field border-2 px-3 py-1.5 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
        checked ? 'border-accent bg-accent-soft' : 'border-rule hovered:bg-paper-3'
      }`}
    >
      <input type="radio" name={group} checked={checked} onChange={onChoose} className="sr-only" />
      {sample}
      <span className="min-w-0 flex-1 leading-tight">{children}</span>
      {checked && <Check aria-hidden className="size-4 shrink-0" />}
    </label>
  );
}

function Account({ user }: { user: PublicUser }) {
  const { saveName } = useAuth();
  /** Nulo: sin tocar, se ve el de la cuenta (aunque cambie en otra pestaña). */
  const [draft, setDraft] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { errors, formError, pending, formProps } = useAuthForm(NAME_FORM, async ({ name }) => {
    await saveName(name);
    setDraft(null);
    setDone(true);
  });
  useUnsaved({ when: draft !== null && draft.trim() !== user.name });

  return (
    <Card className="p-4 sm:p-6">
      <h3 className="mb-4 text-xl font-bold">Tu cuenta</h3>
      <form {...formProps} className="flex flex-col items-start gap-4">
        <div className="w-full sm:max-w-sm">
          <TextField
            label="Nombre"
            name="name"
            autoComplete="name"
            value={draft ?? user.name}
            readOnly={pending}
            error={errors.name}
            onChange={(event) => {
              setDraft(event.target.value);
              setDone(false);
            }}
          />
        </div>
        {/* El de una demo es inventado y no recibe nada. */}
        {!user.demoExpiresAt && (
          <div className="min-w-0">
            <p className="text-sm font-semibold">Email</p>
            <p className="break-all text-ink-2">{user.email}</p>
          </div>
        )}
        {formError && <Notice tone="error">{formError}</Notice>}
        {done && (
          <Notice tone="success" onDismiss={() => setDone(false)}>
            Tu nombre se guardó.
          </Notice>
        )}
        <Button type="submit" loading={pending}>
          Guardar
        </Button>
      </form>
    </Card>
  );
}
