import { Hourglass, X } from 'lucide-react';
import { tr, fmtDate } from '../../lib/i18n';
import type { WaitlistItem } from '../../types';

/**
 * The days this patient is waiting on. A place shows as "notified" once a visit on
 * that day was cancelled, which is when the in-app notice and the email go out.
 */
export default function PatientWaitlistPanel({ items, busy, onLeave }: { items: WaitlistItem[]; busy: string; onLeave: (id: string) => void }) {
  return <section className="panel waitlist-panel">
    <div className="panel-heading"><div><h2>{tr('My waitlist')}</h2><p>{items.length} {tr('records')}</p></div></div>
    {!items.length ? <p className="muted">{tr('No waitlist places yet.')}</p> : <ul className="waitlist-list">{items.map((item) => <li key={item._id} className={`waitlist-row waitlist-${item.status}`}>
      <span className="waitlist-icon"><Hourglass size={16}/></span>
      <span className="waitlist-copy"><strong>{item.doctorId?.userId?.fullName ?? tr('Doctor')}</strong><span>{fmtDate(item.date)} · {tr(item.status)}</span></span>
      <button type="button" className="text-link danger-link" disabled={busy === `waitlist-${item._id}`} onClick={() => onLeave(item._id)}><X size={13}/> {tr('Leave waitlist')}</button>
    </li>)}</ul>}
  </section>;
}
