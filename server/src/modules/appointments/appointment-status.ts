import { localDateString } from '../../utils/timezone.js';

export type AppointmentStatus = 'confirmed' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';

const adminTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_progress', 'cancelled'],
  in_progress: ['completed'],
  completed: [], cancelled: [], no_show: [],
};
const doctorTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  confirmed: ['checked_in', 'no_show'],
  checked_in: ['in_progress'],
  in_progress: ['completed'],
  completed: [], cancelled: [], no_show: [],
};

export function canAdminTransition(from: AppointmentStatus, to: AppointmentStatus) {
  return adminTransitions[from].includes(to);
}
export function canDoctorTransition(from: AppointmentStatus, to: AppointmentStatus) {
  return doctorTransitions[from].includes(to);
}

export function canMarkNoShow(endAt: Date, now = new Date()) {
  return endAt.getTime() <= now.getTime();
}

/**
 * A visit can only be checked in on its own calendar day in the clinic timezone.
 * Checking in a patient days ahead puts them in today's waiting room and drops the
 * appointment out of "upcoming", so the doctor loses sight of it.
 */
export function canCheckIn(startAt: Date, timeZone: string, now = new Date()) {
  return localDateString(startAt, timeZone) <= localDateString(now, timeZone);
}
