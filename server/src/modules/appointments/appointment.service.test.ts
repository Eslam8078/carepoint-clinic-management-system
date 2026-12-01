import { canAdminTransition, canDoctorTransition, canMarkNoShow } from './appointment-status.js';
import { describe, expect, it } from 'vitest';
import { appointmentHistoryQuerySchema, bookAppointmentSchema, rescheduleAppointmentSchema } from './appointment.schemas.js';

describe('appointment request validation', () => {
  it('accepts a valid slot id', () => {
    expect(bookAppointmentSchema.safeParse({ timeSlotId: '507f1f77bcf86cd799439011' }).success).toBe(true);
  });
  it('rejects malformed slot ids', () => {
    expect(bookAppointmentSchema.safeParse({ timeSlotId: 'not-an-id' }).success).toBe(false);
  });
  it('rejects unexpected fields', () => {
    expect(bookAppointmentSchema.safeParse({ timeSlotId: '507f1f77bcf86cd799439011', patientId: 'spoofed' }).success).toBe(false);
  });
});


describe('appointment status transitions', () => {
  it('allows a doctor to move a checked-in visit into consultation', () => {
    expect(canDoctorTransition('checked_in', 'in_progress')).toBe(true);
  });
  it('does not allow a completed appointment to be reopened', () => {
    expect(canAdminTransition('completed', 'confirmed')).toBe(false);
  });
  it('does not allow a doctor to cancel an appointment directly', () => {
    expect(canDoctorTransition('confirmed', 'cancelled')).toBe(false);
  });
  it('allows admin cancellation of a confirmed booking', () => {
    expect(canAdminTransition('confirmed', 'cancelled')).toBe(true);
  });
});


describe('reschedule request validation', () => {
  it('accepts a valid new slot id', () => {
    expect(rescheduleAppointmentSchema.safeParse({ timeSlotId: '507f1f77bcf86cd799439011' }).success).toBe(true);
  });
  it('rejects malformed slot ids and extra fields', () => {
    expect(rescheduleAppointmentSchema.safeParse({ timeSlotId: 'invalid' }).success).toBe(false);
    expect(rescheduleAppointmentSchema.safeParse({ timeSlotId: '507f1f77bcf86cd799439011', patientId: 'spoofed' }).success).toBe(false);
  });
});


describe('no-show timing rules', () => {
  const now = new Date('2026-11-03T12:00:00.000Z');

  it('does not allow a no-show before the scheduled end time', () => {
    expect(canMarkNoShow(new Date('2026-11-03T12:30:00.000Z'), now)).toBe(false);
  });

  it('allows a no-show at or after the scheduled end time', () => {
    expect(canMarkNoShow(new Date('2026-11-03T12:00:00.000Z'), now)).toBe(true);
    expect(canMarkNoShow(new Date('2026-11-03T11:30:00.000Z'), now)).toBe(true);
  });

  it('does not allow a doctor to mark a checked-in patient as no-show', () => {
    expect(canDoctorTransition('checked_in', 'no_show')).toBe(false);
  });
});


describe('appointment history pagination validation', () => {
  it('defaults to the first page with 50 records', () => {
    expect(appointmentHistoryQuerySchema.parse({})).toEqual({ page: 1, limit: 50 });
  });

  it('accepts a valid page and limit', () => {
    expect(appointmentHistoryQuerySchema.parse({ page: '2', limit: '25' })).toEqual({ page: 2, limit: 25 });
  });

  it('rejects zero pages and limits above 100', () => {
    expect(appointmentHistoryQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(appointmentHistoryQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(appointmentHistoryQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });
});
