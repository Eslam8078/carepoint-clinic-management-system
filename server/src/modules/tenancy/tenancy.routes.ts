import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, requirePlatformAdmin, requireTenant, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { isValidTimeZone } from '../../utils/timezone.js';
import { User } from '../users/user.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { AuditLog } from '../clinical/clinical.models.js';
import { Clinic, ClinicBranch, ClinicMembership } from './tenancy.models.js';

export const clinicRouter = Router();
export const platformRouter = Router();

const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

/** Public clinic directory used by the sign-up/clinic picker. Exposes only non-sensitive fields of ACTIVE clinics. */
clinicRouter.get('/public', publicLimiter, asyncHandler(async (_req, res) => {
  const data = await Clinic.find({ status: 'active' }).select('name slug timezone').sort({ name: 1 }).limit(200).lean();
  res.json({ data });
}));

/** The signed-in person's active clinic: name, currency and the public About copy the app needs to render money and the About page. */
clinicRouter.get('/current', authenticate, requireTenant, asyncHandler(async (req, res) => {
  const clinic = await Clinic.findOne({ _id: clinicIdOf(req), status: 'active' })
    .select('name slug timezone phone email address settings.currency settings.aboutText settings.aboutTextAr').lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  res.json({ data: clinic });
}));

/**
 * Public About page for one clinic. Only fields a clinic chooses to publish, and only for an ACTIVE clinic.
 * `isSample` tells the app to label the copy as placeholder text until an admin writes the real thing.
 */
clinicRouter.get('/:slug/about', publicLimiter, asyncHandler(async (req, res) => {
  const clinic = await Clinic.findOne({ slug: String(req.params.slug).toLowerCase(), status: 'active' })
    .select('name slug timezone phone email address settings.currency settings.aboutText settings.aboutTextAr').lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  const branches = await ClinicBranch.find({ clinicId: clinic._id, isActive: true }).select('name address phone').sort({ name: 1 }).limit(50).lean();
  const settings = (clinic.settings ?? {}) as { currency?: string; aboutText?: string; aboutTextAr?: string };
  res.json({ data: {
    name: clinic.name, slug: clinic.slug, timezone: clinic.timezone,
    phone: clinic.phone, email: clinic.email, address: clinic.address,
    currency: settings.currency ?? 'EGP',
    aboutText: settings.aboutText ?? '', aboutTextAr: settings.aboutTextAr ?? '',
    isSample: !settings.aboutText && !settings.aboutTextAr,
    branches: branches.map((b) => ({ name: b.name, address: b.address, phone: b.phone })),
  } });
}));

/** The caller's own memberships (never anybody else's). */
clinicRouter.get('/mine', authenticate, asyncHandler(async (req, res) => {
  const memberships = await ClinicMembership.find({ userId: req.auth!.userId }).populate('clinicId', 'name slug timezone status').lean();
  res.json({ data: memberships.filter((m: any) => m.clinicId).map((m: any) => ({ membershipId: String(m._id), clinicId: String(m.clinicId._id), clinicName: m.clinicId.name, slug: m.clinicId.slug, timezone: m.clinicId.timezone, clinicStatus: m.clinicId.status, role: m.role, status: m.status })) });
}));

/** A signed-in person registers as a PATIENT of a clinic. Role is fixed server-side; nothing in the body can change it. */
clinicRouter.post('/:clinicId/join', authenticate, asyncHandler(async (req, res) => {
  z.object({}).strict().parse(req.body ?? {});
  if (!mongoose.isValidObjectId(req.params.clinicId)) throw new HttpError(400, 'Invalid clinic identifier');
  const clinic = await Clinic.findOne({ _id: req.params.clinicId, status: 'active' }).select('_id name').lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  const existing = await ClinicMembership.findOne({ userId: req.auth!.userId, clinicId: clinic._id }).lean();
  if (existing) throw new HttpError(409, 'You already have a membership at this clinic');
  const membership = await ClinicMembership.create({ userId: req.auth!.userId, clinicId: clinic._id, role: 'patient', status: 'active' });
  await AuditLog.create({ clinicId: clinic._id, actorId: req.auth!.userId, action: 'patient_joined_clinic', resource: 'clinic_membership', resourceId: String(membership._id), patientId: req.auth!.userId, ipAddress: req.ip });
  res.status(201).json({ data: { membershipId: String(membership._id), clinicId: String(clinic._id), role: 'patient' } });
}));

