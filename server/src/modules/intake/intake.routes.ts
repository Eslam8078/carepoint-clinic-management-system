import { Router } from 'express';
import mongoose from 'mongoose';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { IntakeQuestion } from './intake.model.js';
import { Specialty } from '../specialties/specialty.model.js';
import { createIntakeQuestionSchema, updateIntakeQuestionSchema } from './intake.schemas.js';
import { questionsForDoctor } from './intake.service.js';

export const intakeRouter = Router();
intakeRouter.use(authenticate, requireTenant);

/** Patient: the questions to show before booking this doctor. */
intakeRouter.get('/questions', authorize('patient'), asyncHandler(async (req, res) => {
  const doctorId = String(req.query.doctorId ?? '');
  if (!mongoose.isValidObjectId(doctorId)) throw new HttpError(400, 'A valid doctorId is required');
  const data = await questionsForDoctor(String(clinicIdOf(req)), doctorId);
  res.json({ data: data.map((q) => ({ _id: q._id, text: q.text, textAr: q.textAr, type: q.type ?? (q.allowMultiple ? 'multi' : 'single'), options: q.options, optionsAr: q.optionsAr ?? [], allowMultiple: q.allowMultiple, required: q.required })) });
}));

/** Admin: manage the clinic's question bank. */
intakeRouter.get('/admin/questions', authorize('admin'), asyncHandler(async (req, res) => {
  res.json({ data: await IntakeQuestion.find({ clinicId: clinicIdOf(req) }).populate('specialtyId', 'name nameAr').sort({ specialtyId: 1, order: 1, createdAt: 1 }).lean() });
}));
intakeRouter.post('/admin/questions', authorize('admin'), asyncHandler(async (req, res) => {
  const input = createIntakeQuestionSchema.parse(req.body);
  const clinicId = clinicIdOf(req);
  if (!await Specialty.exists({ _id: input.specialtyId, clinicId })) throw new HttpError(400, 'Specialty not found in this clinic');
  const type = input.type ?? (input.allowMultiple ? 'multi' : 'single');
  res.status(201).json({ data: await IntakeQuestion.create({ ...input, type, allowMultiple: type === 'multi', options: type === 'text' ? [] : input.options, redFlagOptions: type === 'text' ? [] : input.redFlagOptions, clinicId }) });
}));
intakeRouter.patch('/admin/questions/:id', authorize('admin'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid question identifier');
  const input = updateIntakeQuestionSchema.parse(req.body);
  const patch: Record<string, unknown> = { ...input };
  if (input.type) patch.allowMultiple = input.type === 'multi';
  if (input.type === 'text') { patch.options = []; patch.redFlagOptions = []; }
  const item = await IntakeQuestion.findOneAndUpdate({ _id: req.params.id, clinicId: clinicIdOf(req) }, { $set: patch }, { new: true, runValidators: true }).lean();
  if (!item) throw new HttpError(404, 'Question not found');
  res.json({ data: item });
}));
intakeRouter.delete('/admin/questions/:id', authorize('admin'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid question identifier');
  const item = await IntakeQuestion.findOneAndDelete({ _id: req.params.id, clinicId: clinicIdOf(req) }).lean();
  if (!item) throw new HttpError(404, 'Question not found');
  res.json({ data: { deleted: true } });
}));
