import { Router } from 'express';
import { Specialty } from './specialty.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
export const specialtyRouter = Router();
specialtyRouter.get('/', asyncHandler(async (_req, res) => {
  const items = await Specialty.find({ isActive: true }).sort({ name: 1 }).lean();
  res.json({ data: items });
}));
