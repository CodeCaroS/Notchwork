import type { Request, Response, NextFunction } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { auth, type AuthSession } from '../server/auth.ts';

export interface AuthRequest extends Request {
  user?: AuthSession['user'];
}

/** Rejects requests without a valid session cookie. */
export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = session.user;
    next();
  } catch (error) {
    console.error('Session check failed:', error);
    res.status(401).json({ error: 'Unauthorized' });
  }
};
