import type { Request, RequestHandler } from 'express';
import { verifyAccessToken } from '../../modules/auth/tokens';
import { UnauthorizedError } from '../errors/app-error';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** `userId` sale solo del access token verificado, nunca del body ni de la query. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new UnauthorizedError();
  try {
    req.userId = await verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError();
  }
  next();
};

export function getUserId(req: Request): string {
  if (!req.userId) throw new UnauthorizedError();
  return req.userId;
}
