import { X } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './IconButton';

type SidePanelProps = {
  title: string;
  description?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * Formulario al lado de la lista en notebook y a pantalla completa en el teléfono. No es modal:
 * la lista se sigue usando. Al pasar a otro registro montalo con otra `key`.
 */
export function SidePanel({ title, description, onClose, footer, children }: SidePanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Se toma al primer render, antes de que el foco entre al panel.
  const [opener] = useState(() => document.activeElement);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const panel = ref.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Un diálogo abierto se cierra solo, sin llevarse el panel.
      if (event.target instanceof Element && event.target.closest('dialog')) return;
      // Sin esto, el mismo Esc cierra en el navegador el diálogo que `close` llegue a abrir.
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-side-panel
      className="fixed inset-0 z-40 flex flex-col bg-sheet -outline-offset-2 focus-visible:outline-edge lg:left-auto lg:w-(--panel-width) lg:shadow-pop"
    >
      <div className="flex items-start justify-between gap-3 border-b border-rule px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          {description && <p className="text-sm text-muted">{description}</p>}
        </div>
        <IconButton label="Cerrar" icon={X} onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      {footer && <div className="flex gap-2 border-t border-rule px-4 py-3 sm:px-5">{footer}</div>}
    </div>
  );
}

/** Lista con su panel: en notebook la página le deja lugar; debajo de lg la lista se oculta. */
export function WithSidePanel({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <>
      <div data-behind-panel className="min-w-0">
        {children}
      </div>
      {panel}
    </>
  );
}
