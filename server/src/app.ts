import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { mailStatus } from './modules/auth/mailer.js';
import mongoose from 'mongoose';
import { authRouter } from './modules/auth/auth.routes.js';
import { specialtyRouter } from './modules/specialties/specialty.routes.js';
import { doctorRouter } from './modules/doctors/doctor.routes.js';
import { appointmentRouter } from './modules/appointments/appointment.routes.js';
import { reminderRouter } from './modules/reminders/reminder.routes.js';
import { intakeRouter } from './modules/intake/intake.routes.js';
import { adminRouter } from './modules/reports/admin.routes.js';
import { HttpError } from './utils/httpError.js';
import { managementRouter } from './modules/management/admin-management.routes.js';
import { scheduleRouter } from './modules/schedules/schedule.routes.js';
import { slotTopUpRouter } from './modules/schedules/slot-topup.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { clinicalRouter } from './modules/clinical/clinical.routes.js';
import { paymentRouter, paymentWebhookRouter } from './modules/payments/payment.routes.js';
import { clinicRouter, platformRouter } from './modules/tenancy/tenancy.routes.js';
import { requestContext } from './middleware/request-context.js';

export const app = express();
app.set('trust proxy', 1); // behind Render / Vercel / nginx
app.disable('x-powered-by');
app.use(requestContext);
app.use(helmet({ contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(compression());
app.use(cookieParser());
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use('/api/v1', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use(express.json({ limit: '100kb' }));
app.use('/api/v1/webhooks', rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false }), paymentWebhookRouter);
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use('/api/v1/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false }), authRouter);
app.get('/api/v1/health', (_req, res) => {
  const mail = mailStatus();
  res.json({ data: { status: 'ok', timestamp: new Date().toISOString(), mailConfigured: mail.configured, mailReason: mail.reason, mailDelivery: mail.delivery, paymentsConfigured: Boolean(env.PAYMOB_SECRET_KEY) } });
});
app.get('/api/v1/health/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ data: { status: ready ? 'ready' : 'not_ready', database: ready ? 'connected' : 'disconnected', timestamp: new Date().toISOString() } });
});
app.use('/api/v1/clinics', clinicRouter);
app.use('/api/v1/platform', platformRouter);
app.use('/api/v1/specialties', specialtyRouter);
app.use('/api/v1/admin/manage', managementRouter);
app.use('/api/v1/schedules', scheduleRouter);
app.use('/api/v1/notifications', notificationRouter);
app.use('/api/v1/clinical', clinicalRouter);
app.use('/api/v1/payments', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }), paymentRouter);
app.use('/api/v1/doctors', doctorRouter);
app.use('/api/v1/intake', intakeRouter);
app.use('/api/v1/internal/reminders', reminderRouter);
app.use('/api/v1/internal/slots', slotTopUpRouter);
app.use('/api/v1/appointments', appointmentRouter);
app.use('/api/v1/admin', adminRouter);

app.use((_req, res) => res.status(404).json({ error: { message: 'Route not found' } }));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    return res.status(400).json({ error: { message: 'Validation failed', details: error.flatten(), requestId: _req.requestId } });
  }
  if (error instanceof HttpError) {
    return res.status(error.statusCode).json({ error: { message: error.message, details: error.details, requestId: _req.requestId } });
  }
  if (typeof error === 'object' && error !== null && 'name' in error && (error as {name?: string}).name === 'CastError') {
    return res.status(400).json({ error: { message: 'Invalid resource identifier' } });
  }
  if (typeof error === 'object' && error !== null && 'type' in error && (error as {type?: string}).type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Malformed JSON request body' } });
  }
  if (typeof error === 'object' && error !== null && 'code' in error && (error as {code?: number}).code === 11000) {
    return res.status(409).json({ error: { message: 'A record with this value already exists' } });
  }
  if (env.NODE_ENV !== 'production') console.error({ requestId: _req.requestId, error });
  res.status(500).json({ error: { message: 'An unexpected error occurred', requestId: _req.requestId } });
});
