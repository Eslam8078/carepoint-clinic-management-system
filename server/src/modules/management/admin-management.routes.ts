import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { Clinic, ClinicBranch, ClinicMembership } from '../tenancy/tenancy.models.js';
import { isValidTimeZone } from '../../utils/timezone.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { User } from '../users/user.model.js';
import { phoneSchema } from '../auth/auth.schemas.js';
import { Doctor } from '../doctors/doctor.model.js';
import { Specialty } from '../specialties/specialty.model.js';
import { Appointment } from '../appointments/appointment.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { canAdminTransition, canCheckIn, canMarkNoShow, type AppointmentStatus } from '../appointments/appointment-status.js';
import { notifyAppointmentParties } from '../notifications/notification.service.js';
import { AuditLog } from '../clinical/clinical.models.js';
import { IntakeQuestion } from '../intake/intake.model.js';
import { closePatientAccount } from '../auth/auth.service.js';
import { PasswordReset } from '../auth/session.model.js';
import { env } from '../../config/env.js';
import { mailStatus, sendMail } from '../auth/mailer.js';

export const managementRouter = Router();
managementRouter.use(authenticate, requireTenant, authorize('admin'));

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), search: z.string().trim().max(100).optional() });
const doctorCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(100), email: z.string().trim().email().max(254), password: z.string().min(12).max(128), phone: phoneSchema.optional(),
  specialtyIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1), bio: z.string().trim().max(2000).optional(),
  consultationDurationMinutes: z.number().int().min(10).max(180).default(30), consultationFee: z.number().min(0).max(1000000).optional(),
});
const specialtySchema = z.object({ name: z.string().trim().min(2).max(100), nameAr: z.string().trim().max(100).optional(), description: z.string().trim().max(1000).optional(), descriptionAr: z.string().trim().max(1000).optional(), isActive: z.boolean().optional() });

managementRouter.get('/patients', asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const clinicId = clinicIdOf(req);
  const memberIds = await ClinicMembership.find({ clinicId, role: 'patient' }).distinct('userId');
  const filter: Record<string, unknown> = { _id: { $in: memberIds } };
  if (q.search) filter.$or = [{ fullName: { $regex: escapeRegex(q.search), $options: 'i' } }, { email: { $regex: escapeRegex(q.search), $options: 'i' } }, { phone: { $regex: escapeRegex(q.search), $options: 'i' } }];
  const [data, total] = await Promise.all([User.find(filter).select('fullName email phone isActive preferredLanguage createdAt').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), User.countDocuments(filter)]);
  res.json({ data, meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
}));
/** Clinic admins suspend/reactivate a patient's MEMBERSHIP in their own clinic; they cannot disable the global account. */
managementRouter.patch('/patients/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ isActive: z.boolean() }).strict().parse(req.body);
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid patient identifier');
  const session = await mongoose.startSession();
  try {
    let patient: unknown = null;
    await session.withTransaction(async () => {
      const membership = await ClinicMembership.findOneAndUpdate({ userId: req.params.id, clinicId, role: 'patient' }, { $set: { status: input.isActive ? 'active' : 'suspended' } }, { new: true, session });
      if (!membership) throw new HttpError(404, 'Patient not found');
      await AuditLog.create([{ clinicId, actorId: req.auth!.userId, action: input.isActive ? 'patient_membership_activated' : 'patient_membership_suspended', resource: 'clinic_membership', resourceId: String(membership._id), patientId: membership.userId, details: { isActive: input.isActive }, ipAddress: req.ip }], { session });
      patient = { _id: membership.userId, isActive: input.isActive };
    });
    res.json({ data: patient });
  } finally { await session.endSession(); }
}));

