import mongoose from 'mongoose';
import { TimeSlot } from './slot.model.js';
import { Appointment } from './appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { User } from '../users/user.model.js';
import { DoctorSchedule } from '../schedules/schedule.model.js';
import { slotMatchesActiveSchedule } from '../schedules/schedule-availability.js';
import { AuditLog } from '../clinical/clinical.models.js';
import { ClinicMembership } from '../tenancy/tenancy.models.js';
import { validateAnswers } from '../intake/intake.service.js';
import { HttpError } from '../../utils/httpError.js';

export interface TenantCtx { clinicId: string; timezone: string }

/** The doctor must be a user with an ACTIVE doctor membership in this clinic and accept appointments. */
async function assertDoctorBookable(ctx: TenantCtx, doctorId: unknown, session: mongoose.ClientSession, message: string) {
  const doctor = await Doctor.findOne({ _id: doctorId, isAcceptingAppointments: true }).session(session).lean();
  const ok = doctor
    && await User.exists({ _id: doctor.userId, isActive: true }).session(session)
    && await ClinicMembership.exists({ userId: doctor.userId, clinicId: ctx.clinicId, role: 'doctor', status: 'active' }).session(session);
  if (!ok) throw new HttpError(409, message);
}

export async function book(ctx: TenantCtx, patientId: string, timeSlotId: string, reason?: string, intakeAnswers?: { questionId: string; answers: string[] }[]) {
  const slot = await TimeSlot.findOne({ _id: timeSlotId, clinicId: ctx.clinicId }).lean();
  if (!slot) throw new HttpError(404, 'Appointment slot was not found');
  if (slot.startAt <= new Date()) throw new HttpError(409, 'This appointment time has passed');
  const intake = await validateAnswers(ctx.clinicId, slot.doctorId, intakeAnswers, reason);

  const session = await mongoose.startSession();
  try {
    let created: any;
    await session.withTransaction(async () => {
      created = undefined;
      const reserved = await TimeSlot.findOneAndUpdate(
        { _id: timeSlotId, clinicId: ctx.clinicId, status: 'available', startAt: { $gt: new Date() } },
        { $set: { status: 'booked' } },
        { new: true, session },
      );
      if (!reserved) throw new HttpError(409, 'This appointment slot is no longer available');
      await assertDoctorBookable(ctx, reserved.doctorId, session, 'This doctor is not accepting appointments');
      const activeSchedules = await DoctorSchedule.find({ clinicId: ctx.clinicId, doctorId: reserved.doctorId, isActive: true }).session(session).lean();
      if (!slotMatchesActiveSchedule(reserved, activeSchedules, ctx.timezone)) {
        throw new HttpError(409, 'This slot no longer matches the doctor active schedule');
      }
      [created] = await Appointment.create([{
        clinicId: ctx.clinicId,
        patientId,
        doctorId: reserved.doctorId,
        timeSlotId: reserved._id,
        startAt: reserved.startAt,
        endAt: reserved.endAt,
        reason,
        intakeAnswers: intake.answers,
        intakeSummary: intake.summary,
        redFlags: intake.redFlags,
        status: 'confirmed',
      }], { session });
      const linked = await TimeSlot.updateOne({ _id: reserved._id, clinicId: ctx.clinicId, status: 'booked' }, { $set: { appointmentId: created._id } }, { session });
      if (linked.modifiedCount !== 1) throw new HttpError(409, 'Unable to finalize the appointment slot reservation');
      await AuditLog.create([{
        clinicId: ctx.clinicId, actorId: patientId, action: 'appointment_booked', resource: 'appointment',
        resourceId: String(created._id), patientId,
        details: { doctorId: String(reserved.doctorId), timeSlotId: String(reserved._id) },
      }], { session });
    });
    return created;
  } finally {
    await session.endSession();
  }
}

