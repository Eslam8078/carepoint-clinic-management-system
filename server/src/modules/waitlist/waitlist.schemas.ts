import { z } from 'zod';
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date');

export const joinWaitlistSchema = z.object({ doctorId: objectId, date: day }).strict();
export const waitlistQuerySchema = z.object({ date: day.optional() }).strict();