managementRouter.get('/doctors', asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const clinicId = clinicIdOf(req);
  const memberIds = await ClinicMembership.find({ clinicId, role: 'doctor' }).distinct('userId');
  const filter: Record<string, unknown> = { userId: { $in: memberIds } };
  if (q.search) {
    const matchingUsers = await User.find({ _id: { $in: memberIds }, $or: [{ fullName: { $regex: escapeRegex(q.search), $options: 'i' } }, { email: { $regex: escapeRegex(q.search), $options: 'i' } }] }).distinct('_id');
    filter.userId = { $in: matchingUsers };
  }
  const [data, total] = await Promise.all([
    Doctor.find(filter).populate({ path: 'userId', select: 'fullName email phone isActive' }).populate('specialtyIds', 'name nameAr').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Doctor.countDocuments(filter),
  ]);
  res.json({ data, meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
}));
managementRouter.post('/doctors', asyncHandler(async (req, res) => {
  const input = doctorCreateSchema.parse(req.body);
  if (await User.exists({ email: input.email.toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');
  const clinicId = clinicIdOf(req);
  const specialties = await Specialty.countDocuments({ _id: { $in: input.specialtyIds }, clinicId, isActive: true });
  if (specialties !== new Set(input.specialtyIds).size) throw new HttpError(400, 'One or more specialties are invalid or inactive');
  const session = await mongoose.startSession();
  try {
    let result: unknown;
    await session.withTransaction(async () => {
      const [user] = await User.create([{ fullName: input.fullName, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), phone: input.phone, role: 'doctor' }], { session });
      await ClinicMembership.create([{ userId: user._id, clinicId, role: 'doctor', status: 'active' }], { session });
      const [doctor] = await Doctor.create([{ userId: user._id, specialtyIds: input.specialtyIds, bio: input.bio, consultationDurationMinutes: input.consultationDurationMinutes, consultationFee: input.consultationFee }], { session });
      result = { ...(doctor.toObject()), userId: { _id: user._id, fullName: user.fullName, email: user.email, phone: user.phone } };
    });
    res.status(201).json({ data: result });
  } finally { await session.endSession(); }
}));
managementRouter.patch('/doctors/:id', asyncHandler(async (req, res) => {
  const input = z.object({ specialtyIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).optional(), bio: z.string().trim().max(2000).optional(), consultationDurationMinutes: z.number().int().min(10).max(180).optional(), consultationFee: z.number().min(0).max(1000000).optional(), isAcceptingAppointments: z.boolean().optional() }).parse(req.body);
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid doctor identifier');
  const target = await Doctor.findById(req.params.id).select('userId').lean();
  if (!target || !(await ClinicMembership.exists({ userId: target.userId, clinicId, role: 'doctor' }))) throw new HttpError(404, 'Doctor not found');
  if (input.specialtyIds) {
    const count = await Specialty.countDocuments({ _id: { $in: input.specialtyIds }, clinicId, isActive: true });
    if (count !== new Set(input.specialtyIds).size) throw new HttpError(400, 'One or more specialties are invalid or inactive');
  }
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).populate({ path: 'userId', select: 'fullName email phone isActive' }).populate('specialtyIds', 'name nameAr').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  res.json({ data: doctor });
}));
/** Suspends/reactivates the doctor's membership in THIS clinic only (a doctor may work at other clinics). */
managementRouter.patch('/doctors/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ isActive: z.boolean() }).strict().parse(req.body);
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid doctor identifier');
  const session = await mongoose.startSession();
  try {
    let response: { id: string; isActive: boolean } | null = null;
    await session.withTransaction(async () => {
      const doctor = await Doctor.findById(req.params.id).session(session);
      if (!doctor) throw new HttpError(404, 'Doctor not found');
      const membership = await ClinicMembership.findOneAndUpdate({ userId: doctor.userId, clinicId, role: 'doctor' }, { $set: { status: input.isActive ? 'active' : 'suspended' } }, { new: true, session });
      if (!membership) throw new HttpError(404, 'Doctor not found');
      if (!input.isActive) {
        // Doctor stops receiving bookings here: release nothing silently, but block new bookings via membership check.
        await AuditLog.create([{ clinicId, actorId: req.auth!.userId, action: 'doctor_membership_suspended', resource: 'clinic_membership', resourceId: String(membership._id), details: { isActive: false }, ipAddress: req.ip }], { session });
      } else {
        await AuditLog.create([{ clinicId, actorId: req.auth!.userId, action: 'doctor_membership_activated', resource: 'clinic_membership', resourceId: String(membership._id), details: { isActive: true }, ipAddress: req.ip }], { session });
      }
      response = { id: String(doctor._id), isActive: input.isActive };
    });
    res.json({ data: response });
  } finally { await session.endSession(); }
}));

