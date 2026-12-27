import { focusManager, QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from './client';

/**
 * Datos del server en la app (TanStack Query). Las reglas están solo acá.
 *
 * Reintentos: un 4xx no cambia solo (y contra un 429 no se insiste); sin red o con 5xx, dos veces
 * más. Las escrituras nunca se reintentan. `networkMode: 'always'`: sin conexión el pedido falla y
 * se avisa, en vez de quedar en pausa. Cuando la conexión vuelve se relee (con `networkMode: 'always'`
 * hay que pedirlo).
 *
 * Claves: todo lo de cursos cuelga de `['courses']`.
 *   ['courses', 'list', 'active' | 'archived']
 *   ['courses', 'detail', courseId]
 *   ['courses', 'detail', courseId, ...]   lo que es de ese curso (sus alumnos)
 *
 * Invalidación: toda escritura que cambie algo que un curso muestra (el curso, sus alumnos o sus
 * notas) invalida `courseKeys.all` al terminar, salga bien o mal, y espera a que se vuelva a leer.
 * Las notas se guardan casillero por casillero: la respuesta se escribe en la caché de alumnos y la
 * invalidación solo relee si hubo un fallo (`features/students/gradeSaves`).
 * La caché entera se borra al cerrar la sesión o cambiar de cuenta (`AuthProvider`).
 *
 * Al volver a la pestaña o a la ventana se relee (`focusManager`, abajo): otra pudo cambiar datos.
 * Lo pendiente o fallido de las notas se sigue mostrando encima de lo releído.
 */
export const courseKeys = {
  all: ['courses'] as const,
  list: (archived: boolean) => ['courses', 'list', archived ? 'archived' : 'active'] as const,
  detail: (courseId: string) => ['courses', 'detail', courseId] as const,
  students: (courseId: string) => ['courses', 'detail', courseId, 'students'] as const,
};

// Por defecto solo se mira `visibilitychange`, que no salta al pasar de una ventana a otra.
focusManager.setEventListener((onFocus) => {
  const listener = () => onFocus();
  window.addEventListener('focus', listener);
  window.addEventListener('visibilitychange', listener);
  return () => {
    window.removeEventListener('focus', listener);
    window.removeEventListener('visibilitychange', listener);
  };
});

const MAX_RETRIES = 2;

const isTransient = (error: unknown) =>
  error instanceof ApiRequestError && (error.status === 0 || error.status >= 500);

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        refetchOnReconnect: true,
        retry: (failures, error) => failures < MAX_RETRIES && isTransient(error),
      },
      mutations: { networkMode: 'always', retry: false },
    },
  });
}
