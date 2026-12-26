/** Envoltorios de las respuestas de la API. */
export interface ApiError {
  error: { code: string; message: string; details: unknown[] };
}

export interface HealthResponse {
  data: { status: 'ok' | 'degraded'; db: 'up' | 'down' };
}
