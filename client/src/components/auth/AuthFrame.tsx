import type { ReactNode } from 'react';
import { CalendarCheck, HeartPulse, Stethoscope, Users } from 'lucide-react';
import { tr } from '../../lib/i18n';

/** Shared frame for the signed-out screens: brand panel on one side, the form card on the other. */
export default function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="auth-shell">
    <aside className="auth-aside">
      <div className="auth-brand"><div className="brand-mark"><HeartPulse size={24} /></div><span>carepoint<span className="brand-dot">.</span></span></div>
      <div className="auth-body">
        <div className="auth-headline">
          <h2>{tr('Care that runs on time.')}</h2>
          <p>{tr('Appointments, patient records and the daily queue in one calm workspace for your clinic.')}</p>
        </div>
        <ul className="auth-points">
        <li><span className="auth-point-icon"><CalendarCheck size={17} /></span><div><strong>{tr('Online booking that fills itself')}</strong><span>{tr('Patients book from their phone, with the doctor’s real availability.')}</span></div></li>
        <li><span className="auth-point-icon"><Stethoscope size={17} /></span><div><strong>{tr('Everything the doctor needs, in order')}</strong><span>{tr('Intake answers, red flags and history before the patient walks in.')}</span></div></li>
          <li><span className="auth-point-icon"><Users size={17} /></span><div><strong>{tr('One queue for the whole day')}</strong><span>{tr('Check-in, waiting room and consultation status, always current.')}</span></div></li>
        </ul>
      </div>
      <p className="auth-aside-foot">{tr('A calmer way to care. Built for your clinic.')}</p>
    </aside>
    <main className="auth-panel">{children}</main>
  </div>;
}
