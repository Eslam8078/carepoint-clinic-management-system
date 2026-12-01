import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Appointment } from '../appointments/appointment.model.js';
import { User } from '../users/user.model.js';
import { Doctor } from '../doctors/doctor.model.js';

export const adminRouter = Router();
adminRouter.get('/dashboard', authenticate, authorize('admin'), asyncHandler(async (_req, res) => {
  const now = new Date();
  const [patients, doctors, totalAppointments, upcomingAppointments, statusCounts] = await Promise.all([
    User.countDocuments({ role: 'patient', isActive: true }),
    (async () => { const activeDoctorIds = await User.find({ role: 'doctor', isActive: true }).distinct('_id'); return Doctor.countDocuments({ userId: { $in: activeDoctorIds }, isAcceptingAppointments: true }); })(),
    Appointment.countDocuments(),
    Appointment.countDocuments({ startAt: { $gte: now }, status: { $in: ['confirmed', 'checked_in'] } }),
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  res.json({ data: { patients, doctors, totalAppointments, upcomingAppointments, statusCounts } });
}));

adminRouter.get('/reports/summary', authenticate, authorize('admin'), asyncHandler(async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [patients, doctors, monthAppointments, completedAppointments, statusCounts] = await Promise.all([
    User.countDocuments({ role: 'patient' }),
    (async () => {
      const activeDoctorIds = await User.find({ role: 'doctor', isActive: true }).distinct('_id');
      return Doctor.countDocuments({ userId: { $in: activeDoctorIds }, isAcceptingAppointments: true });
    })(),
    Appointment.countDocuments({ createdAt: { $gte: monthStart } }),
    Appointment.countDocuments({ status: 'completed' }),
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  res.json({ data: { generatedAt: now.toISOString(), patients, doctors, monthAppointments, completedAppointments, statusCounts } });
}));
