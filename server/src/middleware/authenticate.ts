import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { User } from '../modules/users/user.model.js';

declare global {
  namespace Express {
    interface Request { auth?: { userId: string; role: 'admin' | 'doctor' | 'patient' } }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Authentication required');
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string' || !['admin', 'doctor', 'patient'].includes(String(payload.role))) {
      throw new HttpError(401, 'Invalid access token');
    }
    const user = await User.findById(payload.sub).select('_id role isActive tokenVersion');
    if (!user || !user.isActive || user.role !== payload.role || Number(payload.ver ?? 0) !== (user.tokenVersion ?? 0)) throw new HttpError(401, 'Account is unavailable');
    req.auth = { userId: String(user._id), role: user.role as 'admin' | 'doctor' | 'patient' };
    next();
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(401, 'Invalid or expired access token'));
  }
}

export function authorize(...roles: Array<'admin' | 'doctor' | 'patient'>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new HttpError(401, 'Authentication required'));
    if (!roles.includes(req.auth.role)) return next(new HttpError(403, 'You do not have permission to perform this action'));
    next();
  };
}
