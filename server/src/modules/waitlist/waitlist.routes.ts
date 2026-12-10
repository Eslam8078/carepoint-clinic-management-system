import { Router } from 'express';
import { authenticate, requireTenant, authorize, clinicIdOf } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { joinWaitlistSchema, waitlistQuerySchema } from './waitlist.schemas.js';
import * as service from './waitlist.service.js';

export const waitlistRouter = Router();
waitlistRouter.use(authenticate, requireTenant);

/** Patient: take a place on a full day. */
waitlistRouter.post('/', authorize('patient'), asyncHandler(async (req, res) => {
  const input = joinWaitlistSchema.parse(req.body ?? {});
  const result = await service.join(String(clinicIdOf(req)), req.auth!.userId, input.doctorId, input.date);
  res.status(result.created ? 201 : 200).json({ data: { ...result.entry, openSlots: result.openSlots, created: result.created } });
}));

/** Patient: my places. */
waitlistRouter.get('/my', authorize('patient'), asyncHandler(async (req, res) => {
  res.json({ data: await service.mine(String(clinicIdOf(req)), req.auth!.userId) });
}));

waitlistRouter.delete('/:id', authorize('patient'), asyncHandler(async (req, res) => {
  if (!service.isObjectId(req.params.id)) throw new HttpError(400, 'Invalid waitlist identifier');
  res.json({ data: await service.leave(String(clinicIdOf(req)), req.auth!.userId, req.params.id) });
}));

/** Admin: who is waiting, optionally for one day. */
waitlistRouter.get('/admin/all', authorize('admin'), asyncHandler(async (req, res) => {
  const query = waitlistQuerySchema.parse(req.query);
  res.json({ data: await service.forClinic(String(clinicIdOf(req)), query.date) });
}));
