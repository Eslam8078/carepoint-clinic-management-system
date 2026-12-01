import { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../../api';

type AuditItem = { _id: string; action: string; resource: string; resourceId: string; createdAt: string; actorId?: { fullName: string; email: string }; patientId?: { fullName: string } };
export default function AuditPage() {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [error, setError] = useState('');
  async function refresh() { try { setItems(await api<AuditItem[]>('/clinical/audit-logs?page=1&limit=100')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load audit history'); } }
  useEffect(() => { refresh(); }, []);
  return <div className="page-content"><div className="page-heading"><div><div className="eyebrow">SECURITY</div><h1>Audit history</h1><p>Review important actions performed in the clinic system.</p></div><button className="secondary-btn" onClick={refresh}><RefreshCw size={16}/> Refresh</button></div>{error && <div className="notice">{error}</div>}<section className="panel table-panel"><div className="table-overflow"><table><thead><tr><th>Actor</th><th>Action</th><th>Resource</th><th>Patient</th><th>Date</th></tr></thead><tbody>{items.map(item=><tr key={item._id}><td>{item.actorId?.fullName || 'Unknown user'}</td><td><span className="status status-confirmed"><i/>{item.action}</span></td><td>{item.resource}</td><td>{item.patientId?.fullName || '—'}</td><td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}</tbody></table>{!items.length && <div className="empty-state"><ShieldCheck size={22}/> No audit events found.</div>}</div></section></div>;
}
