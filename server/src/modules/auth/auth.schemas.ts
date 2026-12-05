import { z } from 'zod';

export const phoneSchema = z.string().trim().max(30).refine((value) => {
  if (!value) return true;
  if (!/^[+\d().\s-]+$/.test(value)) return false;
  const digitCount = value.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
}, { message: 'Enter a valid phone number using 7 to 15 digits' });

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100, 'Full name is too long'),
  email: z.string().trim().email('Enter a valid email address').max(254),
  password: z.string().min(12, 'Password must be at least 12 characters').max(128, 'Password is too long'),
  phone: phoneSchema.optional(),
  clinicId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(254),
  password: z.string().min(1, 'Enter your password').max(128),
}).strict();

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100, 'Full name is too long').optional(),
  phone: phoneSchema.optional(),
  preferredLanguage: z.enum(['ar', 'en']).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one profile field to update' });

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: z.string().min(12, 'New password must be at least 12 characters').max(128, 'Password is too long'),
}).strict().refine((value) => value.currentPassword !== value.newPassword, { message: 'New password must be different from the current password' });
