import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { Appointment } from '../appointments/appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { MedicalRecord, Prescription, Invoice, LabOrder, AuditLog, DoctorReview } from './clinical.models.js';
import { canLabOrderTransition, requiresLabResultSummary, type LabOrderStatus } from './clinical-workflow.js';

export const clinicalRouter = Router();
clinicalRouter.use(authenticate, requireTenant);

const money = z.number().finite().min(0).max(10000000).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, 'Amount must have at most two decimal places');
const toCents = (value: number) => Math.round(value * 100);

const recordInput = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  diagnosis: z.string().trim().min(2).max(2000),
  symptoms: z.string().trim().max(3000).optional(),
  notes: z.string().trim().max(5000).optional(),
  allergies: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  vitals: z.object({ bloodPressure: z.string().max(20).optional(), temperatureC: z.number().min(25).max(45).optional(), heartRate: z.number().min(20).max(250).optional(), weightKg: z.number().min(0).max(500).optional(), heightCm: z.number().min(0).max(260).optional() }).optional(),
});

async function currentDoctor(userId: string) {
  const doctor = await Doctor.findOne({ userId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor profile was not found');
  return doctor;
}

async function writeAudit(clinicId: unknown, actorId: string, action: string, resource: string, resourceId: string, patientId?: string, details?: unknown, ipAddress?: string) {
  await AuditLog.create({ clinicId, actorId, action, resource, resourceId, patientId, details, ipAddress });
}

clinicalRouter.get('/timeline', authorize('patient'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const patientId = req.auth!.userId;
  const [appointments, records, prescriptions, labOrders] = await Promise.all([
    Appointment.find({ clinicId, patientId }).select('startAt status reason doctorId').populate({ path: 'doctorId', select: 'userId', populate: { path: 'userId', select: 'fullName' } }).sort({ startAt: -1 }).limit(100).lean(),
    MedicalRecord.find({ clinicId, patientId }).select('diagnosis symptoms createdAt').sort({ createdAt: -1 }).limit(100).lean(),
    Prescription.find({ clinicId, patientId }).select('items createdAt').sort({ createdAt: -1 }).limit(100).lean(),
    LabOrder.find({ clinicId, patientId }).select('tests status resultSummary createdAt').sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  type Entry = { id: string; type: 'appointment' | 'record' | 'prescription' | 'lab'; at: Date; title: string; subtitle?: string; status?: string };
  const entries: Entry[] = [];
  for (const a of appointments) {
    const doctor = a.doctorId as unknown as { userId?: { fullName?: string } } | null;
    entries.push({ id: String(a._id), type: 'appointment', at: a.startAt as Date, title: doctor?.userId?.fullName ?? 'Doctor', subtitle: a.reason || undefined, status: a.status as string });
  }
  for (const r of records) entries.push({ id: String(r._id), type: 'record', at: r.createdAt as Date, title: r.diagnosis, subtitle: (r.symptoms as string) || undefined });
  for (const p of prescriptions) {
    const items = (p.items ?? []) as Array<{ medication: string; dosage: string }>;
    entries.push({ id: String(p._id), type: 'prescription', at: p.createdAt as Date, title: items.map((item) => item.medication).join(', ') || 'Prescription', subtitle: items.map((item) => `${item.medication} ${item.dosage}`).join(' · ') });
  }
  for (const l of labOrders) entries.push({ id: String(l._id), type: 'lab', at: l.createdAt as Date, title: (l.tests ?? []).map((t: { name: string }) => t.name).join(', ') || 'Lab test', subtitle: (l.resultSummary as string) || undefined, status: l.status as string });
  entries.sort((a, b) => b.at.getTime() - a.at.getTime());
  await writeAudit(clinicId, patientId, 'list', 'patient_timeline', 'collection', patientId, { count: entries.length }, req.ip);
  res.json({ data: entries.slice(0, 100) });
}));

clinicalRouter.get('/records', asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'patient') filter.patientId = req.auth!.userId;
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  if (typeof req.query.patientId === 'string' && req.auth!.role === 'admin') filter.patientId = req.query.patientId;
  const records = await MedicalRecord.find(filter).populate('patientId', 'fullName email').populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } }).sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'list', 'medical_record', 'collection', req.auth!.role === 'patient' ? req.auth!.userId : undefined, { count: records.length }, req.ip);
  res.json({ data: records });
}));

