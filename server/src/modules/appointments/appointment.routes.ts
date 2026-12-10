import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { Clinic, ClinicMembership } from '../tenancy/tenancy.models.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { appointmentHistoryQuerySchema, bookAppointmentSchema, cancelAppointmentSchema, rescheduleAppointmentSchema } from './appointment.schemas.js';
import * as service from './appointment.service.js';
import { Appointment } from './appointment.model.js';
import { TimeSlot } from './slot.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { User } from '../users/user.model.js';
import { HttpError } from '../../utils/httpError.js';
import { canCheckIn, canDoctorTransition, canMarkNoShow, type AppointmentStatus } from './appointment-status.js';
import { queueForAppointment } from './queue.service.js';
import { notifyAppointmentParties } from '../notifications/notification.service.js';
import { notifyWaitlistOfFreedSlot, slotIdOfAppointment, markBooked } from '../waitlist/waitlist.service.js';
import mongoose from 'mongoose';
import { AuditLog } from '../clinical/clinical.models.js';

export const appointmentRouter = Router();

appointmentRouter.get('/my', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const pagination = appointmentHistoryQuerySchema.parse(req.query);
  const filter = { clinicId: clinicIdOf(req), patientId: req.auth!.userId };
  const [data, total] = await Promise.all([
    service.listMine(req.tenant!, req.auth!.userId, pagination.page, pagination.limit),
    Appointment.countDocuments(filter),
  ]);
  res.json({ data, meta: { ...pagination, total, pages: Math.ceil(total / pagination.limit) } });
}));

appointmentRouter.post('/', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const input = bookAppointmentSchema.parse(req.body);
  const appointment = await service.book(req.tenant!, req.auth!.userId, input.timeSlotId, input.reason, input.intakeAnswers);
  await notifyAppointmentParties(String(appointment._id), 'booked', req.auth!.userId);
  // booking the freed day closes the patient's own waitlist place there
  await markBooked(String(clinicIdOf(req)), req.auth!.userId, String(appointment.doctorId), new Date(appointment.startAt));
  res.status(201).json({ data: appointment });
}));

appointmentRouter.patch('/:id/cancel', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const input = cancelAppointmentSchema.parse(req.body ?? {});
  const clinic = await Clinic.findById(req.tenant!.clinicId).select('settings').lean();
  const appointment = await service.cancel(req.tenant!, req.auth!.userId, req.params.id, input.reason, clinic?.settings?.cancellationWindowHours ?? 0);
  await notifyAppointmentParties(String(appointment._id), 'cancelled', req.auth!.userId);
  // the freed time goes to whoever is waiting on that doctor's day
  await notifyWaitlistOfFreedSlot(String(clinicIdOf(req)), String(appointment.timeSlotId));
  res.json({ data: appointment });
}));

appointmentRouter.patch('/:id/reschedule', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const input = rescheduleAppointmentSchema.parse(req.body);
  const previousSlotId = await slotIdOfAppointment(String(clinicIdOf(req)), req.params.id);
  const appointment = await service.reschedule(req.tenant!, req.auth!.userId, req.params.id, input.timeSlotId);
  await notifyAppointmentParties(String(appointment._id), 'rescheduled', req.auth!.userId);
  if (previousSlotId) await notifyWaitlistOfFreedSlot(String(clinicIdOf(req)), previousSlotId);
  res.json({ data: appointment });
}));


