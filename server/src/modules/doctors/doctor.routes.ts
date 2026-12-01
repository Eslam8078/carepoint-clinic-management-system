import { Router } from 'express';
import { Doctor } from './doctor.model.js';
import { User } from '../users/user.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { DoctorSchedule } from '../schedules/schedule.model.js';
import { slotMatchesActiveSchedule } from '../schedules/schedule-availability.js';
import { Appointment } from '../appointments/appointment.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { DoctorReview, AuditLog } from '../clinical/clinical.models.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { z } from 'zod';

export const doctorRouter = Router();


doctorRouter.get('/me/profile', authenticate, authorize('doctor'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).populate('specialtyIds', 'name').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  res.json({ data: doctor });
}));

doctorRouter.get('/me/statistics', authenticate, authorize('doctor'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.auth!.userId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  const now = new Date();
  const [totalAppointments, upcomingAppointments, completedVisits, distinctPatients, ratings] = await Promise.all([
    Appointment.countDocuments({ doctorId: doctor._id }),
    Appointment.countDocuments({ doctorId: doctor._id, status: 'confirmed', startAt: { $gt: now } }),
    Appointment.countDocuments({ doctorId: doctor._id, status: 'completed' }),
    Appointment.distinct('patientId', { doctorId: doctor._id }),
    DoctorReview.aggregate([
      { $match: { doctorId: doctor._id, status: 'approved' } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
    ]),
  ]);
  res.json({ data: {
    totalAppointments,
    upcomingAppointments,
    completedVisits,
    uniquePatients: distinctPatients.length,
    averageRating: ratings[0] ? Number(ratings[0].averageRating.toFixed(1)) : 0,
    reviewCount: ratings[0]?.reviewCount ?? 0,
  } });
}));

doctorRouter.patch('/me/profile', authenticate, authorize('doctor'), asyncHandler(async (req, res) => {
  const input = z.object({
    bio: z.string().trim().max(2000).optional(),
    consultationDurationMinutes: z.number().int().min(10).max(180).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one professional profile field' }).parse(req.body);
  const doctor = await Doctor.findOneAndUpdate(
    { userId: req.auth!.userId },
    { $set: input },
    { new: true, runValidators: true },
  ).populate('specialtyIds', 'name').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  await AuditLog.create({ actorId: req.auth!.userId, action: 'doctor_profile_updated', resource: 'doctor_profile', resourceId: String(doctor._id), details: { changedFields: Object.keys(input) }, ipAddress: req.ip });
  res.json({ data: doctor });
}));


doctorRouter.get('/', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
  const filter: Record<string, unknown> = { isAcceptingAppointments: true };
  const activeUsers = await User.find({ role: 'doctor', isActive: true }).distinct('_id');
  filter.userId = { $in: activeUsers };
  if (typeof req.query.specialtyId === 'string') filter.specialtyIds = req.query.specialtyId;
  const [items, total] = await Promise.all([
    Doctor.find(filter).populate({ path: 'userId', select: 'fullName' }).populate('specialtyIds', 'name')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Doctor.countDocuments(filter),
  ]);
  const ratings = await DoctorReview.aggregate([{ $match: { status: 'approved', doctorId: { $in: items.map(item => item._id) } } }, { $group: { _id: '$doctorId', averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } }]);
  const ratingByDoctor = new Map(ratings.map(item => [String(item._id), { averageRating: Number(item.averageRating.toFixed(1)), reviewCount: item.reviewCount }]));
  res.json({ data: items.map(item => ({ ...item, rating: ratingByDoctor.get(String(item._id)) ?? { averageRating: 0, reviewCount: 0 } })), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

doctorRouter.get('/:id/availability', asyncHandler(async (req, res) => {
  const date = String(req.query.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'date must use YYYY-MM-DD');
  const doctor = await Doctor.findOne({ _id: req.params.id, isAcceptingAppointments: true }).select('userId').lean();
  if (!doctor || !(await User.exists({ _id: doctor.userId, role: 'doctor', isActive: true }))) throw new HttpError(404, 'Doctor not found or not accepting appointments');
  const start = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw new HttpError(400, 'Invalid date');
  const end = new Date(start.getTime() + 86400000);
  const [slots, schedules] = await Promise.all([
    TimeSlot.find({
      doctorId: req.params.id, status: 'available', startAt: { $gte: new Date(Math.max(start.getTime(), Date.now())), $lt: end },
    }).sort({ startAt: 1 }).lean(),
    DoctorSchedule.find({ doctorId: req.params.id, isActive: true }).lean(),
  ]);
  res.json({ data: slots.filter((slot) => slotMatchesActiveSchedule(slot, schedules)) });
}));