clinicalRouter.post('/records', authorize('doctor'), asyncHandler(async (req, res) => {
  const input = recordInput.parse(req.body);
  const doctor = await currentDoctor(req.auth!.userId);
  const session = await mongoose.startSession();
  try {
    let record: unknown;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({ _id: input.appointmentId, clinicId: clinicIdOf(req), doctorId: doctor._id, status: 'completed' }).select('patientId').session(session).lean();
      if (!appointment) throw new HttpError(403, 'A completed appointment with this patient is required');
      const [created] = await MedicalRecord.create([{ ...input, clinicId: clinicIdOf(req), doctorId: doctor._id, patientId: appointment.patientId }], { session });
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'create',
        resource: 'medical_record',
        resourceId: String(created._id),
        patientId: appointment.patientId,
        ipAddress: req.ip,
      }], { session });
      record = created;
    });
    res.status(201).json({ data: record });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/records/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record identifier');
  const filter: Record<string, unknown> = { _id: req.params.id, clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'patient') filter.patientId = req.auth!.userId;
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  const record = await MedicalRecord.findOne(filter).populate('patientId', 'fullName email').populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } }).lean();
  if (!record) throw new HttpError(404, 'Medical record not found');
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'read', 'medical_record', String(record._id), String(record.patientId), undefined, req.ip);
  res.json({ data: record });
}));

clinicalRouter.post('/prescriptions', authorize('doctor'), asyncHandler(async (req, res) => {
  const input = z.object({ medicalRecordId: z.string().regex(/^[a-f\d]{24}$/i), items: z.array(z.object({ medication: z.string().trim().min(1).max(160), dosage: z.string().trim().min(1).max(120), frequency: z.string().trim().min(1).max(120), duration: z.string().trim().min(1).max(120), instructions: z.string().max(500).optional() })).min(1).max(30), notes: z.string().max(2000).optional() }).parse(req.body);
  const doctor = await currentDoctor(req.auth!.userId);
  const session = await mongoose.startSession();
  try {
    let prescription: unknown;
    await session.withTransaction(async () => {
      const record = await MedicalRecord.findOne({ _id: input.medicalRecordId, clinicId: clinicIdOf(req), doctorId: doctor._id }).select('patientId').session(session).lean();
      if (!record) throw new HttpError(404, 'Medical record not found');
      const [created] = await Prescription.create([{ ...input, clinicId: clinicIdOf(req), doctorId: doctor._id, patientId: record.patientId }], { session });
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'create',
        resource: 'prescription',
        resourceId: String(created._id),
        patientId: record.patientId,
        ipAddress: req.ip,
      }], { session });
      prescription = created;
    });
    res.status(201).json({ data: prescription });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/prescriptions', asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'patient') filter.patientId = req.auth!.userId;
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  const prescriptions = await Prescription.find(filter).populate('patientId', 'fullName').sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'list', 'prescription', 'collection', req.auth!.role === 'patient' ? req.auth!.userId : undefined, { count: prescriptions.length }, req.ip);
  res.json({ data: prescriptions });
}));

clinicalRouter.post('/lab-orders', authorize('doctor'), asyncHandler(async (req, res) => {
  const input = z.object({ medicalRecordId: z.string().regex(/^[a-f\d]{24}$/i), tests: z.array(z.object({ name: z.string().trim().min(1).max(160), instructions: z.string().max(500).optional() })).min(1).max(30) }).parse(req.body);
  const doctor = await currentDoctor(req.auth!.userId);
  const session = await mongoose.startSession();
  try {
    let order: unknown;
    await session.withTransaction(async () => {
      const record = await MedicalRecord.findOne({ _id: input.medicalRecordId, clinicId: clinicIdOf(req), doctorId: doctor._id }).select('patientId').session(session).lean();
      if (!record) throw new HttpError(404, 'Medical record not found');
      const [created] = await LabOrder.create([{ ...input, clinicId: clinicIdOf(req), doctorId: doctor._id, patientId: record.patientId }], { session });
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'create',
        resource: 'lab_order',
        resourceId: String(created._id),
        patientId: record.patientId,
        ipAddress: req.ip,
      }], { session });
      order = created;
    });
    res.status(201).json({ data: order });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/lab-orders', asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'patient') filter.patientId = req.auth!.userId;
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  const labOrders = await LabOrder.find(filter).select('-resultFileUrl').populate('patientId', 'fullName').sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'list', 'lab_order', 'collection', req.auth!.role === 'patient' ? req.auth!.userId : undefined, { count: labOrders.length }, req.ip);
  res.json({ data: labOrders });
}));

