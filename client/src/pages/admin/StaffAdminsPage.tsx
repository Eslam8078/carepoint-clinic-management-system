import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { tr, fmtDate } from '../../lib/i18n';
import { api } from '../../api';

type AdminRow = {
  _id: string;
  status: string;
  createdAt?: string;
  userId?: { fullName?: string; email?: string; phone?: string };
};

/** Clinic administrators: add a colleague, or stop an account that should no longer sign in. */
export default function StaffAdminsPage() {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  async function load() {
    setLoading(true); setError('');
    try { setAdmins(await api<AdminRow[]>('/admin/manage/members?role=clinic_admin&page=1&limit=100')); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to load administrators')); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function createAdmin(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (password.length < 12) { setError(tr('Passwords must be at least 12 characters.')); return; }
    setBusy('create');
    try {
      await api('/admin/manage/staff-admins', { method: 'POST', body: JSON.stringify({ fullName, email, phone: phone || undefined, password }) });
      setFullName(''); setEmail(''); setPhone(''); setPassword('');
      setNotice(tr('Administrator created. Share the password with them privately.'));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to create the administrator')); }
    finally { setBusy(''); }
  }

  async function toggleStatus(admin: AdminRow) {
    const next = admin.status === 'active' ? 'suspended' : 'active';
    setBusy(admin._id); setError(''); setNotice('');
    try {
      await api(`/admin/manage/members/${admin._id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      setNotice(tr('Administrator status updated.'));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to change the administrator status')); }
    finally { setBusy(''); }
  }

  return <div className="page">
    <div className="page-heading"><div><div className="eyebrow">{tr('TEAM & SETUP')}</div><h1>{tr('Administrators')}</h1><p>{tr('Administrators manage staff, schedules, records and billing for this clinic.')}</p></div></div>
    {error && <div className="notice error-box" role="alert"><span>{error}</span><button className="text-link" onClick={() => void load()}>{tr('Retry')}</button></div>}
    {notice && <div className="notice success-notice" role="status">{notice}</div>}
    <div className="content-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>{tr('Add an administrator')}</h2><p>{tr('They can sign in immediately with the password you set here.')}</p></div><span className="settings-icon"><UserPlus size={18}/></span></div>
        <form className="admin-form" onSubmit={createAdmin}>
          <label>{tr('Full name')}<input required minLength={2} maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
          <label>{tr('Email address')}<input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>{tr('Phone number (optional)')}<input maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label>{tr('Temporary password')}<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /><small>{tr('Use at least 12 characters.')}</small></label>
          <button className="primary-btn" disabled={busy === 'create'}>{busy === 'create' ? tr('Saving…') : tr('Create administrator')}</button>
        </form>
      </section>
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>{tr('Current administrators')}</h2><p>{admins.length} {tr('records')}</p></div><span className="settings-icon"><ShieldCheck size={18}/></span></div>
        {loading ? <div className="empty-state">{tr('Loading…')}</div> : !admins.length ? <div className="empty-state">{tr('No administrators found.')}</div> : <div className="table-overflow"><table>
          <thead><tr><th>{tr('Name')}</th><th>{tr('Email address')}</th><th>{tr('Status')}</th><th>{tr('Since')}</th><th>{tr('Action')}</th></tr></thead>
          <tbody>{admins.map((admin) => <tr key={admin._id}>
            <td data-label={tr('Name')}><strong>{admin.userId?.fullName ?? '—'}</strong>{admin.userId?.phone && <small>{admin.userId.phone}</small>}</td>
            <td data-label={tr('Email address')}>{admin.userId?.email ?? '—'}</td>
            <td data-label={tr('Status')}><span className={`status status-${admin.status === 'active' ? 'confirmed' : 'cancelled'}`}><i/>{tr(admin.status)}</span></td>
            <td data-label={tr('Since')}>{admin.createdAt ? fmtDate(admin.createdAt) : '—'}</td>
            <td data-label={tr('Action')}><button className={`text-link${admin.status === 'active' ? ' danger-link' : ''}`} disabled={busy === admin._id} onClick={() => void toggleStatus(admin)}>{admin.status === 'active' ? tr('Suspend') : tr('Reactivate')}</button></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </div>
  </div>;
}
