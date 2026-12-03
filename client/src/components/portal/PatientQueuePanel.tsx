import { tr } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { Activity, Clock, Users } from 'lucide-react';
import { api } from '../../api';
import type { PortalAppointment } from '../../types';

type QueueStatus = {
  position: number | null;
  ahead: number;
  inQueue: boolean;
  serving: boolean;
  doctorName: string;
  startAt: string;
  status: string;
  estimatedWaitMinutes: number | null;
  queueLength: number;
};

/** Live queue for the patient's own appointment today. Refreshes every 15 seconds while it is open. */
export default function PatientQueuePanel({ appointments }: { appointments: PortalAppointment[] }) {
  const today = new Date().toDateString();
  const current = appointments
    .filter((a) => ['confirmed', 'checked_in', 'in_progress'].includes(a.status) && new Date(a.startAt).toDateString() === today)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())[0];
  const [queue, setQueue] = useState<QueueStatus | null>(null);
  const [error, setError] = useState('');
  const appointmentId = current?._id;
  useEffect(() => {
    if (!appointmentId) { setQueue(null); return; }
    let cancelled = false;
    const load = () => api<QueueStatus>(`/appointments/${appointmentId}/queue`)
      .then((result) => { if (!cancelled) { setQueue(result); setError(''); } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : tr('Unable to load your place in the queue')); });
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [appointmentId]);
  if (!current) return null;
  const time = new Date(current.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return <section className="panel queue-panel"><div className="panel-heading"><div><h2><Users size={17}/> {tr('Your place in the queue')}</h2><p>{tr('Updates automatically while you wait.')}</p></div><span className="queue-time"><Clock size={15}/> <span dir="ltr">{time}</span></span></div>
    {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}
    {!queue ? <div className="empty-state">{tr('Loading your place…')}</div> : queue.serving
      ? <div className="queue-slot queue-serving"><strong>{tr('It is your turn now')}</strong><p>{tr('The doctor is seeing you.')}</p></div>
      : queue.inQueue
        ? <div className="queue-numbers"><div className="queue-number"><span>{tr('Your number')}</span><strong>{queue.position}</strong></div><div className="queue-number"><span>{tr('Patients ahead')}</span><strong>{queue.ahead}</strong></div><div className="queue-number"><span>{tr('Estimated wait')}</span><strong>{queue.estimatedWaitMinutes ?? 0} {tr('min')}</strong></div></div>
        : <div className="queue-slot"><strong>{tr('Not checked in yet')}</strong><p>{tr('Your place appears here once the clinic checks you in.')}</p></div>}
    {queue && <p className="muted queue-note">{queue.doctorName} · {queue.queueLength} {tr('patients in this queue today')}</p>}
  </section>;
}
