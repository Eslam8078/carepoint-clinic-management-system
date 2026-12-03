import { z } from 'zod';
import { intakeAnswersSchema } from '../intake/intake.schemas.js';
export const bookAppointmentSchema = z.object({
  timeSlotId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.string().trim().max(500).optional(),
  intakeAnswers: intakeAnswersSchema.optional(),
}).strict();
export const cancelAppointmentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
}).strict();

export const rescheduleAppointmentSchema = z.object({
  timeSlotId: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();

export const appointmentHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