clinicalRouter.patch('/lab-orders/:id/result', authorize('doctor', 'admin'), asyncHandler(async (req, res) => {
  const input = z.object({
    status: z.enum(['sample_collected', 'processing', 'completed']),
    resultSummary: z.string().trim().max(3000).optional(),
  }).strict().parse(req.body);
  const filter: Record<string, unknown> = { _id: req.params.id, clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  if (!requiresLabResultSummary(input.status, input.resultSummary)) {
    throw new HttpError(400, 'A result summary is required to complete a laboratory order');
  }
  const session = await mongoose.startSession();
  try {
    let order: unknown;
    await session.withTransaction(async () => {
      const current = await LabOrder.findOne(filter).select('status patientId').session(session).lean();
      if (!current) throw new HttpError(404, 'Lab order not found');
      if (!canLabOrderTransition(current.status as LabOrderStatus, input.status)) {
        throw new HttpError(409, `Cannot change laboratory order from ${current.status} to ${input.status}`);
      }
      const update: Record<string, unknown> = { status: input.status };
      if (input.resultSummary !== undefined) update.resultSummary = input.resultSummary;
      if (input.status === 'completed') update.completedAt = new Date();
      const updated = await LabOrder.findOneAndUpdate(
        { ...filter, status: current.status },
        { $set: update },
        { new: true, runValidators: true, session },
      ).select('-resultFileUrl');
      if (!updated) throw new HttpError(409, 'Laboratory order status changed. Refresh and try again.');
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'update_result',
        resource: 'lab_order',
        resourceId: String(updated._id),
        patientId: updated.patientId,
        details: { from: current.status, to: input.status },
        ipAddress: req.ip,
      }], { session });
      order = updated;
    });
    res.json({ data: order });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.post('/invoices', authorize('admin'), asyncHandler(async (req, res) => {
  const input = z.object({
    appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
    items: z.array(z.object({
      description: z.string().trim().min(1).max(160),
      quantity: z.number().int().min(1).max(1000),
      unitPrice: money,
    }).strict()).min(1).max(50),
    discount: money.optional(),
  }).strict().parse(req.body);
  const subtotalCents = input.items.reduce((sum, item) => sum + item.quantity * toCents(item.unitPrice), 0);
  const discountCents = toCents(input.discount ?? 0);
  if (!Number.isSafeInteger(subtotalCents) || discountCents > subtotalCents) throw new HttpError(400, 'Discount cannot exceed subtotal');
  const subtotal = subtotalCents / 100;
  const discount = discountCents / 100;
  const total = (subtotalCents - discountCents) / 100;
  const session = await mongoose.startSession();
  try {
    let invoice: unknown;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({ _id: input.appointmentId, clinicId: clinicIdOf(req), status: 'completed' }).select('patientId').session(session).lean();
      if (!appointment) throw new HttpError(404, 'Completed appointment not found');
      const [created] = await Invoice.create([{
        clinicId: clinicIdOf(req),
        appointmentId: input.appointmentId,
        items: input.items,
        patientId: appointment.patientId,
        invoiceNumber: `CP-${new mongoose.Types.ObjectId().toString().slice(-12).toUpperCase()}`,
        subtotal,
        discount,
        total,
      }], { session });
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'create',
        resource: 'invoice',
        resourceId: String(created._id),
        patientId: appointment.patientId,
        ipAddress: req.ip,
      }], { session });
      invoice = created;
    });
    res.status(201).json({ data: invoice });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/invoices', asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  const filter = req.auth!.role === 'patient' ? { clinicId, patientId: req.auth!.userId } : req.auth!.role === 'doctor' ? { _id: { $exists: false } } : { clinicId };
  const invoices = await Invoice.find(filter).populate('patientId', 'fullName').sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'list', 'invoice', 'collection', req.auth!.role === 'patient' ? req.auth!.userId : undefined, { count: invoices.length }, req.ip);
  res.json({ data: invoices });
}));

