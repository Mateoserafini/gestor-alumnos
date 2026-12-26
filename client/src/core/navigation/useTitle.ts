import { useEffect } from 'react';

const APP = 'Gestora de Alumnos';

/**
 * El título de la pestaña y lo que anuncia el lector de pantalla al entrar. Nunca con nombres de
 * alumnos: queda en el historial del navegador.
 */
export function useTitle(screen?: string) {
  useEffect(() => {
    document.title = screen ? `${screen} - ${APP}` : APP;
  }, [screen]);
}
