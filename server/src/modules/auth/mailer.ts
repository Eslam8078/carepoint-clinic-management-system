import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';

export interface MailMessage { to: string; subject: string; text: string }

/** Test-only outbox so automated tests can read the reset email. Never used in production. */
export const testOutbox: MailMessage[] = [];

let transport: Transporter | undefined;

/**
 * A sender address on a real domain is part of being configured: mail from a `.local`
 * placeholder is rejected or spam-foldered by every provider, so we do not pretend it works.
 */
function senderAddressIsUsable() {
  const match = /<([^>]+)>/.exec(env.MAIL_FROM);
  const address = (match ? match[1] : env.MAIL_FROM).trim().toLowerCase();
  if (!address.includes('@')) return false;
  const domain = address.split('@')[1];
  return Boolean(domain) && !domain.endsWith('.local') && !domain.endsWith('.invalid') && !domain.endsWith('.example');
}

export type MailStatus = { configured: boolean; reason: 'ok' | 'no_transport' | 'sender_address_not_set'; delivery: 'ok' | 'failing'; lastError?: string };

/** A failed send is remembered so the app can stop promising mail that is not going out. */
let lastFailure: { at: number; message: string } | null = null;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;

export function mailStatus(): MailStatus {
  if (env.NODE_ENV === 'test') return { configured: true, reason: 'ok', delivery: 'ok' };
  const failing = lastFailure && Date.now() - lastFailure.at < FAILURE_WINDOW_MS;
  const delivery = failing ? 'failing' : 'ok';
  const lastError = failing ? lastFailure!.message : undefined;
  const hasTransport = Boolean(env.SMTP_URL || (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS));
  if (!hasTransport) return { configured: false, reason: 'no_transport', delivery, lastError };
  if (!senderAddressIsUsable()) return { configured: false, reason: 'sender_address_not_set', delivery, lastError };
  return { configured: true, reason: 'ok', delivery, lastError };
}

export function isMailConfigured() { return mailStatus().configured; }

export async function sendMail(message: MailMessage) {
  if (env.NODE_ENV === 'test') { testOutbox.push(message); return; }
  if (!isMailConfigured()) throw new Error('Email is not configured');
  transport ??= env.SMTP_URL
    ? nodemailer.createTransport(env.SMTP_URL)
    : nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } });
  try {
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
    lastFailure = null;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    lastFailure = { at: Date.now(), message: detail };
    throw new HttpError(502, `Email delivery failed: ${detail}`);
  }
}
