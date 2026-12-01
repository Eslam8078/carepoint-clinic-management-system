import { Router } from 'express';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Appointment } from '../appointments/appointment.model.js';
import { User } from '../users/user.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { ClinicMembership } from '../tenancy/tenancy.models.js';
import { Invoice } from '../clinical/clinical.models.js';

export const adminRouter = Router();
adminRouter.use(authenticate, requireTenant, authorize('admin'));

async function clinicCounts(clinicId: ReturnType<typeof clinicIdOf>) {
  const [patients, doctorUserIds] = await Promise.all([
    ClinicMembership.countDocuments({ clinicId, role: 'patient', status: 'active' }),
    ClinicMembership.find({ clinicId, role: 'doctor', status: 'active' }).distinct('userId'),
  ]);
  const activeUsers = await User.find({ _id: { $in: doctorUserIds }, isActive: true }).distinct('_id');
  const doctors = await Doctor.countDocuments({ userId: { $in: activeUsers }, isAcceptingAppointments: true });
  return { patients, doctors };
}

adminRouter.get('/dashboard', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const now = new Date();
  const [counts, totalAppointments, upcomingAppointments, statusCounts] = await Promise.all([
    clinicCounts(clinicId),
    Appointment.countDocuments({ clinicId }),
    Appointment.countDocuments({ clinicId, startAt: { $gte: now }, status: { $in: ['confirmed', 'checked_in'] } }),
    Appointment.aggregate([{ $match: { clinicId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  res.json({ data: { ...counts, totalAppointments, upcomingAppointments, statusCounts } });
}));

adminRouter.get('/reports/summary', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [counts, monthAppointments, completedAppointments, statusCounts, revenue] = await Promise.all([
    clinicCounts(clinicId),
    Appointment.countDocuments({ clinicId, createdAt: { $gte: monthStart } }),
    Appointment.countDocuments({ clinicId, status: 'completed' }),
    Appointment.aggregate([{ $match: { clinicId } }, { $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Invoice.aggregate([{ $match: { clinicId, status: { $ne: 'void' } } }, { $group: { _id: null, invoiced: { $sum: '$total' }, collected: { $sum: '$paidAmount' } } }]),
  ]);
  res.json({ data: { generatedAt: now.toISOString(), ...counts, monthAppointments, completedAppointments, statusCounts, invoicedTotal: revenue[0]?.invoiced ?? 0, collectedTotal: revenue[0]?.collected ?? 0 } });
}));