appointmentRouter.get('/doctor/my', authenticate, requireTenant, authorize('doctor'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = { clinicId: clinicIdOf(req), doctorId: doctor._id };
  const [data, total] = await Promise.all([
    Appointment.find(filter).populate({ path: 'patientId', select: 'fullName phone email' }).sort({ startAt: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Appointment.countDocuments(filter),
  ]);
  res.json({ data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

appointmentRouter.patch('/:id/doctor-status', authenticate, requireTenant, authorize('doctor'), asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['checked_in', 'in_progress', 'completed', 'no_show']) }).parse(req.body);
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  const session = await mongoose.startSession();
  let updated: any;
  try {
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({ _id: req.params.id, clinicId: clinicIdOf(req), doctorId: doctor._id }).session(session);
      if (!appointment) throw new HttpError(404, 'Appointment not found');
      if (!canDoctorTransition(appointment.status as AppointmentStatus, status as AppointmentStatus)) {
        throw new HttpError(409, `Cannot change appointment from ${appointment.status} to ${status}`);
      }
      if (status === 'checked_in' && !canCheckIn(appointment.startAt, req.tenant!.timezone)) {
        throw new HttpError(409, 'A patient can only be checked in on the day of the appointment');
      }
      if (status === 'no_show' && !canMarkNoShow(appointment.endAt)) {
        throw new HttpError(409, 'A no-show can only be recorded after the scheduled appointment end time');
      }
      const previousStatus = appointment.status;
      updated = await Appointment.findOneAndUpdate(
        { _id: appointment._id, clinicId: clinicIdOf(req), doctorId: doctor._id, status: previousStatus },
        { $set: { status } },
        { new: true, runValidators: true, session },
      );
      if (!updated) throw new HttpError(409, 'Appointment status changed. Refresh and try again.');
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'appointment_status_changed',
        resource: 'appointment',
        resourceId: String(updated._id),
        patientId: updated.patientId,
        details: { from: previousStatus, to: status },
        ipAddress: req.ip,
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  await notifyAppointmentParties(String(updated._id), 'status', req.auth!.userId);
  res.json({ data: updated });
}));

/** One step back: a misclicked status can be taken back instead of living in the record. */
appointmentRouter.post('/:id/revert', authenticate, requireTenant, authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid appointment identifier');
  const previous: Record<string, AppointmentStatus> = { checked_in: 'confirmed', in_progress: 'checked_in', completed: 'in_progress', no_show: 'confirmed', cancelled: 'confirmed' };
  const session = await mongoose.startSession();
  let updated: any;
  try {
    await session.withTransaction(async () => {
      const filter: Record<string, unknown> = { _id: req.params.id, clinicId };
      if (req.auth!.role === 'doctor') {
        const doctor = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
        if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
        filter.doctorId = doctor._id;
      }
      const appointment = await Appointment.findOne(filter).session(session);
      if (!appointment) throw new HttpError(404, 'Appointment not found');
      const target = previous[appointment.status as string];
      if (!target) throw new HttpError(409, 'This appointment cannot be reverted any further');
      if (appointment.status === 'cancelled') {
        if (appointment.startAt.getTime() <= Date.now()) throw new HttpError(409, 'A past cancelled visit cannot be reopened');
        const reclaimed = await TimeSlot.updateOne(
          { _id: appointment.timeSlotId, clinicId, status: 'available' },
          { $set: { status: 'booked', appointmentId: appointment._id } },
          { session },
        );
        if (reclaimed.modifiedCount !== 1) throw new HttpError(409, 'The original time slot has already been taken by someone else');
      }
      const setFields: Record<string, unknown> = { status: target };
      if (appointment.status === 'cancelled') { setFields.cancelledAt = undefined; setFields.cancellationReason = undefined; }
      updated = await Appointment.findOneAndUpdate(
        { _id: appointment._id, clinicId, status: appointment.status },
        { $set: setFields, $unset: { cancelledAt: 1, cancellationReason: 1 } },
        { new: true, runValidators: true, session },
      );
      if (!updated) throw new HttpError(409, 'Appointment status changed. Refresh and try again.');
      await AuditLog.create([{
        clinicId,
        actorId: req.auth!.userId,
        action: 'appointment_status_reverted',
        resource: 'appointment',
        resourceId: String(updated._id),
        patientId: updated.patientId,
        details: { from: appointment.status, to: target },
        ipAddress: req.ip,
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  res.json({ data: updated });
}));

appointmentRouter.get('/:id/queue', authenticate, requireTenant, authorize('patient'), asyncHandler(async (req, res) => {
  const status = await queueForAppointment(req.tenant!.clinicId, req.tenant!.timezone, req.auth!.userId, req.params.id);
  res.json({ data: status });
}));

appointmentRouter.get('/admin/all', authenticate, requireTenant, authorize('admin'), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const status = typeof req.query.status === 'string' && req.query.status ? z.enum(['confirmed', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show']).parse(req.query.status) : undefined;
  const from = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;
  if (from && Number.isNaN(from.getTime())) throw new HttpError(400, 'Invalid from date');
  if (to && Number.isNaN(to.getTime())) throw new HttpError(400, 'Invalid to date');
  if (from && to && from > to) throw new HttpError(400, 'Start date must be on or before end date');
  const clinicId = clinicIdOf(req);
  const filter: Record<string, unknown> = { clinicId };
  if (status) filter.status = status;
  if (from || to) filter.startAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const escaped = req.query.search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const memberIds = await ClinicMembership.find({ clinicId }).distinct('userId');
    const matchingUsers = await User.find({ _id: { $in: memberIds }, $or: [{ fullName: { $regex: escaped, $options: 'i' } }, { email: { $regex: escaped, $options: 'i' } }] }).distinct('_id');
    const matchingDoctors = await Doctor.find({ userId: { $in: matchingUsers } }).distinct('_id');
    filter.$or = [{ patientId: { $in: matchingUsers } }, { doctorId: { $in: matchingDoctors } }];
  }
  const [items, total] = await Promise.all([
    Appointment.find(filter).populate({ path: 'patientId', select: 'fullName email phone' }).populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName email' } }).sort({ startAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Appointment.countDocuments(filter),
  ]);
  res.json({ data: items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

export async function assertDoctorSlotAvailable(clinicId: string, doctorId: string, slotId: string) {
  const slot = await TimeSlot.findOne({ _id: slotId, clinicId, doctorId, status: 'available' });
  if (!slot) throw new HttpError(409, 'Slot is unavailable');
  return slot;
}
