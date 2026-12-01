import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { User } from '../users/user.model.js';
import { phoneSchema } from '../auth/auth.schemas.js';
import { Doctor } from '../doctors/doctor.model.js';
import { Specialty } from '../specialties/specialty.model.js';
import { Appointment } from '../appointments/appointment.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { canAdminTransition, canMarkNoShow, type AppointmentStatus } from '../appointments/appointment-status.js';
import { notifyAppointmentParties } from '../notifications/notification.service.js';
import { AuditLog } from '../clinical/clinical.models.js';

export const managementRouter = Router();
managementRouter.use(authenticate, authorize('admin'));

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), search: z.string().trim().max(100).optional() });
const doctorCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(100), email: z.string().trim().email().max(254), password: z.string().min(12).max(128), phone: phoneSchema.optional(),
  specialtyIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1), bio: z.string().trim().max(2000).optional(),
  consultationDurationMinutes: z.number().int().min(10).max(180).default(30), consultationFee: z.number().min(0).max(1000000).optional(),
});
const specialtySchema = z.object({ name: z.string().trim().min(2).max(100), description: z.string().trim().max(1000).optional(), isActive: z.boolean().optional() });

managementRouter.get('/patients', asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query); const filter: Record<string, unknown> = { role: 'patient' };
  if (q.search) filter.$or = [{ fullName: { $regex: escapeRegex(q.search), $options: 'i' } }, { email: { $regex: escapeRegex(q.search), $options: 'i' } }, { phone: { $regex: escapeRegex(q.search), $options: 'i' } }];
  const [data, total] = await Promise.all([User.find(filter).select('fullName email phone isActive preferredLanguage createdAt').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), User.countDocuments(filter)]);
  res.json({ data, meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
}));
managementRouter.patch('/patients/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ isActive: z.boolean() }).strict().parse(req.body);
  const session = await mongoose.startSession();
  try {
    let patient: { _id: mongoose.Types.ObjectId; fullName: string; email: string; isActive: boolean } | null = null;
    await session.withTransaction(async () => {
      const user = await User.findOne({ _id: req.params.id, role: 'patient' }).session(session);
      if (!user) throw new HttpError(404, 'Patient not found');
      if (user.isActive !== input.isActive) {
        user.isActive = input.isActive;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save({ session });
        await AuditLog.create([{
          actorId: req.auth!.userId,
          action: input.isActive ? 'patient_account_activated' : 'patient_account_deactivated',
          resource: 'user_account',
          resourceId: String(user._id),
          patientId: user._id,
          details: { isActive: input.isActive },
          ipAddress: req.ip,
        }], { session });
      }
      patient = { _id: user._id, fullName: user.fullName, email: user.email, isActive: user.isActive };
    });
    res.json({ data: patient });
  } finally {
    await session.endSession();
  }
}));

