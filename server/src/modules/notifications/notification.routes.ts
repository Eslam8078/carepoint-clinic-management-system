import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HttpError } from '../../utils/httpError.js';
import { Notification } from './notification.model.js';

export const notificationRouter = Router();
notificationRouter.use(authenticate);

notificationRouter.get('/', asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const userId = req.auth!.userId;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ userId, readAt: { $exists: false } }),
  ]);
  res.json({ data: { notifications, unreadCount } });
}));

notificationRouter.patch('/read-all', asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ userId: req.auth!.userId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  res.json({ data: { updated: result.modifiedCount } });
}));

notificationRouter.patch('/:id/read', asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(req.params.id);
  const item = await Notification.findOneAndUpdate({ _id: id, userId: req.auth!.userId }, { $set: { readAt: new Date() } }, { new: true }).lean();
  if (!item) throw new HttpError(404, 'Notification not found');
  res.json({ data: item });
}));
