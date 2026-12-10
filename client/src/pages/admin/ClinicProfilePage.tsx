import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, ExternalLink, Info, Plus, Save } from 'lucide-react';
import { api } from '../../api';
import { tr } from '../../lib/i18n';
import { aboutHref, setClinicInfo } from '../../lib/clinic';

type Clinic = {
  name: string; slug: string; timezone: string; phone?: string; email?: string; address?: string;
  settings?: { currency?: string; aboutText?: string; aboutTextAr?: string };
};
type Branch = { _id: string; name: string; address?: string; phone?: string; isActive: boolean };

const emptyBranch = { name: '', address: '', phone: '' };

export default function ClinicProfilePage() {
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', aboutText: '', aboutTextAr: '' });
  const [branchForm, setBranchForm] = useState(emptyBranch);
  const [editingBranch, setEditingBranch] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    setError('');
    try {
      const [profile, list] = await Promise.all([api<Clinic>('/admin/manage/clinic'), api<Branch[]>('/admin/manage/branches')]);
      setClinic(profile);
      setForm({
        name: profile.name ?? '', phone: profile.phone ?? '', email: profile.email ?? '', address: profile.address ?? '',
        aboutText: profile.settings?.aboutText ?? '', aboutTextAr: profile.settings?.aboutTextAr ?? '',
      });
      setBranches(list);
      setClinicInfo(profile);
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to load the clinic profile')); }
  }
  useEffect(() => { void load(); }, []);

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const updated = await api<Clinic>('/admin/manage/clinic', {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(), address: form.address.trim(),
          settings: { aboutText: form.aboutText.trim(), aboutTextAr: form.aboutTextAr.trim() },
        }),
      });
      setClinic(updated); setClinicInfo(updated);
      setNotice(tr('Clinic profile saved. The About page shows this text.'));
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to save the clinic profile')); }
    finally { setSaving(false); }
  }

  async function saveBranch(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    try {
      const body = { name: branchForm.name.trim(), address: branchForm.address.trim(), phone: branchForm.phone.trim() };
      if (editingBranch) await api(`/admin/manage/branches/${editingBranch}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/admin/manage/branches', { method: 'POST', body: JSON.stringify(body) });
      setBranchForm(emptyBranch); setEditingBranch(null);
      setNotice(editingBranch ? tr('Branch updated.') : tr('Branch added.'));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to save the branch')); }
  }

  function editBranch(branch: Branch) {
    setEditingBranch(branch._id);
    setBranchForm({ name: branch.name, address: branch.address ?? '', phone: branch.phone ?? '' });
  }

  return <div className="page">
    <div className="page-heading"><div><div className="eyebrow">{tr('TEAM & SETUP')}</div><h1>{tr('Clinic profile')}</h1><p>{tr('The clinic name, contact details, branches and the text shown on the public About page.')}</p></div>
      <a className="secondary-btn" href={aboutHref()} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {tr('Open the public page')}</a></div>

    {error && <div className="notice notice-error"><Info size={17} /><span>{error}</span></div>}
    {notice && <div className="notice notice-success"><CheckCircle2 size={17} /><span>{notice}</span></div>}

    <form className="admin-form panel" onSubmit={saveProfile}>
      <h3>{tr('Clinic details')}</h3>
      <label>{tr('Clinic name')}<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label>{tr('Phone number')}<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+20 100 000 0000" dir="ltr" /></label>
      <label>{tr('Email address')}<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="hello@clinic.com" dir="ltr" /></label>
      <label>{tr('Address')}<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
      <label className="field-wide">{tr('About text (English)')}<textarea rows={4} value={form.aboutText} onChange={(e) => setForm({ ...form, aboutText: e.target.value })} placeholder={tr('What should a new patient know about this clinic?')} /></label>
      <label className="field-wide">{tr('About text (Arabic)')}<textarea rows={4} dir="rtl" value={form.aboutTextAr} onChange={(e) => setForm({ ...form, aboutTextAr: e.target.value })} placeholder={tr('نص التعريف بالعيادة بالعربي')} /></label>
      <small className="field-wide">{tr('Shown to anyone who opens the About page. Leave both fields empty to keep the clearly-marked sample text.')}{clinic ? ` · ${tr('Currency')}: ${clinic.settings?.currency ?? 'EGP'}` : ''}</small>
      <button type="submit" className="primary-btn" disabled={saving}><Save size={16} /> {saving ? tr('Saving…') : tr('Save clinic profile')}</button>
    </form>

    <section className="panel">
      <div className="panel-heading"><div><h2>{tr('Branches')}</h2><p>{tr('Each active branch appears on the About page with its own address and phone.')}</p></div><Building2 size={18} /></div>
      <form className="admin-form admin-form-inline" onSubmit={saveBranch}>
        <label>{tr('Branch name')}<input required value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} /></label>
        <label>{tr('Address')}<input value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} /></label>
        <label>{tr('Phone number')}<input value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} dir="ltr" /></label>
        <div className="inline-actions">
          <button type="submit" className="primary-btn">{editingBranch ? <><Save size={15} /> {tr('Save branch')}</> : <><Plus size={15} /> {tr('Add branch')}</>}</button>
          {editingBranch && <button type="button" className="secondary-btn" onClick={() => { setEditingBranch(null); setBranchForm(emptyBranch); }}>{tr('Cancel')}</button>}
        </div>
      </form>
      <div className="table-overflow"><table><thead><tr><th>{tr('Branch')}</th><th>{tr('Address')}</th><th>{tr('Phone')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>
        {branches.map((branch) => <tr key={branch._id}>
          <td>{branch.name}</td><td>{branch.address || '—'}</td><td dir="ltr">{branch.phone || '—'}</td>
          <td><span className={`status ${branch.isActive ? 'status-confirmed' : 'status-cancelled'}`}><i />{branch.isActive ? tr('active') : tr('inactive')}</span></td>
          <td><button type="button" className="text-link" onClick={() => editBranch(branch)}>{tr('Edit')}</button></td>
        </tr>)}
        {!branches.length && <tr><td colSpan={5} className="empty-state">{tr('No branches yet. Add the first one above.')}</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
