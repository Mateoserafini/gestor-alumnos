import { useEffect, useRef } from 'react';

/**
 * Si lo que tenía el foco desapareció, lo pasa al contenido: con teclado no se vuelve al principio
 * y el lector de pantalla sigue ahí.
 */
export function rescueFocus() {
  if (document.activeElement !== document.body) return;
  document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
}

/** `rescueFocus` cada vez que `key` cambia; en la primera carga, no. */
export function useRescueFocus(key: string | number | undefined) {
  const previous = useRef(key);
  useEffect(() => {
    const changed = previous.current !== undefined && previous.current !== key;
    previous.current = key;
    if (changed) rescueFocus();
  }, [key]);
}
