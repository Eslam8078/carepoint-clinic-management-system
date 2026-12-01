import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env.js';

export interface MailMessage { to: string; subject: string; text: string }

/** Test-only outbox so automated tests can read the reset email. Never used in production. */
export const testOutbox: MailMessage[] = [];

let transport: Transporter | undefined;

export function isMailConfigured() { return env.NODE_ENV === 'test' || Boolean(env.SMTP_URL); }

export async function sendMail(message: MailMessage) {
  if (env.NODE_ENV === 'test') { testOutbox.push(message); return; }
  if (!env.SMTP_URL) throw new Error('SMTP_URL is not configured');
  transport ??= nodemailer.createTransport(env.SMTP_URL);
  await transport.sendMail({ from: env.MAIL_FROM, ...message });
}
