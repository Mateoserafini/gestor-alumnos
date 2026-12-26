import type { RequestHandler } from 'express';
import { AppError } from '../errors/app-error';

/** Nada de la API se guarda en caché, salvo que una ruta diga lo contrario. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/**
 * Un cuerpo que no es JSON se rechaza: si se ignorara, un `PATCH` respondería 200 sin cambiar nada.
 * `req.is` es `null` sin cuerpo; el navegador manda `Content-Length: 0` en un POST vacío.
 */
export const requireJson: RequestHandler = (req, _res, next) => {
  if (req.headers['content-length'] !== '0' && req.is('application/json') === false) {
    next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'El cuerpo tiene que ser JSON.'));
    return;
  }
  next();
};
