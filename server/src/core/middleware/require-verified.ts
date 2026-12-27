import type { RequestHandler } from 'express';
import { getDb } from '../../config/db';
import { findUserById } from '../../modules/auth/auth.repository';
import { AppError, UnauthorizedError } from '../errors/app-error';
import { getUserId } from './require-auth';

/**
 * Va después de `requireAuth`. Se mira la base en cada pedido y no el token: verificar vale en el
 * acto, y una cuenta que ya no está no da acceso.
 */
export const requireVerified: RequestHandler = async (req, res, next) => {
  const user = await findUserById(getDb(), getUserId(req));
  if (!user) throw new UnauthorizedError();
  if (!user.emailVerified) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verificá tu email para continuar.');
  }
  res.locals.demo = user.demoExpiresAt !== null;
  next();
};
