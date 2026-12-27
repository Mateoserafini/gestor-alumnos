import { Trash2, TriangleAlert } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { errorMessage } from '../api/errorMessage';
import { sameText } from '../text/sameText';
import { Button } from './Button';
import { Notice } from './Notice';
import { TextField } from './TextField';

type DeleteDialogProps = {
  title: string;
  /** Qué hay que escribir (p. ej. "el apellido") y cuál es. */
  what: string;
  expected: string;
  /** En `false` todavía no se sabe todo lo que se pierde: no se puede confirmar. */
  ready?: boolean;
  /** Si falla lanza el error; si sale bien, quien lo usa lo desmonta. */
  onDelete: () => Promise<void>;
  onCancel: () => void;
  /** Lo que se pierde. */
  children: ReactNode;
};

/**
 * La confirmación de lo que no se puede deshacer: hay que escribir un texto para que el botón se
 * habilite, así no alcanza con un clic ni una tecla. Se monta para preguntar y empieza vacío.
 */
export function DeleteDialog({
  title,
  what,
  expected,
  ready = true,
  onDelete,
  onCancel,
  children,
}: DeleteDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const matches = ready && sameText(typed, expected);

  // `layout`: se cierra con el nodo todavía en la página, y el navegador devuelve el foco.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    field.current?.focus();
    return () => dialog.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matches || pending) return;
    setPending(true);
    setError(undefined);
    try {
      await onDelete();
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  // Ya pedido, no hay qué cancelar: se queda hasta saber cómo salió.
  const cancel = () => {
    if (!pending) onCancel();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // El navegador puede cerrarlo igual (segundo Esc).
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (pending) event.currentTarget.showModal();
        else onCancel();
      }}
      // El formulario ocupa toda la caja: un clic en el diálogo mismo es afuera.
      onClick={(event) => event.target === event.currentTarget && cancel()}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-card border-2 border-fail bg-sheet text-ink shadow-pop backdrop:bg-(--scrim)"
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4 p-6 wrap-anywhere">
        <h2 id={titleId} className="flex items-start gap-2 text-xl font-bold">
          <TriangleAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-fail" />
          {title}
        </h2>
        <div id={descriptionId} className="flex flex-col gap-2 text-ink-2">
          {children}
          <p className="font-semibold text-fail">No se puede deshacer.</p>
        </div>
        <TextField
          ref={field}
          label={`Para confirmar, escribí ${what}: ${expected}`}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly={pending}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" variant="danger" icon={Trash2} disabled={!matches} loading={pending}>
            Eliminar para siempre
          </Button>
        </div>
      </form>
    </dialog>
  );
}
