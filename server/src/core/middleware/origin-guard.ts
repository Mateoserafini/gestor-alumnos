import type { RequestHandler } from 'express';
import { AppError } from '../errors/app-error';

/**
 * Rechaza pedidos cuyo Origin no está en la lista: `cors` solo omite las cabeceras, el pedido igual
 * se ejecutaría. Sin Origin (curl, GET del mismo origen) pasa. El origen propio no se deduce de
 * `Host`, que lo escribe el cliente: en producción tiene que estar en CORS_ALLOWED_ORIGINS.
 */
export function rejectForeignOrigins(allowed: readonly string[]): RequestHandler {
  const allowlist = new Set(allowed);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (!origin || allowlist.has(origin)) return next();
    next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Origen no permitido.'));
  };
}
