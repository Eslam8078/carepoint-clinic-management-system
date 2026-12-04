import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env.js';

export interface MailMessage { to: string; subject: string; text: string }

/** Test-only outbox so automated tests can read the reset email. Never used in production. */
export const testOutbox: MailMessage[] = [];

let transport: Transporter | undefined;

export function isMailConfigured() { return env.NODE_ENV === 'test' || Boolean(env.SMTP_URL || (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS)); }

export async function sendMail(message: MailMessage) {
  if (env.NODE_ENV === 'test') { testOutbox.push(message); return; }
  if (!isMailConfigured()) throw new Error('Email is not configured');
  transport ??= env.SMTP_URL
    ? nodemailer.createTransport(env.SMTP_URL)
    : nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } });
  await transport.sendMail({ from: env.MAIL_FROM, ...message });
}
