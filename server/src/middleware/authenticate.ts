import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { User } from '../modules/users/user.model.js';
import { sessionActive } from '../modules/auth/auth.service.js';
import { Clinic, ClinicMembership, type MembershipRole } from '../modules/tenancy/tenancy.models.js';

export type EffectiveRole = 'admin' | 'doctor' | 'patient';

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: EffectiveRole; isPlatformAdmin: boolean; sessionId: string };
      tenant?: { clinicId: string; membershipId: string; membershipRole: MembershipRole; timezone: string };
    }
  }
}

const roleMap: Record<MembershipRole, EffectiveRole> = { clinic_admin: 'admin', doctor: 'doctor', patient: 'patient' };

/** Verifies the access token and loads the global identity. Does NOT grant any clinic access. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Authentication required');
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string' || !mongoose.isValidObjectId(payload.sub)) throw new HttpError(401, 'Invalid access token');
    if (typeof payload.sid !== 'string' || !(await sessionActive(payload.sub, payload.sid))) throw new HttpError(401, 'Session has ended');
    const user = await User.findById(payload.sub).select('_id isActive tokenVersion isPlatformAdmin');
    if (!user || !user.isActive || Number(payload.ver ?? 0) !== (user.tokenVersion ?? 0)) throw new HttpError(401, 'Account is unavailable');
    // role is provisional until a tenant is resolved; it grants nothing by itself.
    req.auth = { userId: String(user._id), role: 'patient', isPlatformAdmin: Boolean(user.isPlatformAdmin), sessionId: payload.sid };
    next();
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(401, 'Invalid or expired access token'));
  }
}

/**
 * Resolves the active clinic from the X-Clinic-Id header and validates it against the user's
 * ACTIVE membership in an ACTIVE clinic. The effective role comes from the membership only.
 * Body and query parameters are never consulted. With exactly one active membership the clinic
 * may be omitted; with several, the header is required.
 */
export async function requireTenant(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.auth) throw new HttpError(401, 'Authentication required');
    const requested = req.header('x-clinic-id');
    let membership;
    if (requested) {
      if (!mongoose.isValidObjectId(requested)) throw new HttpError(400, 'Invalid clinic identifier');
      membership = await ClinicMembership.findOne({ userId: req.auth.userId, clinicId: requested, status: 'active' }).lean();
    } else {
      const all = await ClinicMembership.find({ userId: req.auth.userId, status: 'active' }).limit(2).lean();
      if (all.length > 1) throw new HttpError(400, 'Select a clinic (X-Clinic-Id header is required)');
      membership = all[0];
    }
    // Same response for "no such clinic" and "not a member" so clinic ids cannot be probed.
    if (!membership) throw new HttpError(403, 'You do not have access to this clinic');
    const clinic = await Clinic.findOne({ _id: membership.clinicId, status: 'active' }).select('timezone').lean();
    if (!clinic) throw new HttpError(403, 'You do not have access to this clinic');
    const role = membership.role as MembershipRole;
    req.tenant = { clinicId: String(membership.clinicId), membershipId: String(membership._id), membershipRole: role, timezone: clinic.timezone };
    req.auth.role = roleMap[role];
    next();
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError(403, 'You do not have access to this clinic'));
  }
}

export function authorize(...roles: EffectiveRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new HttpError(401, 'Authentication required'));
    if (!req.tenant) return next(new HttpError(403, 'Clinic context is required'));
    if (!roles.includes(req.auth.role)) return next(new HttpError(403, 'You do not have permission to perform this action'));
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(new HttpError(401, 'Authentication required'));
  if (!req.auth.isPlatformAdmin) return next(new HttpError(403, 'Platform administrator access is required'));
  next();
}

export function clinicIdOf(req: Request): mongoose.Types.ObjectId {
  if (!req.tenant) throw new HttpError(403, 'Clinic context is required');
  return new mongoose.Types.ObjectId(req.tenant.clinicId);
}