// ---------------- Platform administration (no implicit clinical access) ----------------
platformRouter.use(authenticate, requirePlatformAdmin);

const clinicCreate = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/),
  timezone: z.string().refine(isValidTimeZone, 'timezone must be a valid IANA identifier').default('Africa/Cairo'),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  admin: z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().email().max(254), password: z.string().min(12).max(128) }).strict(),
}).strict();

platformRouter.post('/clinics', asyncHandler(async (req, res) => {
  const input = clinicCreate.parse(req.body);
  if (await User.exists({ email: input.admin.email.toLowerCase() })) throw new HttpError(409, 'An account with this administrator email already exists');
  const session = await mongoose.startSession();
  try {
    let out: unknown;
    await session.withTransaction(async () => {
      const [clinic] = await Clinic.create([{ name: input.name, slug: input.slug, timezone: input.timezone, phone: input.phone, address: input.address }], { session });
      const [admin] = await User.create([{ fullName: input.admin.fullName, email: input.admin.email.toLowerCase(), passwordHash: await bcrypt.hash(input.admin.password, 12), role: 'admin' }], { session });
      await ClinicMembership.create([{ userId: admin._id, clinicId: clinic._id, role: 'clinic_admin' }], { session });
      await AuditLog.create([{ clinicId: clinic._id, actorId: req.auth!.userId, action: 'platform_clinic_created', resource: 'clinic', resourceId: String(clinic._id), ipAddress: req.ip }], { session });
      out = { id: String(clinic._id), name: clinic.name, slug: clinic.slug, timezone: clinic.timezone, adminUserId: String(admin._id) };
    });
    res.status(201).json({ data: out });
  } finally { await session.endSession(); }
}));

platformRouter.get('/clinics', asyncHandler(async (_req, res) => {
  res.json({ data: await Clinic.find().sort({ createdAt: -1 }).limit(500).lean() });
}));

platformRouter.patch('/clinics/:id', asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['active', 'suspended']).optional(), name: z.string().trim().min(2).max(120).optional(), timezone: z.string().refine(isValidTimeZone).optional() }).strict().parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid clinic identifier');
  const clinic = await Clinic.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  await AuditLog.create({ clinicId: clinic._id, actorId: req.auth!.userId, action: 'platform_clinic_updated', resource: 'clinic', resourceId: String(clinic._id), details: { changedFields: Object.keys(input) }, ipAddress: req.ip });
  res.json({ data: clinic });
}));

/** Attach an EXISTING account (for example a doctor who already works elsewhere) to a clinic. Platform-controlled and audited in the clinic's trail. */
platformRouter.post('/clinics/:id/members', asyncHandler(async (req, res) => {
  const input = z.object({ email: z.string().trim().email(), role: z.enum(['doctor', 'clinic_admin']) }).strict().parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid clinic identifier');
  const clinic = await Clinic.findById(req.params.id).select('_id').lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  const user = await User.findOne({ email: input.email.toLowerCase(), isActive: true }).select('_id').lean();
  if (!user) throw new HttpError(404, 'No active account with this email');
  if (input.role === 'doctor' && !(await Doctor.exists({ userId: user._id }))) throw new HttpError(409, 'This account has no doctor profile');
  const membership = await ClinicMembership.create({ userId: user._id, clinicId: clinic._id, role: input.role });
  await AuditLog.create({ clinicId: clinic._id, actorId: req.auth!.userId, action: 'platform_member_attached', resource: 'clinic_membership', resourceId: String(membership._id), details: { role: input.role }, ipAddress: req.ip });
  res.status(201).json({ data: { membershipId: String(membership._id) } });
}));
