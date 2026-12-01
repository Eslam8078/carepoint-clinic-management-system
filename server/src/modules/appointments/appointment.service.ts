import mongoose from 'mongoose';
import { TimeSlot } from './slot.model.js';
import { Appointment } from './appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { User } from '../users/user.model.js';
import { DoctorSchedule } from '../schedules/schedule.model.js';
import { slotMatchesActiveSchedule } from '../schedules/schedule-availability.js';
import { AuditLog } from '../clinical/clinical.models.js';
import { HttpError } from '../../utils/httpError.js';

export async function book(patientId: string, timeSlotId: string, reason?: string) {
  const slot = await TimeSlot.findById(timeSlotId).lean();
  if (!slot) throw new HttpError(404, 'Appointment slot was not found');
  if (slot.startAt <= new Date()) throw new HttpError(409, 'This appointment time has passed');

  const session = await mongoose.startSession();
  try {
    let created: any;
    await session.withTransaction(async () => {
      const reserved = await TimeSlot.findOneAndUpdate(
        { _id: timeSlotId, status: 'available', startAt: { $gt: new Date() } },
        { $set: { status: 'booked' } },
        { new: true, session },
      );
      if (!reserved) throw new HttpError(409, 'This appointment slot is no longer available');
      const doctor = await Doctor.findOne({ _id: reserved.doctorId, isAcceptingAppointments: true }).session(session).lean();
      if (!doctor || !(await User.exists({ _id: doctor.userId, role: 'doctor', isActive: true }).session(session))) {
        throw new HttpError(409, 'This doctor is not accepting appointments');
      }
      const activeSchedules = await DoctorSchedule.find({ doctorId: reserved.doctorId, isActive: true }).session(session).lean();
      if (!slotMatchesActiveSchedule(reserved, activeSchedules)) {
        throw new HttpError(409, 'This slot no longer matches the doctor active schedule');
      }

      [created] = await Appointment.create([{
        patientId,
        doctorId: reserved.doctorId,
        timeSlotId: reserved._id,
        startAt: reserved.startAt,
        endAt: reserved.endAt,
        reason,
        status: 'confirmed',
      }], { session });

      const linked = await TimeSlot.updateOne({ _id: reserved._id, status: 'booked' }, { $set: { appointmentId: created._id } }, { session });
      if (linked.modifiedCount !== 1) throw new HttpError(409, 'Unable to finalize the appointment slot reservation');
      await AuditLog.create([{
        actorId: patientId,
        action: 'appointment_booked',
        resource: 'appointment',
        resourceId: String(created._id),
        patientId,
        details: { doctorId: String(reserved.doctorId), timeSlotId: String(reserved._id) },
      }], { session });
    });
    return created;
  } finally {
    await session.endSession();
  }
}

export async function listMine(patientId: string, page = 1, limit = 50) {
  return Appointment.find({ patientId }).populate({
    path: 'doctorId',
    populate: { path: 'userId', select: 'fullName' },
  }).sort({ startAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
}

export async function cancel(patientId: string, appointmentId: string, reason?: string) {
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({
        _id: appointmentId, patientId, status: 'confirmed', startAt: { $gt: new Date() },
      }).session(session);
      if (!appointment) throw new HttpError(404, 'A cancellable appointment was not found');

      const cancelled = await Appointment.findOneAndUpdate(
        { _id: appointment._id, patientId, status: 'confirmed', startAt: { $gt: new Date() } },
        { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason } },
        { new: true, session, runValidators: true },
      );
      if (!cancelled) throw new HttpError(409, 'Appointment status changed before cancellation');

      const released = await TimeSlot.updateOne(
        { _id: cancelled.timeSlotId, status: 'booked', appointmentId: cancelled._id },
        { $set: { status: 'available' }, $unset: { appointmentId: 1 } },
        { session },
      );
      if (released.modifiedCount !== 1) throw new HttpError(409, 'Appointment slot state is inconsistent; cancellation was not completed');
      await AuditLog.create([{
        actorId: patientId,
        action: 'appointment_cancelled',
        resource: 'appointment',
        resourceId: String(cancelled._id),
        patientId,
        details: { timeSlotId: String(cancelled.timeSlotId), reasonProvided: Boolean(reason) },
      }], { session });
      updated = cancelled;
    });
    return updated;
  } finally {
    await session.endSession();
  }
}

export async function reschedule(patientId: string, appointmentId: string, newTimeSlotId: string) {
  const session = await mongoose.startSession();
  try {
    let updated: any;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({
        _id: appointmentId, patientId, status: 'confirmed', startAt: { $gt: new Date() },
      }).session(session);
      if (!appointment) throw new HttpError(404, 'A reschedulable appointment was not found');
      if (String(appointment.timeSlotId) === newTimeSlotId) throw new HttpError(400, 'Choose a different appointment time');

      const newSlot = await TimeSlot.findOneAndUpdate(
        { _id: newTimeSlotId, status: 'available', startAt: { $gt: new Date() } },
        { $set: { status: 'booked' } },
        { new: true, session },
      );
      if (!newSlot) throw new HttpError(409, 'The selected appointment slot is no longer available');
      const newDoctor = await Doctor.findOne({ _id: newSlot.doctorId, isAcceptingAppointments: true }).session(session).lean();
      if (!newDoctor || !(await User.exists({ _id: newDoctor.userId, role: 'doctor', isActive: true }).session(session))) {
        throw new HttpError(409, 'The selected doctor is not accepting appointments');
      }
      const activeSchedules = await DoctorSchedule.find({ doctorId: newSlot.doctorId, isActive: true }).session(session).lean();
      if (!slotMatchesActiveSchedule(newSlot, activeSchedules)) {
        throw new HttpError(409, 'The selected slot no longer matches the doctor active schedule');
      }

      const released = await TimeSlot.updateOne(
        { _id: appointment.timeSlotId, status: 'booked', appointmentId: appointment._id },
        { $set: { status: 'available' }, $unset: { appointmentId: 1 } },
        { session },
      );
      if (released.modifiedCount !== 1) throw new HttpError(409, 'Current appointment slot state is inconsistent');

      const rescheduled = await Appointment.findOneAndUpdate(
        { _id: appointment._id, patientId, status: 'confirmed', timeSlotId: appointment.timeSlotId, startAt: { $gt: new Date() } },
        { $set: { timeSlotId: newSlot._id, doctorId: newSlot.doctorId, startAt: newSlot.startAt, endAt: newSlot.endAt } },
        { new: true, session, runValidators: true },
      );
      if (!rescheduled) throw new HttpError(409, 'Appointment status changed before rescheduling');
      const linked = await TimeSlot.updateOne({ _id: newSlot._id, status: 'booked', appointmentId: { $exists: false } }, { $set: { appointmentId: rescheduled._id } }, { session });
      if (linked.modifiedCount !== 1) throw new HttpError(409, 'Unable to finalize the new appointment slot');
      await AuditLog.create([{
        actorId: patientId,
        action: 'appointment_rescheduled',
        resource: 'appointment',
        resourceId: String(rescheduled._id),
        patientId,
        details: { fromSlotId: String(appointment.timeSlotId), toSlotId: String(newSlot._id), toDoctorId: String(newSlot.doctorId) },
      }], { session });
      updated = rescheduled.toObject();
    });
    return updated;
  } finally {
    await session.endSession();
  }
}
