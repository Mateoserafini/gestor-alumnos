import type { ApiError } from '@gestora/shared/api';
import type { ErrorRequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/app-error';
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

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // Con la respuesta ya empezada no se puede escribir otra: Express corta la conexión.
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof AppError) {
    send(res, err.status, err.code, err.message, err.details);
    return;
  }
  if (err instanceof ZodError) {
    send(res, 400, 'VALIDATION_ERROR', err.issues[0]?.message ?? 'Datos inválidos.', err.issues);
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
  send(res, 500, 'INTERNAL_ERROR', 'Error interno del servidor.');
};