managementRouter.get('/specialties', asyncHandler(async (req, res) => res.json({ data: await Specialty.find({ clinicId: clinicIdOf(req) }).sort({ name: 1 }).lean() })));
managementRouter.post('/specialties', asyncHandler(async (req, res) => {
  const input = specialtySchema.parse(req.body); const item = await Specialty.create({ ...input, clinicId: clinicIdOf(req) }); res.status(201).json({ data: item });
}));
managementRouter.patch('/specialties/:id', asyncHandler(async (req, res) => {
  const input = specialtySchema.partial().parse(req.body); const item = await Specialty.findOneAndUpdate({ _id: req.params.id, clinicId: clinicIdOf(req) }, { $set: input }, { new: true, runValidators: true }).lean();
  if (!item) throw new HttpError(404, 'Specialty not found'); res.json({ data: item });
}));

managementRouter.patch('/appointments/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['checked_in', 'in_progress', 'completed', 'no_show', 'cancelled']) }).parse(req.body);
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid appointment identifier');
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({ _id: req.params.id, clinicId }).session(session);
      if (!appointment) throw new HttpError(404, 'Appointment not found');
      if (!canAdminTransition(appointment.status as AppointmentStatus, input.status as AppointmentStatus)) throw new HttpError(409, `Cannot change appointment from ${appointment.status} to ${input.status}`);
      if (input.status === 'checked_in' && !canCheckIn(appointment.startAt, req.tenant!.timezone)) {
        throw new HttpError(409, 'A patient can only be checked in on the day of the appointment');
      }
      if (input.status === 'no_show' && !canMarkNoShow(appointment.endAt)) {
        throw new HttpError(409, 'A no-show can only be recorded after the scheduled appointment end time');
      }
      const previousStatus = appointment.status;
      const setFields: Record<string, unknown> = { status: input.status };
      if (input.status === 'cancelled') setFields.cancelledAt = new Date();
      const changed = await Appointment.findOneAndUpdate(
        { _id: appointment._id, clinicId, status: previousStatus },
        { $set: setFields },
        { new: true, session, runValidators: true },
      );
      if (!changed) throw new HttpError(409, 'Appointment status changed. Refresh and try again.');
      if (input.status === 'cancelled') {
        const released = await TimeSlot.updateOne({ _id: changed.timeSlotId, clinicId, status: 'booked', appointmentId: changed._id }, { $set: { status: 'available' }, $unset: { appointmentId: 1 } }, { session });
        if (released.modifiedCount !== 1) throw new HttpError(409, 'Appointment slot state is inconsistent; cancellation was not completed');
      }
      await AuditLog.create([{
        clinicId,
        actorId: req.auth!.userId,
        action: 'appointment_status_changed',
        resource: 'appointment',
        resourceId: String(changed._id),
        patientId: changed.patientId,
        details: { from: previousStatus, to: input.status },
        ipAddress: req.ip,
      }], { session });
      updated = changed.toObject();
    });
    await notifyAppointmentParties(String(updated._id), input.status === 'cancelled' ? 'cancelled' : 'status', req.auth!.userId);
    res.json({ data: updated });
  } finally { await session.endSession(); }
}));


// ---- Clinic profile, branches, staff and memberships (all scoped to the active clinic) ----
const clinicProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(), phone: z.string().trim().max(30).optional(), address: z.string().trim().max(300).optional(),
  email: z.string().trim().email().max(200).optional(),
  timezone: z.string().refine(isValidTimeZone, 'timezone must be a valid IANA identifier').optional(),
  settings: z.object({
    cancellationWindowHours: z.number().int().min(0).max(720).optional(),
    aboutText: z.string().trim().max(4000).optional(),
    aboutTextAr: z.string().trim().max(4000).optional(),
  }).strict().optional(),
}).strict();

