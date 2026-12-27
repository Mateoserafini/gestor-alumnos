export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Lo único que se dice de un error del server: nada de lo que pasó adentro. */
export const INTERNAL_ERROR_MESSAGE =
  'Algo falló de nuestro lado. Esperá un momento y probá de nuevo.';

export class UnauthorizedError extends AppError {
  constructor(message = 'Iniciá sesión para continuar.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso no encontrado.') {
    super(404, 'NOT_FOUND', message);
  }
}
