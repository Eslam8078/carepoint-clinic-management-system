import { tr } from '../../lib/i18n';
import { useState, type FormEvent } from 'react';
import { LockKeyhole, Save, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { api } from '../../api';
import type { User } from '../../types';

export default function ProfileSecurityPanel({ user, onLogout, onProfileUpdated }: { user: User; onLogout: (revokeServerSession?: boolean) => void; onProfileUpdated?: (user: User) => void }) {
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<'ar' | 'en'>(user.preferredLanguage ?? 'en');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const updated = await api<User>('/auth/me', { method: 'PATCH', body: JSON.stringify({ fullName, phone, preferredLanguage }) });
      onProfileUpdated?.(updated);
      setNotice(tr('Your profile was updated.'));
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to update your profile.')); }
    finally { setBusy(false); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (newPassword !== confirmPassword) { setError(tr('The new password and confirmation do not match.')); return; }
    setBusy(true);
    try {
      await api('/auth/me/password', { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) });
      onLogout(false);
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to change your password.')); }
    finally { setBusy(false); }
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api('/auth/delete-account', { method: 'POST', body: JSON.stringify({ password: deletePassword }) });
      onLogout(false);
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to delete your account.')); }
    finally { setBusy(false); }
  }

  return <section className="profile-security-grid">
    <article className="panel settings-card">
      <div className="settings-card-head"><span className="settings-icon"><UserRound size={18}/></span><div><h2>{tr('Profile information')}</h2><p>{tr('Update the contact and language details on your account.')}</p></div></div>
      <form className="profile-form" onSubmit={saveProfile}>
        <label>{tr('Full name')}<input value={fullName} onChange={e=>setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>
        <label>{tr('Email address')}<input value={user.email} readOnly disabled /><small>{tr('Email changes require a separate verification workflow and are not available here.')}</small></label>
        <label>{tr('Phone number')}<input value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} /></label>
        <label>{tr('Preferred language')}<select value={preferredLanguage} onChange={e=>setPreferredLanguage(e.target.value as 'ar'|'en')}><option value="en">{tr('English')}</option><option value="ar">العربية</option></select></label>
        <button className="primary-btn" disabled={busy}><Save size={16}/> {tr('Save profile')}</button>
      </form>
    </article>
    <article className="panel settings-card">
      <div className="settings-card-head"><span className="settings-icon"><LockKeyhole size={18}/></span><div><h2>{tr('Change password')}</h2><p>{tr('Verify your current password before choosing a new one.')}</p></div></div>
      <form className="profile-form" onSubmit={changePassword}>
        <label>{tr('Current password')}<input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} maxLength={128} required /></label>
        <label>{tr('New password')}<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={12} maxLength={128} required /><small>{tr('Use at least 12 characters.')}</small></label>
        <label>{tr('Confirm new password')}<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={12} maxLength={128} required /></label>
        <button className="secondary-btn" disabled={busy}><ShieldCheck size={16}/> {tr('Change password and sign out')}</button>
      </form>
    </article>
    <article className="panel settings-card danger-zone">
      <div className="settings-card-head"><span className="settings-icon"><Trash2 size={18}/></span><div><h2>{tr('Delete my account')}</h2><p>{tr('Closing your account removes your personal details and cancels your upcoming appointments. Your medical records and invoices stay with the clinic.')}</p></div></div>
      {confirmingDelete ? <form className="profile-form" onSubmit={deleteAccount}>
        <label>{tr('Enter your password to confirm')}<input type="password" autoComplete="current-password" value={deletePassword} onChange={e=>setDeletePassword(e.target.value)} maxLength={128} required /></label>
        <p className="muted">{tr('This cannot be undone and you will be signed out.')}</p>
        <div className="danger-actions"><button className="danger-btn" disabled={busy}><Trash2 size={16}/> {tr('Yes, delete my account')}</button><button type="button" className="secondary-btn" onClick={()=>{setConfirmingDelete(false);setDeletePassword('');}}>{tr('Cancel')}</button></div>
      </form> : <button className="danger-btn" type="button" onClick={()=>{setConfirmingDelete(true);setError('');setNotice('');}}><Trash2 size={16}/> {tr('Delete my account')}</button>}
    </article>
    {error && <div className="notice error-box" role="alert">{error}</div>}
    {notice && <div className="notice success-notice" role="status">{notice}</div>}
  </section>;
}