managementRouter.get('/clinic', asyncHandler(async (req, res) => {
  const clinic = await Clinic.findById(clinicIdOf(req)).lean();
  res.json({ data: clinic });
}));
managementRouter.patch('/clinic', asyncHandler(async (req, res) => {
  const input = clinicProfileSchema.parse(req.body);
  const $set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) { if (k === 'settings') for (const [sk, sv] of Object.entries(v as object)) $set[`settings.${sk}`] = sv; else $set[k] = v; }
  const clinic = await Clinic.findByIdAndUpdate(clinicIdOf(req), { $set }, { new: true, runValidators: true }).lean();
  await AuditLog.create({ clinicId: clinicIdOf(req), actorId: req.auth!.userId, action: 'clinic_profile_updated', resource: 'clinic', resourceId: String(clinicIdOf(req)), details: { changedFields: Object.keys(input) }, ipAddress: req.ip });
  res.json({ data: clinic });
}));

const branchSchema = z.object({ name: z.string().trim().min(2).max(120), address: z.string().trim().max(300).optional(), phone: z.string().trim().max(30).optional(), timezone: z.string().refine(isValidTimeZone, 'timezone must be a valid IANA identifier').optional(), isActive: z.boolean().optional() }).strict();
managementRouter.get('/branches', asyncHandler(async (req, res) => res.json({ data: await ClinicBranch.find({ clinicId: clinicIdOf(req) }).sort({ name: 1 }).lean() })));
managementRouter.post('/branches', asyncHandler(async (req, res) => {
  const input = branchSchema.parse(req.body);
  const data = await ClinicBranch.create({ ...input, clinicId: clinicIdOf(req) });
  await AuditLog.create({ clinicId: clinicIdOf(req), actorId: req.auth!.userId, action: 'branch_created', resource: 'clinic_branch', resourceId: String(data._id), ipAddress: req.ip });
  res.status(201).json({ data });
}));
managementRouter.patch('/branches/:id', asyncHandler(async (req, res) => {
  const input = branchSchema.partial().parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid branch identifier');
  const data = await ClinicBranch.findOneAndUpdate({ _id: req.params.id, clinicId: clinicIdOf(req) }, { $set: input }, { new: true, runValidators: true }).lean();
  if (!data) throw new HttpError(404, 'Branch not found');
  res.json({ data });
}));

managementRouter.get('/members', asyncHandler(async (req, res) => {
  const q = pageQuery.extend({ role: z.enum(['clinic_admin', 'doctor', 'patient']).optional() }).parse(req.query);
  const filter: Record<string, unknown> = { clinicId: clinicIdOf(req) };
  if (q.role) filter.role = q.role;
  const [data, total] = await Promise.all([
    ClinicMembership.find(filter).populate('userId', 'fullName email phone').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    ClinicMembership.countDocuments(filter),
  ]);
  res.json({ data, meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
}));
managementRouter.post('/staff-admins', asyncHandler(async (req, res) => {
  const input = z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().email().max(254), password: z.string().min(12).max(128), phone: phoneSchema.optional() }).strict().parse(req.body);
  const clinicId = clinicIdOf(req);
  if (await User.exists({ email: input.email.toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');
  const session = await mongoose.startSession();
  try {
    let out: unknown;
    await session.withTransaction(async () => {
      const [user] = await User.create([{ fullName: input.fullName, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), phone: input.phone, role: 'admin' }], { session });
      await ClinicMembership.create([{ userId: user._id, clinicId, role: 'clinic_admin' }], { session });
      await AuditLog.create([{ clinicId, actorId: req.auth!.userId, action: 'clinic_admin_created', resource: 'user_account', resourceId: String(user._id), ipAddress: req.ip }], { session });
      out = { id: String(user._id), fullName: user.fullName, email: user.email };
    });
    res.status(201).json({ data: out });
  } finally { await session.endSession(); }
}));
managementRouter.patch('/members/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['active', 'suspended']) }).strict().parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid membership identifier');
  const clinicId = clinicIdOf(req);
  const membership = await ClinicMembership.findOne({ _id: req.params.id, clinicId });
  if (!membership) throw new HttpError(404, 'Member not found');
  if (membership.role === 'clinic_admin' && input.status === 'suspended') {
    if (String(membership.userId) === req.auth!.userId) throw new HttpError(409, 'You cannot suspend your own administrator membership');
    const others = await ClinicMembership.countDocuments({ clinicId, role: 'clinic_admin', status: 'active', _id: { $ne: membership._id } });
    if (!others) throw new HttpError(409, 'A clinic must keep at least one active administrator');
  }
  membership.status = input.status; await membership.save();
  await AuditLog.create({ clinicId, actorId: req.auth!.userId, action: 'membership_status_changed', resource: 'clinic_membership', resourceId: String(membership._id), details: { status: input.status, role: membership.role }, ipAddress: req.ip });
  res.json({ data: { id: String(membership._id), status: membership.status } });
}));

