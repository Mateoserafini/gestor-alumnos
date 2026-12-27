import type { ApiError } from '@gestora/shared/api';
import type { ErrorRequestHandler, Response } from 'express';
import { AppError, INTERNAL_ERROR_MESSAGE, NotFoundError } from '../errors/app-error';
import { logError } from '../errors/log-error';

function send(
  res: Response,
  status: number,
  code: string,
  message: string,
  details: unknown[] = [],
): void {
  const body: ApiError = { error: { code, message, details } };
  res.status(status).json(body);
}

/** Status y tipo de un error del parser del cuerpo (`http-errors` marca `expose` en los 4xx). */
function bodyParserError(err: unknown): { status: number; type?: unknown } | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const { status, expose, type } = err as Record<string, unknown>;
  return expose === true && typeof status === 'number' && status >= 400 && status < 500
    ? { status, type }
    : undefined;
}

/** El router no pudo decodificar un parámetro de la ruta (`%` mal formado): es un id que no existe. */
const isBadPathParam = (err: unknown) =>
  err instanceof URIError && (err as { status?: unknown }).status === 400;

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // Con la respuesta ya empezada no se puede escribir otra: Express corta la conexión.
  if (res.headersSent) {
    next(err);
    return;
  }
  const known = isBadPathParam(err) ? new NotFoundError() : err;
  if (known instanceof AppError) {
    send(res, known.status, known.code, known.message, known.details);
    return;
  }
  const parser = bodyParserError(err);
  if (parser?.type === 'entity.parse.failed') {
    send(res, 400, 'INVALID_JSON', 'El cuerpo no es JSON válido.');
    return;
  }
  if (parser?.type === 'entity.too.large') {
    send(res, 413, 'PAYLOAD_TOO_LARGE', 'El cuerpo supera el tamaño permitido.');
    return;
  }
  if (parser) {
    send(res, parser.status, 'VALIDATION_ERROR', 'No se pudo leer el cuerpo del pedido.');
    return;
  }
  logError('http.unhandled_error', err);
  send(res, 500, 'INTERNAL_ERROR', INTERNAL_ERROR_MESSAGE);
};
