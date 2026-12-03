import { z } from 'zod';
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const options = z.array(z.string().trim().min(1).max(120)).min(2).max(10)
  .refine((o) => new Set(o.map((x) => x.toLowerCase())).size === o.length, 'Options must be different from each other');
export const createIntakeQuestionSchema = z.object({
  specialtyId: objectId,
  text: z.string().trim().min(3).max(300),
  options,
  redFlagOptions: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
  allowMultiple: z.boolean().optional(),
  required: z.boolean().optional(),
  order: z.number().int().min(0).max(1000).optional(),
}).strict().refine((v) => !v.redFlagOptions || v.redFlagOptions.every((o) => v.options.includes(o)), { message: 'Red-flag options must be among the answer options', path: ['redFlagOptions'] });
export const updateIntakeQuestionSchema = z.object({
  text: z.string().trim().min(3).max(300),
  options,
  redFlagOptions: z.array(z.string().trim().min(1).max(120)).max(10),
  allowMultiple: z.boolean(),
  required: z.boolean(),
  order: z.number().int().min(0).max(1000),
  isActive: z.boolean(),
}).partial().strict();
/** What the patient sends when booking: one entry per question answered. */
export const intakeAnswersSchema = z.array(z.object({
  questionId: objectId,
  answers: z.array(z.string().trim().min(1).max(120)).min(1).max(10),
}).strict()).max(30);
