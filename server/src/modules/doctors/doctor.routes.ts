import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Doctor } from './doctor.model.js';
import { User } from '../users/user.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { DoctorSchedule } from '../schedules/schedule.model.js';
import { slotMatchesActiveSchedule } from '../schedules/schedule-availability.js';
import { Appointment } from '../appointments/appointment.model.js';
import { ClinicMembership } from '../tenancy/tenancy.models.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { DoctorReview, AuditLog } from '../clinical/clinical.models.js';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { localParts, zonedWallTimeToUtc } from '../../utils/timezone.js';

export const doctorRouter = Router();
doctorRouter.use(authenticate, requireTenant);

/** Doctor user ids with an active doctor membership in the active clinic. */
async function clinicDoctorUserIds(clinicId: mongoose.Types.ObjectId) {
  const ids = await ClinicMembership.find({ clinicId, role: 'doctor', status: 'active' }).distinct('userId');
  return User.find({ _id: { $in: ids }, isActive: true }).distinct('_id');
}

doctorRouter.get('/me/profile', authorize('doctor'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).populate('specialtyIds', 'name nameAr').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  res.json({ data: doctor });
}));

doctorRouter.get('/me/statistics', authorize('doctor'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  const now = new Date();
  const [totalAppointments, upcomingAppointments, completedVisits, distinctPatients, ratings] = await Promise.all([
    Appointment.countDocuments({ clinicId, doctorId: doctor._id }),
    Appointment.countDocuments({ clinicId, doctorId: doctor._id, status: 'confirmed', startAt: { $gt: now } }),
    Appointment.countDocuments({ clinicId, doctorId: doctor._id, status: 'completed' }),
    Appointment.distinct('patientId', { clinicId, doctorId: doctor._id }),
    DoctorReview.aggregate([
      { $match: { clinicId, doctorId: doctor._id, status: 'approved' } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
    ]),
  ]);
  res.json({ data: {
    totalAppointments, upcomingAppointments, completedVisits,
    uniquePatients: distinctPatients.length,
    averageRating: ratings[0] ? Number(ratings[0].averageRating.toFixed(1)) : 0,
    reviewCount: ratings[0]?.reviewCount ?? 0,
  } });
}));

doctorRouter.patch('/me/profile', authorize('doctor'), asyncHandler(async (req, res) => {
  const input = z.object({
    bio: z.string().trim().max(2000).optional(),
    consultationDurationMinutes: z.number().int().min(10).max(180).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one professional profile field' }).parse(req.body);
  const doctor = await Doctor.findOneAndUpdate({ userId: req.auth!.userId }, { $set: input }, { new: true, runValidators: true }).populate('specialtyIds', 'name nameAr').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  await AuditLog.create({ clinicId: clinicIdOf(req), actorId: req.auth!.userId, action: 'doctor_profile_updated', resource: 'doctor_profile', resourceId: String(doctor._id), details: { changedFields: Object.keys(input) }, ipAddress: req.ip });
  res.json({ data: doctor });
}));

doctorRouter.get('/', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
  const filter: Record<string, unknown> = { isAcceptingAppointments: true, userId: { $in: await clinicDoctorUserIds(clinicId) } };
  if (typeof req.query.specialtyId === 'string') {
    if (!mongoose.isValidObjectId(req.query.specialtyId)) throw new HttpError(400, 'Invalid specialty identifier');
    filter.specialtyIds = req.query.specialtyId;
  }
  const [items, total] = await Promise.all([
    Doctor.find(filter).populate({ path: 'userId', select: 'fullName' }).populate('specialtyIds', 'name nameAr')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Doctor.countDocuments(filter),
  ]);
  const ratings = await DoctorReview.aggregate([{ $match: { clinicId, status: 'approved', doctorId: { $in: items.map(item => item._id) } } }, { $group: { _id: '$doctorId', averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } }]);
  const ratingByDoctor = new Map(ratings.map(item => [String(item._id), { averageRating: Number(item.averageRating.toFixed(1)), reviewCount: item.reviewCount }]));
  res.json({ data: items.map(item => ({ ...item, rating: ratingByDoctor.get(String(item._id)) ?? { averageRating: 0, reviewCount: 0 } })), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

/** The next calendar day (clinic timezone) this doctor actually has a free slot, with that day's slots. */
doctorRouter.get('/:id/next-availability', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid doctor identifier');
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 30));
  const doctor = await Doctor.findOne({ _id: req.params.id, isAcceptingAppointments: true, userId: { $in: await clinicDoctorUserIds(clinicId) } }).select('userId').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found or not accepting appointments');
  const tz = req.tenant!.timezone;
  const now = new Date();
  const [schedules, upcoming] = await Promise.all([
    DoctorSchedule.find({ clinicId, doctorId: req.params.id, isActive: true }).lean(),
    TimeSlot.find({ clinicId, doctorId: req.params.id, status: 'available', startAt: { $gte: now, $lt: new Date(now.getTime() + days * 86400000) } }).sort({ startAt: 1 }).limit(120).lean(),
  ]);
  const first = upcoming.find((slot) => slotMatchesActiveSchedule(slot, schedules, tz));
  if (!first) return void res.json({ data: { date: null, slots: [] } });
  const p = localParts(first.startAt, tz);
  const date = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  const nextDay = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const start = zonedWallTimeToUtc(p.year, p.month, p.day, 0, 0, tz) ?? zonedWallTimeToUtc(p.year, p.month, p.day, 1, 0, tz)!;
  const end = zonedWallTimeToUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), 0, 0, tz) ?? zonedWallTimeToUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), 1, 0, tz)!;
  const sameDay = await TimeSlot.find({ clinicId, doctorId: req.params.id, status: 'available', startAt: { $gte: new Date(Math.max(start.getTime(), Date.now())), $lt: end } }).sort({ startAt: 1 }).lean();
  res.json({ data: { date, slots: sameDay.filter((slot) => slotMatchesActiveSchedule(slot, schedules, tz)) } });
}));

