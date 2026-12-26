import type { RequestHandler } from 'express';
import { AppError } from '../errors/app-error';

/**
 * Rechaza pedidos cuyo Origin no está en la lista ni es el propio origen de la API: `cors` solo
 * omite las cabeceras, el pedido igual se ejecutaría. Sin Origin (curl, GET del mismo origen) pasa.
 * El propio origen sale de `req.protocol`, que detrás de Vercel depende de `trust proxy`.
 */
export function rejectForeignOrigins(allowed: readonly string[]): RequestHandler {
  const allowlist = new Set(allowed);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    const self = `${req.protocol}://${req.get('host') ?? ''}`;
    if (!origin || allowlist.has(origin) || origin === self) return next();
    next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Origen no permitido.'));
  };
}