managementRouter.get('/doctors', asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query); const filter: Record<string, unknown> = {};
  if (q.search) {
    const matchingUsers = await User.find({ role: 'doctor', $or: [{ fullName: { $regex: escapeRegex(q.search), $options: 'i' } }, { email: { $regex: escapeRegex(q.search), $options: 'i' } }] }).distinct('_id');
    filter.userId = { $in: matchingUsers };
  }
  const [data, total] = await Promise.all([
    Doctor.find(filter).populate({ path: 'userId', select: 'fullName email phone isActive' }).populate('specialtyIds', 'name').sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Doctor.countDocuments(filter),
  ]);
  res.json({ data, meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
}));
managementRouter.post('/doctors', asyncHandler(async (req, res) => {
  const input = doctorCreateSchema.parse(req.body);
  if (await User.exists({ email: input.email.toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');
  const specialties = await Specialty.countDocuments({ _id: { $in: input.specialtyIds }, isActive: true });
  if (specialties !== new Set(input.specialtyIds).size) throw new HttpError(400, 'One or more specialties are invalid or inactive');
  const session = await mongoose.startSession();
  try {
    let result: unknown;
    await session.withTransaction(async () => {
      const [user] = await User.create([{ fullName: input.fullName, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), phone: input.phone, role: 'doctor' }], { session });
      const [doctor] = await Doctor.create([{ userId: user._id, specialtyIds: input.specialtyIds, bio: input.bio, consultationDurationMinutes: input.consultationDurationMinutes, consultationFee: input.consultationFee }], { session });
      result = { ...(doctor.toObject()), userId: { _id: user._id, fullName: user.fullName, email: user.email, phone: user.phone } };
    });
    res.status(201).json({ data: result });
  } finally { await session.endSession(); }
}));
managementRouter.patch('/doctors/:id', asyncHandler(async (req, res) => {
  const input = z.object({ specialtyIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).optional(), bio: z.string().trim().max(2000).optional(), consultationDurationMinutes: z.number().int().min(10).max(180).optional(), consultationFee: z.number().min(0).max(1000000).optional(), isAcceptingAppointments: z.boolean().optional() }).parse(req.body);
  if (input.specialtyIds) {
    const count = await Specialty.countDocuments({ _id: { $in: input.specialtyIds }, isActive: true });
    if (count !== new Set(input.specialtyIds).size) throw new HttpError(400, 'One or more specialties are invalid or inactive');
  }
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).populate({ path: 'userId', select: 'fullName email phone isActive' }).populate('specialtyIds', 'name').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  res.json({ data: doctor });
}));
managementRouter.patch('/doctors/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ isActive: z.boolean() }).strict().parse(req.body);
  const session = await mongoose.startSession();
  try {
    let response: { id: string; isActive: boolean } | null = null;
    await session.withTransaction(async () => {
      const doctor = await Doctor.findById(req.params.id).session(session);
      if (!doctor) throw new HttpError(404, 'Doctor not found');
      const user = await User.findOne({ _id: doctor.userId, role: 'doctor' }).session(session);
      if (!user) throw new HttpError(409, 'Doctor account is missing');
      const shouldAcceptAppointments = input.isActive ? doctor.isAcceptingAppointments : false;
      const changed = user.isActive !== input.isActive || doctor.isAcceptingAppointments !== shouldAcceptAppointments;
      if (user.isActive !== input.isActive) {
        user.isActive = input.isActive;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save({ session });
      }
      if (doctor.isAcceptingAppointments !== shouldAcceptAppointments) {
        doctor.isAcceptingAppointments = shouldAcceptAppointments;
        await doctor.save({ session });
      }
      if (changed) {
        await AuditLog.create([{
          actorId: req.auth!.userId,
          action: input.isActive ? 'doctor_account_activated' : 'doctor_account_deactivated',
          resource: 'doctor_account',
          resourceId: String(doctor._id),
          details: { isActive: input.isActive },
          ipAddress: req.ip,
        }], { session });
      }
      response = { id: String(doctor._id), isActive: user.isActive };
    });
    res.json({ data: response });
  } finally {
    await session.endSession();
  }
}));

managementRouter.get('/specialties', asyncHandler(async (_req, res) => res.json({ data: await Specialty.find().sort({ name: 1 }).lean() })));
managementRouter.post('/specialties', asyncHandler(async (req, res) => {
  const input = specialtySchema.parse(req.body); const item = await Specialty.create(input); res.status(201).json({ data: item });
}));
managementRouter.patch('/specialties/:id', asyncHandler(async (req, res) => {
  const input = specialtySchema.partial().parse(req.body); const item = await Specialty.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).lean();
  if (!item) throw new HttpError(404, 'Specialty not found'); res.json({ data: item });
}));

managementRouter.patch('/appointments/:id/status', asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(['checked_in', 'in_progress', 'completed', 'no_show', 'cancelled']) }).parse(req.body);
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findById(req.params.id).session(session);
      if (!appointment) throw new HttpError(404, 'Appointment not found');
      if (!canAdminTransition(appointment.status as AppointmentStatus, input.status as AppointmentStatus)) throw new HttpError(409, `Cannot change appointment from ${appointment.status} to ${input.status}`);
      if (input.status === 'no_show' && !canMarkNoShow(appointment.endAt)) {
        throw new HttpError(409, 'A no-show can only be recorded after the scheduled appointment end time');
      }
      const previousStatus = appointment.status;
      const setFields: Record<string, unknown> = { status: input.status };
      if (input.status === 'cancelled') setFields.cancelledAt = new Date();
      const changed = await Appointment.findOneAndUpdate(
        { _id: appointment._id, status: previousStatus },
        { $set: setFields },
        { new: true, session, runValidators: true },
      );
      if (!changed) throw new HttpError(409, 'Appointment status changed. Refresh and try again.');
      if (input.status === 'cancelled') {
        const released = await TimeSlot.updateOne({ _id: changed.timeSlotId, status: 'booked', appointmentId: changed._id }, { $set: { status: 'available' }, $unset: { appointmentId: 1 } }, { session });
        if (released.modifiedCount !== 1) throw new HttpError(409, 'Appointment slot state is inconsistent; cancellation was not completed');
      }
      await AuditLog.create([{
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
