import { Router } from 'express';
import { Specialty } from './specialty.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authenticate, requireTenant, clinicIdOf } from '../../middleware/authenticate.js';
export const specialtyRouter = Router();
specialtyRouter.get('/', authenticate, requireTenant, asyncHandler(async (req, res) => {
  const items = await Specialty.find({ clinicId: clinicIdOf(req), isActive: true }).sort({ name: 1 }).lean();
  res.json({ data: items });
}));
