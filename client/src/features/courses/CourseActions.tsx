import { Archive, EllipsisVertical, Pencil } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../core/components/Button';

/** Menú de la carpeta: va al lado del enlace y usa sus colores. */
export function CourseActions({
  name,
  onEdit,
  onArchive,
}: {
  name: string;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  // El foco vuelve al botón antes de actuar: ahí regresa al cerrar el panel o el diálogo.
  const choose = (action: () => void) => () => {
    setOpen(false);
    trigger.current?.focus();
    action();
  };

  return (
    <div
      ref={root}
      className="absolute right-2 bottom-2"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`Acciones de ${name}`}
        title="Editar o archivar"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="course-face flex size-11 items-center justify-center rounded-field hovered:brightness-92 aria-expanded:brightness-92"
      >
        <EllipsisVertical aria-hidden className="size-5" />
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 bottom-full z-10 mb-1 flex w-44 flex-col rounded-card bg-sheet p-1 text-ink shadow-pop"
        >
          <Button variant="quiet" icon={Pencil} className="justify-start!" onClick={choose(onEdit)}>
            Editar
          </Button>
          <Button
            variant="quiet"
            icon={Archive}
            className="justify-start!"
            onClick={choose(onArchive)}
          >
            Archivar
          </Button>
        </div>
      )}
    </div>
  );
}
