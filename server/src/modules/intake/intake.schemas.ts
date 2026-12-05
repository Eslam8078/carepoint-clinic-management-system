import { z } from 'zod';
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const options = z.array(z.string().trim().min(1).max(120)).min(2).max(10)
  .refine((o) => new Set(o.map((x) => x.toLowerCase())).size === o.length, 'Options must be different from each other');
const intakeType = z.enum(['single', 'multi', 'text']);
export const createIntakeQuestionSchema = z.object({
  specialtyId: objectId,
  text: z.string().trim().min(3).max(300),
  textAr: z.string().trim().max(300).optional(),
  optionsAr: z.array(z.string().trim().max(120)).max(10).optional(),
  type: intakeType.optional(),
  options: options.optional(),
  redFlagOptions: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
  allowMultiple: z.boolean().optional(),
  required: z.boolean().optional(),
  order: z.number().int().min(0).max(1000).optional(),
}).strict().superRefine((v, ctx) => {
  const type = v.type ?? (v.allowMultiple ? 'multi' : 'single');
  if (type === 'text') {
    if (v.options?.length) ctx.addIssue({ code: 'custom', message: 'A written-answer question has no answer options', path: ['options'] });
    if (v.redFlagOptions?.length) ctx.addIssue({ code: 'custom', message: 'A written-answer question has no red-flag options', path: ['redFlagOptions'] });
    return;
  }
  if (!v.options) {
    ctx.addIssue({ code: 'custom', message: 'Provide 2 to 10 answer options', path: ['options'] });
    return;
  }
  if (v.redFlagOptions && !v.redFlagOptions.every((o) => v.options!.includes(o))) {
    ctx.addIssue({ code: 'custom', message: 'Red-flag options must be among the answer options', path: ['redFlagOptions'] });
  }
});
export const updateIntakeQuestionSchema = z.object({
  text: z.string().trim().min(3).max(300),
  textAr: z.string().trim().max(300),
  optionsAr: z.array(z.string().trim().max(120)).max(10),
  type: intakeType,
  options: z.array(z.string().trim().min(1).max(120)).max(10),
  redFlagOptions: z.array(z.string().trim().min(1).max(120)).max(10),
  allowMultiple: z.boolean(),
  required: z.boolean(),
  order: z.number().int().min(0).max(1000),
  isActive: z.boolean(),
}).partial().strict();
/** What the patient sends when booking: one entry per question answered. */
export const intakeAnswersSchema = z.array(z.object({
  questionId: objectId,
  answers: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
}).strict()).max(30);
