import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must contain at least 32 characters'),
  JWT_EXPIRES_IN: z.enum(['5m', '10m', '15m', '30m', '1h', '2h', '6h', '12h', '1d', '2d', '7d']).default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  SMTP_URL: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  MAIL_FROM: z.string().default('Carepoint <no-reply@carepoint.local>'),
  APP_ORIGIN: z.string().url().optional(),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  ADMIN_NAME: z.string().default('Clinic Administrator'),
  ADMIN_EMAIL: z.string().email().default('admin@example.com'),
  ADMIN_PASSWORD: z.string().min(12).default('ChangeThisPassword123!'),
  PAYMOB_SECRET_KEY: z.union([z.string().min(1), z.literal('')]).optional(),
  PAYMOB_PUBLIC_KEY: z.union([z.string().min(1), z.literal('')]).optional(),
  PAYMOB_INTEGRATION_ID: z.union([z.string().min(1), z.literal('')]).optional(),
  PAYMOB_HMAC_SECRET: z.union([z.string().min(1), z.literal('')]).optional(),
  PAYMOB_NOTIFICATION_URL: z.union([z.string().url(), z.literal('')]).optional(),
  PAYMOB_REDIRECTION_URL: z.union([z.string().url(), z.literal('')]).optional(),
});

// Lets platforms keep the DB password in its own secret: put <db_password> in MONGODB_URI and set MONGODB_PASSWORD.
const rawEnv = { ...process.env };
if (rawEnv.MONGODB_URI?.includes('<db_password>') && rawEnv.MONGODB_PASSWORD) {
  rawEnv.MONGODB_URI = rawEnv.MONGODB_URI.replace('<db_password>', encodeURIComponent(rawEnv.MONGODB_PASSWORD));
}
const parsed = schema.parse(rawEnv);
if (parsed.NODE_ENV === 'production') {
  if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16 || /replace_with|changeThis/i.test(process.env.ADMIN_PASSWORD)) throw new Error('ADMIN_PASSWORD must be explicitly set to a unique password of at least 16 characters in production');
  if (parsed.ADMIN_EMAIL.toLowerCase() === 'admin@example.com') throw new Error('Set a real administrator email address in production');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 48 || /replace_with|changeThis/i.test(process.env.JWT_SECRET)) throw new Error('Set a unique JWT_SECRET of at least 48 characters in production');
  if (!process.env.CLIENT_ORIGIN) throw new Error('CLIENT_ORIGIN must be explicitly set in production');
}
const paymobValues = [parsed.PAYMOB_SECRET_KEY, parsed.PAYMOB_PUBLIC_KEY, parsed.PAYMOB_INTEGRATION_ID, parsed.PAYMOB_HMAC_SECRET, parsed.PAYMOB_NOTIFICATION_URL, parsed.PAYMOB_REDIRECTION_URL];
if (paymobValues.some(Boolean) && paymobValues.some((value) => !value)) throw new Error('Configure all PAYMOB_* settings together or leave them all empty');
if (parsed.PAYMOB_INTEGRATION_ID && !/^\d+$/.test(parsed.PAYMOB_INTEGRATION_ID)) throw new Error('PAYMOB_INTEGRATION_ID must be numeric');
if (parsed.PAYMOB_HMAC_SECRET && parsed.PAYMOB_HMAC_SECRET.length < 32) throw new Error('PAYMOB_HMAC_SECRET is too short');
export const env = parsed;
