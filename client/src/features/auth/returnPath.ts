const HOME = '/';

/**
 * A dónde volver después de entrar, según el estado de la navegación. Solo rutas internas: nada de
 * otro origen ni de vuelta a las pantallas de ingreso.
 */
export function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null | undefined)?.from;
  if (typeof from !== 'string' || !from.startsWith('/')) return HOME;
  const { origin } = window.location;
  const url = new URL(from, origin);
  const { pathname } = url;
  // Un camino que empieza con // el navegador lo lee como otro sitio.
  if (url.origin !== origin || pathname.startsWith('//')) return HOME;
  if (pathname === '/login' || pathname === '/register') return HOME;
  return pathname + url.search + url.hash;
}