export async function listMine(ctx: TenantCtx, patientId: string, page = 1, limit = 50) {
  return Appointment.find({ clinicId: ctx.clinicId, patientId }).populate({
    path: 'doctorId',
    populate: { path: 'userId', select: 'fullName' },
  }).sort({ startAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
}

export async function cancel(ctx: TenantCtx, patientId: string, appointmentId: string, reason?: string, cancellationWindowHours = 0) {
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const earliestCancellable = new Date(Date.now() + cancellationWindowHours * 3600_000);
      const appointment = await Appointment.findOne({
        _id: appointmentId, clinicId: ctx.clinicId, patientId, status: 'confirmed', startAt: { $gt: new Date() },
      }).session(session);
      if (!appointment) throw new HttpError(404, 'A cancellable appointment was not found');
      if (appointment.startAt < earliestCancellable) throw new HttpError(409, `Appointments must be cancelled at least ${cancellationWindowHours} hours in advance`);

      const cancelled = await Appointment.findOneAndUpdate(
        { _id: appointment._id, clinicId: ctx.clinicId, patientId, status: 'confirmed', startAt: { $gt: new Date() } },
        { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason } },
        { new: true, session, runValidators: true },
      );
      if (!cancelled) throw new HttpError(409, 'Appointment status changed before cancellation');
      const released = await TimeSlot.updateOne(
        { _id: cancelled.timeSlotId, clinicId: ctx.clinicId, status: 'booked', appointmentId: cancelled._id },
        { $set: { status: 'available' }, $unset: { appointmentId: 1 } },
        { session },
      );
      if (released.modifiedCount !== 1) throw new HttpError(409, 'Appointment slot state is inconsistent; cancellation was not completed');
      await AuditLog.create([{
        clinicId: ctx.clinicId, actorId: patientId, action: 'appointment_cancelled', resource: 'appointment',
        resourceId: String(cancelled._id), patientId,
        details: { timeSlotId: String(cancelled.timeSlotId), reasonProvided: Boolean(reason) },
      }], { session });
      updated = cancelled;
    });
    return updated;
  } finally {
    await session.endSession();
  }
}

export async function reschedule(ctx: TenantCtx, patientId: string, appointmentId: string, newTimeSlotId: string) {
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({
        _id: appointmentId, clinicId: ctx.clinicId, patientId, status: 'confirmed', startAt: { $gt: new Date() },
      }).session(session);
      if (!appointment) throw new HttpError(404, 'A reschedulable appointment was not found');
      if (String(appointment.timeSlotId) === newTimeSlotId) throw new HttpError(400, 'Choose a different appointment time');

      const newSlot = await TimeSlot.findOneAndUpdate(
        { _id: newTimeSlotId, clinicId: ctx.clinicId, status: 'available', startAt: { $gt: new Date() } },
        { $set: { status: 'booked' } },
        { new: true, session },
      );
      if (!newSlot) throw new HttpError(409, 'The selected appointment slot is no longer available');
      await assertDoctorBookable(ctx, newSlot.doctorId, session, 'The selected doctor is not accepting appointments');
      const activeSchedules = await DoctorSchedule.find({ clinicId: ctx.clinicId, doctorId: newSlot.doctorId, isActive: true }).session(session).lean();
      if (!slotMatchesActiveSchedule(newSlot, activeSchedules, ctx.timezone)) {
        throw new HttpError(409, 'The selected slot no longer matches the doctor active schedule');
      }
      const released = await TimeSlot.updateOne(
        { _id: appointment.timeSlotId, clinicId: ctx.clinicId, status: 'booked', appointmentId: appointment._id },
        { $set: { status: 'available' }, $unset: { appointmentId: 1 } },
        { session },
      );
      if (released.modifiedCount !== 1) throw new HttpError(409, 'Current appointment slot state is inconsistent');
      const rescheduled = await Appointment.findOneAndUpdate(
        { _id: appointment._id, clinicId: ctx.clinicId, patientId, status: 'confirmed', timeSlotId: appointment.timeSlotId, startAt: { $gt: new Date() } },
        { $set: { timeSlotId: newSlot._id, doctorId: newSlot.doctorId, startAt: newSlot.startAt, endAt: newSlot.endAt } },
        { new: true, session, runValidators: true },
      );
      if (!rescheduled) throw new HttpError(409, 'Appointment status changed before rescheduling');
      const linked = await TimeSlot.updateOne({ _id: newSlot._id, clinicId: ctx.clinicId, status: 'booked', appointmentId: { $exists: false } }, { $set: { appointmentId: rescheduled._id } }, { session });
      if (linked.modifiedCount !== 1) throw new HttpError(409, 'Unable to finalize the new appointment slot');
      await AuditLog.create([{
        clinicId: ctx.clinicId, actorId: patientId, action: 'appointment_rescheduled', resource: 'appointment',
        resourceId: String(rescheduled._id), patientId,
        details: { fromSlotId: String(appointment.timeSlotId), toSlotId: String(newSlot._id), toDoctorId: String(newSlot.doctorId) },
      }], { session });
      updated = rescheduled.toObject();
    });
    return updated;
  } finally {
    await session.endSession();
  }
}