clinicalRouter.post('/invoices/:id/payments', authorize('admin'), asyncHandler(async (req, res) => {
  const input = z.object({
    amount: money.refine((value) => value > 0, 'Payment amount must be greater than zero'),
    method: z.enum(['cash', 'card', 'bank_transfer']),
    reference: z.string().trim().max(120).optional(),
  }).strict().parse(req.body);
  const payment = { ...input, receivedBy: new mongoose.Types.ObjectId(req.auth!.userId), paidAt: new Date() };
  const session = await mongoose.startSession();
  try {
    let invoice: unknown;
    await session.withTransaction(async () => {
      const updated = await Invoice.findOneAndUpdate(
        { _id: req.params.id, clinicId: clinicIdOf(req), status: { $in: ['unpaid', 'partial'] }, $expr: { $lte: [{ $add: ['$paidAmount', input.amount] }, '$total'] } },
        [
          { $set: { paidAmount: { $add: ['$paidAmount', input.amount] }, payments: { $concatArrays: ['$payments', [{ $literal: payment }]] } } },
          { $set: { status: { $cond: [{ $gte: ['$paidAmount', '$total'] }, 'paid', 'partial'] } } },
        ],
        { new: true, session },
      );
      if (!updated) throw new HttpError(409, 'Invoice is unavailable or payment exceeds the outstanding balance');
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'record_payment',
        resource: 'invoice',
        resourceId: String(updated._id),
        patientId: updated.patientId,
        details: { amount: input.amount, method: input.method, reference: input.reference },
        ipAddress: req.ip,
      }], { session });
      invoice = updated;
    });
    res.json({ data: invoice });
  } finally {
    await session.endSession();
  }
}));



clinicalRouter.post('/reviews', authorize('patient'), asyncHandler(async (req, res) => {
  const input = z.object({ appointmentId: z.string().regex(/^[a-f\d]{24}$/i), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1200).optional() }).parse(req.body);
  const session = await mongoose.startSession();
  try {
    let review: unknown;
    await session.withTransaction(async () => {
      const appointment = await Appointment.findOne({ _id: input.appointmentId, clinicId: clinicIdOf(req), patientId: req.auth!.userId, status: 'completed' }).select('doctorId patientId').session(session).lean();
      if (!appointment) throw new HttpError(400, 'A completed appointment is required to review a doctor');
      const [created] = await DoctorReview.create([{ ...input, clinicId: clinicIdOf(req), patientId: appointment.patientId, doctorId: appointment.doctorId }], { session });
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: 'create',
        resource: 'doctor_review',
        resourceId: String(created._id),
        patientId: appointment.patientId,
        ipAddress: req.ip,
      }], { session });
      review = created;
    });
    res.status(201).json({ data: review });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/reviews', asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { clinicId: clinicIdOf(req) };
  if (req.auth!.role === 'patient') filter.patientId = req.auth!.userId;
  if (req.auth!.role === 'doctor') filter.doctorId = (await currentDoctor(req.auth!.userId))._id;
  if (req.auth!.role === 'doctor') filter.status = 'approved';
  const reviews = await DoctorReview.find(filter).populate('patientId', 'fullName').populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } }).sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(clinicIdOf(req), req.auth!.userId, 'list', 'doctor_review', 'collection', req.auth!.role === 'patient' ? req.auth!.userId : undefined, { count: reviews.length }, req.ip);
  res.json({ data: reviews });
}));

clinicalRouter.patch('/reviews/:id/moderation', authorize('admin'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid review identifier');
  const input = z.object({ status: z.enum(['approved', 'rejected']) }).strict().parse(req.body);
  const session = await mongoose.startSession();
  try {
    let review: unknown;
    await session.withTransaction(async () => {
      const updated = await DoctorReview.findOneAndUpdate(
        { _id: req.params.id, clinicId: clinicIdOf(req) },
        { $set: { status: input.status, moderatedBy: req.auth!.userId, moderatedAt: new Date() } },
        { new: true, runValidators: true, session },
      );
      if (!updated) throw new HttpError(404, 'Review not found');
      await AuditLog.create([{
        clinicId: clinicIdOf(req),
        actorId: req.auth!.userId,
        action: `review_${input.status}`,
        resource: 'doctor_review',
        resourceId: String(updated._id),
        patientId: updated.patientId,
        ipAddress: req.ip,
      }], { session });
      review = updated;
    });
    res.json({ data: review });
  } finally {
    await session.endSession();
  }
}));

