import LanguageSwitch from '../components/LanguageSwitch';
import { tr } from '../lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';

type ClinicRow = { _id: string; name: string; slug: string; timezone: string; status: 'active' | 'suspended' };

export default function PlatformPage({ onLogout }: { onLogout: () => void }) {
  const [clinics, setClinics] = useState<ClinicRow[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ name: '', slug: '', timezone: 'Africa/Cairo', adminName: '', adminEmail: '', adminPassword: '' });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const load = () => api<ClinicRow[]>('/platform/clinics').then(setClinics).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function create(e: FormEvent) {
    e.preventDefault(); setError(''); setNotice('');
    try {
      await api('/platform/clinics', { method: 'POST', body: JSON.stringify({ name: form.name, slug: form.slug, timezone: form.timezone, admin: { fullName: form.adminName, email: form.adminEmail, password: form.adminPassword } }) });
      setNotice(`${tr('Clinic created:')} ${form.name}. ${tr('Its administrator can now sign in.')}`);
      setForm({ name: '', slug: '', timezone: 'Africa/Cairo', adminName: '', adminEmail: '', adminPassword: '' });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : tr('Could not create clinic')); }
  }
  async function toggle(c: ClinicRow) {
    try { await api(`/platform/clinics/${c._id}`, { method: 'PATCH', body: JSON.stringify({ status: c.status === 'active' ? 'suspended' : 'active' }) }); load(); }
    catch (err) { setError(err instanceof Error ? err.message : tr('Update failed')); }
  }

  return <div className="portal-shell">
    <header className="portal-header"><div className="brand"><span>carepoint<span className="brand-dot">.</span></span></div>
      <div className="portal-user"><span>{tr('Platform administration')}</span><LanguageSwitch/><button className="secondary-btn" onClick={onLogout}>{tr('Sign out')}</button></div></header>
    <main className="portal-main">
      <div className="page-heading"><div><div className="eyebrow">{tr('PLATFORM')}</div><h1>{tr('Clinics')}</h1><p>{tr('Create clinics and manage their status. Each clinic has its own data and administrator.')}</p></div></div>
      {error && <div className="error-box" role="alert">{error}</div>}
      {notice && <div className="notice-box" role="status">{notice}</div>}
      <section className="panel">
        <div className="panel-heading"><div><h2>{tr('New clinic')}</h2></div></div>
        <form className="login-form" onSubmit={create}>
          <label>{tr('Clinic name')}<input value={form.name} onChange={set('name')} minLength={2} maxLength={120} required /></label>
          <label>{tr('Slug (letters, numbers, hyphens)')}<input value={form.slug} onChange={set('slug')} pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" required /></label>
          <label>{tr('Timezone')}<input value={form.timezone} onChange={set('timezone')} required /></label>
          <label>{tr('Administrator full name')}<input value={form.adminName} onChange={set('adminName')} minLength={2} required /></label>
          <label>{tr('Administrator email')}<input type="email" value={form.adminEmail} onChange={set('adminEmail')} required /></label>
          <label>Administrator password (12+ characters)<input type="password" autoComplete="new-password" value={form.adminPassword} onChange={set('adminPassword')} minLength={12} required /></label>
          <button className="primary-btn">{tr('Create clinic')}</button>
        </form>
      </section>
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>{tr('All clinics')}</h2><p>{clinics.length} clinics</p></div></div>
        {!clinics.length ? <div className="empty-state">{tr('No clinics yet.')}</div> :
          <div className="table-overflow"><table><thead><tr><th>{tr('Name')}</th><th>{tr('Slug')}</th><th>{tr('Timezone')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead>
            <tbody>{clinics.map((c) => <tr key={c._id}><td><strong>{c.name}</strong></td><td>{c.slug}</td><td>{c.timezone}</td><td>{c.status}</td>
              <td><button className="text-link" onClick={() => toggle(c)}>{c.status === 'active' ? tr('Suspend') : tr('Reactivate')}</button></td></tr>)}</tbody></table></div>}
      </section>
    </main>
  </div>;
}
