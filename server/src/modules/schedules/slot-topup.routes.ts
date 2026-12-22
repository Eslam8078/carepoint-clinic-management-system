import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { topUpUpcomingSlots } from './slot-topup.service.js';

export const slotTopUpRouter = Router();

function authorised(header: string | undefined) {
  if (!env.CRON_SECRET) return false;
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by the daily scheduler (Vercel sends GET with the CRON_SECRET bearer token). */
const handler = asyncHandler(async (req, res) => {
  if (!env.CRON_SECRET) return void res.status(503).json({ error: { message: 'Slot top-up is not configured (CRON_SECRET missing)' } });
  if (!authorised(req.headers.authorization)) return void res.status(401).json({ error: { message: 'Unauthorized' } });
  res.json({ data: await topUpUpcomingSlots() });
});

slotTopUpRouter.get('/run', handler);
slotTopUpRouter.post('/run', handler);