clinicalRouter.get('/audit-logs', authorize('admin'), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const [data, total] = await Promise.all([AuditLog.find({ clinicId: clinicIdOf(req) }).populate('actorId', 'fullName email').populate('patientId', 'fullName').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), AuditLog.countDocuments({ clinicId: clinicIdOf(req) })]);
  res.json({ data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

// ---- Deletions. Each one refuses while something still depends on the row. ----

/** A medical record can be deleted only when nothing was prescribed, ordered or invoiced from it. */
clinicalRouter.delete('/records/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record identifier');
  const record = await MedicalRecord.findOne({ _id: req.params.id, clinicId });
  if (!record) throw new HttpError(404, 'Medical record not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await currentDoctor(req.auth!.userId);
    if (String(record.doctorId) !== String(doctor._id)) throw new HttpError(403, 'You can only delete records you wrote');
  }
  const [prescriptions, labOrders, invoices] = await Promise.all([
    Prescription.countDocuments({ clinicId, medicalRecordId: record._id }),
    LabOrder.countDocuments({ clinicId, medicalRecordId: record._id }),
    Invoice.countDocuments({ clinicId, appointmentId: record.appointmentId }),
  ]);
  if (prescriptions > 0 || labOrders > 0 || invoices > 0) {
    throw new HttpError(409, `This record still has ${prescriptions} prescription(s), ${labOrders} lab order(s) and ${invoices} invoice(s). Delete those first.`);
  }
  await MedicalRecord.deleteOne({ _id: record._id, clinicId });
  await writeAudit(clinicId, req.auth!.userId, 'delete', 'medical_record', String(record._id), String(record.patientId), undefined, req.ip);
  res.json({ data: { deleted: true } });
}));

/** A prescription can be removed outright; it is a single document with no dependants. */
clinicalRouter.delete('/prescriptions/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid prescription identifier');
  const prescription = await Prescription.findOne({ _id: req.params.id, clinicId });
  if (!prescription) throw new HttpError(404, 'Prescription not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await currentDoctor(req.auth!.userId);
    if (String(prescription.doctorId) !== String(doctor._id)) throw new HttpError(403, 'You can only delete prescriptions you wrote');
  }
  await Prescription.deleteOne({ _id: prescription._id, clinicId });
  await writeAudit(clinicId, req.auth!.userId, 'delete', 'prescription', String(prescription._id), String(prescription.patientId), undefined, req.ip);
  res.json({ data: { deleted: true } });
}));

/** A lab order can be deleted only while no sample has been processed. */
clinicalRouter.delete('/lab-orders/:id', authorize('admin', 'doctor'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid lab order identifier');
  const labOrder = await LabOrder.findOne({ _id: req.params.id, clinicId });
  if (!labOrder) throw new HttpError(404, 'Lab order not found');
  if (req.auth!.role === 'doctor') {
    const doctor = await currentDoctor(req.auth!.userId);
    if (String(labOrder.doctorId) !== String(doctor._id)) throw new HttpError(403, 'You can only delete lab orders you requested');
  }
  if (!['requested', 'cancelled'].includes(labOrder.status)) {
    throw new HttpError(409, 'This lab order is already in progress or completed, so it stays in the record.');
  }
  await LabOrder.deleteOne({ _id: labOrder._id, clinicId });
  await writeAudit(clinicId, req.auth!.userId, 'delete', 'lab_order', String(labOrder._id), String(labOrder.patientId), undefined, req.ip);
  res.json({ data: { deleted: true } });
}));

/** An invoice with money recorded against it is never deleted; void it instead. */
clinicalRouter.delete('/invoices/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const clinicId = clinicIdOf(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid invoice identifier');
  const invoice = await Invoice.findOne({ _id: req.params.id, clinicId });
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  if ((invoice.payments ?? []).length > 0 || invoice.paidAmount > 0) {
    throw new HttpError(409, 'This invoice already has a payment recorded, so it cannot be deleted. Void it instead.');
  }
  await Invoice.deleteOne({ _id: invoice._id, clinicId });
  await writeAudit(clinicId, req.auth!.userId, 'delete', 'invoice', String(invoice._id), String(invoice.patientId), undefined, req.ip);
  res.json({ data: { deleted: true } });
}));
