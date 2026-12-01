import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { Doctor } from '../doctors/doctor.model.js';
import { DoctorSchedule } from './schedule.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { isValidSlotGenerationRange, parseUtcDateOnly } from './schedule-date.js';

export const scheduleRouter = Router();
scheduleRouter.use(authenticate);
const scheduleFields = z.object({ dayOfWeek: z.number().int().min(0).max(6), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), slotDurationMinutes: z.number().int().min(10).max(180).default(30), isActive: z.boolean().default(true) });
const scheduleSchema = scheduleFields.refine(v => v.startTime < v.endTime, { message: 'endTime must be later than startTime', path: ['endTime'] });
const scheduleUpdateSchema = scheduleFields.partial().refine(v => !v.startTime || !v.endTime || v.startTime < v.endTime, { message: 'endTime must be later than startTime', path: ['endTime'] });

scheduleRouter.get('/doctors/:doctorId', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  if (req.auth!.role === 'doctor') {
    const own = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
    if (!own || String(own._id) !== req.params.doctorId) throw new HttpError(403, 'You can only view your own schedule');
  }
  const data = await DoctorSchedule.find({ doctorId: req.params.doctorId }).sort({ dayOfWeek: 1, startTime: 1 }).lean();
  res.json({ data });
}));
scheduleRouter.post('/doctors/:doctorId', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const input = scheduleSchema.parse(req.body);
  const doctor = await Doctor.findById(req.params.doctorId).select('userId');
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  if (req.auth!.role === 'doctor' && String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only edit your own schedule');
  const overlaps = await DoctorSchedule.findOne({ doctorId: doctor._id, dayOfWeek: input.dayOfWeek, isActive: true, startTime: { $lt: input.endTime }, endTime: { $gt: input.startTime } });
  if (overlaps) throw new HttpError(409, 'This schedule overlaps an existing active schedule');
  const data = await DoctorSchedule.create({ doctorId: doctor._id, ...input });
  res.status(201).json({ data });
}));
scheduleRouter.patch('/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const input = scheduleUpdateSchema.parse(req.body);
  const schedule = await DoctorSchedule.findById(req.params.id);
  if (!schedule) throw new HttpError(404, 'Schedule not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await Doctor.findById(schedule.doctorId).select('userId').lean();
    if (!doctor || String(doctor.userId) !== req.auth!.userId) throw new HttpError(403, 'You can only edit your own schedule');
  }
  const next = { dayOfWeek: input.dayOfWeek ?? schedule.dayOfWeek, startTime: input.startTime ?? schedule.startTime, endTime: input.endTime ?? schedule.endTime };
  if (next.startTime >= next.endTime) throw new HttpError(400, 'endTime must be later than startTime');
  const overlap = await DoctorSchedule.findOne({ _id: { $ne: schedule._id }, doctorId: schedule.doctorId, dayOfWeek: next.dayOfWeek, isActive: true, startTime: { $lt: next.endTime }, endTime: { $gt: next.startTime } });
  if (overlap) throw new HttpError(409, 'This schedule overlaps an existing active schedule');
  Object.assign(schedule, input); await schedule.save(); res.json({ data: schedule });
}));
scheduleRouter.post('/doctors/:doctorId/generate-slots', authorize('admin'), asyncHandler(async (req, res) => {
  const input = z.object({ from: z.string(), to: z.string() }).strict().parse(req.body);
  const from = parseUtcDateOnly(input.from);
  const to = parseUtcDateOnly(input.to);
  if (!from || !to || !isValidSlotGenerationRange(from, to, 31)) {
    throw new HttpError(400, 'Provide real calendar dates in YYYY-MM-DD format within a 31-day inclusive range');
  }
  const doctor = await Doctor.findById(req.params.doctorId).lean(); if (!doctor) throw new HttpError(404, 'Doctor not found');
  const schedules = await DoctorSchedule.find({ doctorId: doctor._id, isActive: true }).lean();
  const operations: any[] = [];
  for (let day = new Date(from); day <= to; day = new Date(day.getTime() + 86400000)) {
    for (const schedule of schedules.filter(s => s.dayOfWeek === day.getUTCDay())) {
      const [sh, sm] = schedule.startTime.split(':').map(Number); const [eh, em] = schedule.endTime.split(':').map(Number);
      let cursor = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), sh, sm));
      const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), eh, em));
      while (cursor.getTime() + schedule.slotDurationMinutes * 60000 <= end.getTime()) {
        const slotStart = new Date(cursor); const slotEnd = new Date(cursor.getTime() + schedule.slotDurationMinutes * 60000);
        if (slotStart > new Date()) operations.push({ updateOne: { filter: { doctorId: doctor._id, startAt: slotStart }, update: { $setOnInsert: { doctorId: doctor._id, startAt: slotStart, endAt: slotEnd, status: 'available' } }, upsert: true } });
        cursor = slotEnd;
      }
    }
  }
  if (operations.length) await TimeSlot.bulkWrite(operations, { ordered: false });
  res.json({ data: { generatedCandidates: operations.length, range: { from: input.from, to: input.to } } });
}));