// ---- Deletions. Nothing clinical is ever silently destroyed; each route says what it keeps. ----

/** Closing a patient account: personal details removed, records stay with the clinic. */
managementRouter.delete('/patients/:id', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid patient identifier');
  const membership = await ClinicMembership.findOne({ userId: req.params.id, clinicId, role: 'patient' });
  if (!membership) throw new HttpError(404, 'Patient not found in this clinic');
  const result = await closePatientAccount(req.params.id, { ipAddress: req.ip, actorId: req.auth!.userId });
  res.json({ data: { closed: true, cancelledAppointments: result.cancelledAppointments } });
}));

/** Removing a doctor: login and membership deactivated, history and records stay readable. */
managementRouter.delete('/doctors/:id', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid doctor identifier');
  const doctor = await Doctor.findById(req.params.id).select('userId').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  const membership = await ClinicMembership.findOne({ userId: doctor.userId, clinicId, role: 'doctor' });
  if (!membership) throw new HttpError(404, 'Doctor not found in this clinic');
  const upcoming = await Appointment.countDocuments({ clinicId, doctorId: doctor._id, status: { $in: ['confirmed', 'checked_in', 'in_progress'] }, startAt: { $gte: new Date() } });
  if (upcoming > 0) throw new HttpError(409, `This doctor still has ${upcoming} upcoming appointment(s). Cancel or move them before removing the doctor.`);
  await Doctor.updateOne({ _id: doctor._id }, { $set: { isAcceptingAppointments: false } });
  await ClinicMembership.updateOne({ _id: membership._id }, { $set: { status: 'suspended' } });
  await User.updateOne({ _id: doctor.userId }, { $set: { isActive: false }, $inc: { tokenVersion: 1 } });
  await AuditLog.create({ clinicId, actorId: req.auth!.userId, action: 'doctor_removed', resource: 'doctor', resourceId: String(doctor._id), ipAddress: req.ip });
  res.json({ data: { removed: true } });
}));

/**
 * A specialty can only be deleted while an active doctor still practises it.
 * A doctor who was removed from the clinic keeps a suspended membership, so they must not
 * block the delete for ever; their leftover reference is cleaned up with the specialty.
 */
