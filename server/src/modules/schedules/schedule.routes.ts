import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { Doctor } from '../doctors/doctor.model.js';
import { ClinicMembership } from '../tenancy/tenancy.models.js';
import { DoctorSchedule } from './schedule.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { isValidSlotGenerationRange, parseUtcDateOnly } from './schedule-date.js';
import { localParts } from '../../utils/timezone.js';
import { generateSlotsForDoctor } from './slot-generation.service.js';

export const scheduleRouter = Router();
scheduleRouter.use(authenticate, requireTenant);
const scheduleFields = z.object({ dayOfWeek: z.number().int().min(0).max(6), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), slotDurationMinutes: z.number().int().min(10).max(180).default(30), isActive: z.boolean().default(true) });
const scheduleSchema = scheduleFields.refine(v => v.startTime < v.endTime, { message: 'endTime must be later than startTime', path: ['endTime'] });
const scheduleUpdateSchema = scheduleFields.partial().refine(v => !v.startTime || !v.endTime || v.startTime < v.endTime, { message: 'endTime must be later than startTime', path: ['endTime'] });

/** A doctor profile that belongs to the active clinic (active doctor membership), else 404. */
async function clinicDoctor(req: Parameters<typeof clinicIdOf>[0], doctorId: string) {
  if (!mongoose.isValidObjectId(doctorId)) throw new HttpError(400, 'Invalid doctor identifier');
  const doctor = await Doctor.findById(doctorId).select('userId').lean();
  const member = doctor && await ClinicMembership.exists({ userId: doctor.userId, clinicId: clinicIdOf(req), role: 'doctor', status: 'active' });
  if (!doctor || !member) throw new HttpError(404, 'Doctor not found');
  return doctor;
}

scheduleRouter.get('/doctors/:doctorId', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const doctor = await clinicDoctor(req, req.params.doctorId);
  if (req.auth!.role === 'doctor' && String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only view your own schedule');
  const data = await DoctorSchedule.find({ clinicId: clinicIdOf(req), doctorId: doctor._id }).sort({ dayOfWeek: 1, startTime: 1 }).lean();
  res.json({ data });
}));
scheduleRouter.post('/doctors/:doctorId', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const input = scheduleSchema.parse(req.body);
  const clinicId = clinicIdOf(req);
  const doctor = await clinicDoctor(req, req.params.doctorId);
  if (req.auth!.role === 'doctor' && String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only edit your own schedule');
  const overlaps = await DoctorSchedule.findOne({ clinicId, doctorId: doctor._id, dayOfWeek: input.dayOfWeek, isActive: true, startTime: { $lt: input.endTime }, endTime: { $gt: input.startTime } });
  if (overlaps) throw new HttpError(409, 'This schedule overlaps an existing active schedule');
  const data = await DoctorSchedule.create({ clinicId, doctorId: doctor._id, ...input });
  res.status(201).json({ data });
}));
scheduleRouter.patch('/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const input = scheduleUpdateSchema.parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid schedule identifier');
  const clinicId = clinicIdOf(req);
  const schedule = await DoctorSchedule.findOne({ _id: req.params.id, clinicId });
  if (!schedule) throw new HttpError(404, 'Schedule not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await Doctor.findById(schedule.doctorId).select('userId').lean();
    if (!doctor || String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only edit your own schedule');
  }
  const next = { dayOfWeek: input.dayOfWeek ?? schedule.dayOfWeek, startTime: input.startTime ?? schedule.startTime, endTime: input.endTime ?? schedule.endTime };
  if (next.startTime >= next.endTime) throw new HttpError(400, 'endTime must be later than startTime');
  const overlap = await DoctorSchedule.findOne({ _id: { $ne: schedule._id }, clinicId, doctorId: schedule.doctorId, dayOfWeek: next.dayOfWeek, isActive: true, startTime: { $lt: next.endTime }, endTime: { $gt: next.startTime } });
  if (overlap) throw new HttpError(409, 'This schedule overlaps an existing active schedule');
  Object.assign(schedule, input); await schedule.save(); res.json({ data: schedule });
}));

/** Generate slots from weekly schedules. Wall-clock times are interpreted in the clinic timezone (DST-aware). */
scheduleRouter.post('/doctors/:doctorId/generate-slots', authorize('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ from: z.string(), to: z.string() }).strict().parse(req.body);
  const from = parseUtcDateOnly(input.from);
  const to = parseUtcDateOnly(input.to);
  if (!from || !to || !isValidSlotGenerationRange(from, to, 31)) {
    throw new HttpError(400, 'Provide real calendar dates in YYYY-MM-DD format within a 31-day inclusive range');
  }
  const clinicId = clinicIdOf(req);
  const tz = req.tenant!.timezone;
  const doctor = await clinicDoctor(req, req.params.doctorId);
  const result = await generateSlotsForDoctor({ clinicId, doctorId: doctor._id, from, to, timezone: tz });
  res.json({ data: { generatedCandidates: result.candidates, skippedDuplicates: result.skippedDuplicates, timezone: tz, range: { from: input.from, to: input.to } } });
}));

/** Deleting a working block also clears the free slots it generated; booked visits are protected. */
scheduleRouter.delete('/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid schedule identifier');
  const clinicId = clinicIdOf(req);
  const schedule = await DoctorSchedule.findOne({ _id: req.params.id, clinicId });
  if (!schedule) throw new HttpError(404, 'Schedule not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await Doctor.findById(schedule.doctorId).select('userId').lean();
    if (!doctor || String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only delete your own schedule');
  }
  const booked = await TimeSlot.countDocuments({ clinicId, doctorId: schedule.doctorId, status: 'booked', startAt: { $gte: new Date() } });
  if (booked > 0) throw new HttpError(409, `This doctor still has ${booked} booked slot(s). Cancel or move those appointments before deleting the schedule.`);
  const tz = req.tenant!.timezone;
  const [startHour, startMinute] = schedule.startTime.split(':').map(Number);
  const [endHour, endMinute] = schedule.endTime.split(':').map(Number);
  const openSlots = await TimeSlot.find({ clinicId, doctorId: schedule.doctorId, status: 'available', startAt: { $gte: new Date() } }).select('startAt').lean();
  const removable = openSlots.filter((slot) => {
    const parts = localParts(slot.startAt, tz);
    const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    const minutes = parts.hour * 60 + parts.minute;
    return weekday === schedule.dayOfWeek && minutes >= startHour * 60 + startMinute && minutes < endHour * 60 + endMinute;
  }).map((slot) => slot._id);
  if (removable.length > 0) await TimeSlot.deleteMany({ _id: { $in: removable } });
  await DoctorSchedule.deleteOne({ _id: schedule._id, clinicId });
  res.json({ data: { deleted: true, removedSlots: removable.length } });
}));
