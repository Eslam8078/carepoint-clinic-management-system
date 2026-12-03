import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { runDueReminders } from './reminder.service.js';

export const reminderRouter = Router();

function authorised(header: string | undefined) {
  if (!env.CRON_SECRET) return false;
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by a scheduler (Vercel Cron sends GET with the CRON_SECRET bearer token). */
const handler = asyncHandler(async (req, res) => {
  if (!env.CRON_SECRET) return void res.status(503).json({ error: { message: 'Reminders are not configured (CRON_SECRET missing)' } });
  if (!authorised(req.headers.authorization)) return void res.status(401).json({ error: { message: 'Unauthorized' } });
  res.json({ data: await runDueReminders() });
});
reminderRouter.get('/run', handler);
reminderRouter.post('/run', handler);