managementRouter.delete('/specialties/:id', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid specialty identifier');
  const [holders, questionsUsing] = await Promise.all([
    Doctor.find({ clinicId, specialtyIds: req.params.id }).select('userId').lean(),
    IntakeQuestion.countDocuments({ clinicId, specialtyId: req.params.id }),
  ]);
  const holderIds = holders.map((doctor) => doctor.userId).filter(Boolean);
  const doctorsUsing = holderIds.length
    ? await ClinicMembership.countDocuments({ clinicId, role: 'doctor', status: 'active', userId: { $in: holderIds } })
    : 0;
  if (doctorsUsing > 0 || questionsUsing > 0) {
    throw new HttpError(409, `This specialty is still used by ${doctorsUsing} active doctor(s) and ${questionsUsing} pre-visit question(s). Move them to another specialty first.`);
  }
  const deleted = await Specialty.findOneAndDelete({ _id: req.params.id, clinicId });
  if (!deleted) throw new HttpError(404, 'Specialty not found');
  await Doctor.updateMany({ clinicId, specialtyIds: deleted._id }, { $pull: { specialtyIds: deleted._id } });
  await AuditLog.create({ clinicId, actorId: req.auth!.userId, action: 'specialty_deleted', resource: 'specialty', resourceId: req.params.id, details: { name: deleted.name }, ipAddress: req.ip });
  res.json({ data: { deleted: true } });
}));

/** Only cancelled and no-show appointments can be deleted; a completed visit is part of the record. */
managementRouter.delete('/appointments/:id', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid appointment identifier');
  const appointment = await Appointment.findOne({ _id: req.params.id, clinicId });
  if (!appointment) throw new HttpError(404, 'Appointment not found');
  if (!['cancelled', 'no_show'].includes(appointment.status)) {
    throw new HttpError(409, 'Only cancelled or no-show appointments can be deleted. A completed visit stays in the patient record.');
  }
  await TimeSlot.updateOne({ _id: appointment.timeSlotId, clinicId, status: 'booked', appointmentId: appointment._id }, { $set: { status: 'available' }, $unset: { appointmentId: 1 } });
  await Appointment.deleteOne({ _id: appointment._id, clinicId });
  await AuditLog.create({ clinicId, actorId: req.auth!.userId, action: 'appointment_deleted', resource: 'appointment', resourceId: req.params.id, patientId: appointment.patientId, ipAddress: req.ip });
  res.json({ data: { deleted: true } });
}));

/**
 * Staff-side password reset. The clinic issues a one-hour link and hands it to the patient,
 * so a locked-out patient never depends on email delivery. The patient sets their own password.
 */
managementRouter.post('/patients/:id/password-reset-link', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid patient identifier');
  const membership = await ClinicMembership.findOne({ userId: req.params.id, clinicId, role: 'patient' });
  if (!membership) throw new HttpError(404, 'Patient not found in this clinic');
  const user = await User.findOne({ _id: req.params.id, isActive: true }).select('_id');
  if (!user) throw new HttpError(404, 'This patient account is closed');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 3600_000);
  await PasswordReset.create({ userId: user._id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt });
  await AuditLog.create({ clinicId, actorId: req.auth!.userId, action: 'password_reset_link_issued', resource: 'user', resourceId: String(user._id), patientId: user._id, ipAddress: req.ip });
  const base = env.APP_ORIGIN ?? env.CLIENT_ORIGIN;
  res.status(201).json({ data: { url: `${base}/reset-password?token=${token}`, expiresAt: expiresAt.toISOString() } });
}));

/** A plain test message so a clinic can prove delivery works before trusting it with patients. */
managementRouter.post('/mail-test', asyncHandler(async (req, res) => {
  const input = z.object({ to: z.string().trim().email('Enter a valid email address').max(254) }).strict().parse(req.body);
  const status = mailStatus();
  if (!status.configured) {
    throw new HttpError(503, status.reason === 'sender_address_not_set'
      ? 'MAIL_FROM is still a placeholder address, so mail would bounce or land in spam. Set a real sender address first.'
      : 'No mail transport is configured on this deployment.');
  }
  await sendMail({ to: input.to, subject: 'CarePoint test', text: 'Email sending works.' });
  await AuditLog.create({ clinicId: clinicIdOf(req), actorId: req.auth!.userId, action: 'mail_test_sent', resource: 'mail', resourceId: input.to, ipAddress: req.ip });
  res.json({ data: { sent: true, to: input.to, from: env.MAIL_FROM } });
}));
