import { tr } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { Activity, CalendarDays, FileText, FlaskConical, Pill } from 'lucide-react';
import { api } from '../../api';

type TimelineEntry = { id: string; type: 'appointment' | 'record' | 'prescription' | 'lab'; at: string; title: string; subtitle?: string; status?: string };

const icon = { appointment: CalendarDays, record: FileText, prescription: Pill, lab: FlaskConical } as const;
const label = { appointment: 'Visit', record: 'Medical record', prescription: 'Prescription', lab: 'Lab test' } as const;

/** Everything that happened in the patient's care, newest first. */
export default function PatientTimelinePanel() {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api<TimelineEntry[]>('/clinical/timeline')
      .then(setEntries)
      .catch((e) => setError(e instanceof Error ? e.message : tr('Unable to load your timeline')))
      .finally(() => setLoading(false));
  }, []);
  return <section className="panel timeline-panel"><div className="panel-heading"><div><h2>{tr('Your health timeline')}</h2><p>{tr('Visits, prescriptions and lab tests in one place.')}</p></div></div>
    {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}
    {loading ? <div className="empty-state">{tr('Loading your timeline…')}</div> : !entries.length ? <div className="empty-state">{tr('Nothing recorded yet.')}</div> : <ol className="timeline-list">{entries.map((entry) => {
      const Icon = icon[entry.type];
      return <li key={`${entry.type}-${entry.id}`} className={`timeline-item timeline-${entry.type}`}><div className="timeline-icon"><Icon size={16}/></div><div className="timeline-body"><div className="timeline-head"><strong>{entry.title}</strong><span className="timeline-kind">{tr(label[entry.type])}</span></div>{entry.subtitle && <p>{entry.subtitle}</p>}<small><span dir="ltr">{new Date(entry.at).toLocaleString()}</span>{entry.status ? ` · ${tr(entry.status.replaceAll('_', ' '))}` : ''}</small></div></li>;
    })}</ol>}
  </section>;
}