doctorRouter.get('/:id/availability', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid doctor identifier');
  const date = String(req.query.date ?? '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new HttpError(400, 'date must use YYYY-MM-DD');
  const doctor = await Doctor.findOne({ _id: req.params.id, isAcceptingAppointments: true, userId: { $in: await clinicDoctorUserIds(clinicId) } }).select('userId').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found or not accepting appointments');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) throw new HttpError(400, 'Invalid date');
  // The requested date is a calendar day in the CLINIC timezone (DST days are 23 or 25 hours long).
  const tz = req.tenant!.timezone;
  const nextDay = new Date(Date.UTC(y, mo - 1, d + 1));
  const start = zonedWallTimeToUtc(y, mo, d, 0, 0, tz) ?? zonedWallTimeToUtc(y, mo, d, 1, 0, tz)!;
  const end = zonedWallTimeToUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), 0, 0, tz) ?? zonedWallTimeToUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), 1, 0, tz)!;
  const [slots, schedules] = await Promise.all([
    TimeSlot.find({ clinicId, doctorId: req.params.id, status: 'available', startAt: { $gte: new Date(Math.max(start.getTime(), Date.now())), $lt: end } }).sort({ startAt: 1 }).lean(),
    DoctorSchedule.find({ clinicId, doctorId: req.params.id, isActive: true }).lean(),
  ]);
  const open = slots.filter((slot) => slotMatchesActiveSchedule(slot, schedules, tz));
  if (!open.length) {
    // Read-only alarm, never a repair: the daily top-up keeps every bookable calendar a month ahead, so an
    // empty day on a calendar that is also running dry means the top-up stopped. Log it and let the booking
    // page's empty state carry the patient; nothing here writes.
    const furthest = await TimeSlot.findOne({ clinicId, doctorId: req.params.id, status: 'available', startAt: { $gte: new Date() } }).sort({ startAt: -1 }).select('startAt').lean();
    const horizonDays = furthest ? (furthest.startAt.getTime() - Date.now()) / 86400000 : 0;
    if (horizonDays < 7) console.warn('[availability] doctor calendar is running dry', { clinicId: String(clinicId), doctorId: req.params.id, date, horizonDays: Math.round(horizonDays) });
  }
  res.json({ data: open });
}));
