import { ApiRequestError, GENERIC_ERROR_MESSAGE } from './client';

function waitText(seconds: number): string {
  if (seconds < 60) return seconds === 1 ? '1 segundo' : `${seconds} segundos`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes > 90) return `${Math.ceil(minutes / 60)} horas`;
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
}

/** Texto para mostrarle a ella, a partir de cualquier error de la API. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) return GENERIC_ERROR_MESSAGE;
  if (error.status === 429 && error.retryAfter) {
    return `Demasiados intentos. Probá de nuevo en ${waitText(error.retryAfter)}.`;
  }
  return error.message;
}
